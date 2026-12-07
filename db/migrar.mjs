#!/usr/bin/env node
/**
 * Aplica las migraciones de db/migraciones/ en orden, una sola vez cada una.
 *
 *   npm run db:migrar -- dev    → usa DATABASE_URL_DEV del archivo .dev.vars
 *   npm run db:migrar -- prod   → pide pegar la cadena de producción (no se guarda)
 *   npm run db:migrar -- dev --estado   → solo muestra qué está aplicado
 *
 * En GitHub Actions (workflow "Migrar base de datos") la cadena llega en MIGRAR_DATABASE_URL.
 *
 * Cada migración corre dentro de una transacción y queda registrada en `schema_migraciones`
 * con su huella SHA-256. Si alguien edita una migración ya aplicada, el script se detiene.
 */
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const carpeta = path.join(raiz, 'migraciones');
const [destino, ...opciones] = process.argv.slice(2);
const soloEstado = opciones.includes('--estado');

function salir(mensaje) {
  console.error(`\n✗ ${mensaje}\n`);
  process.exit(1);
}

async function leerDevVars() {
  try {
    const texto = await readFile(path.join(raiz, '..', '.dev.vars'), 'utf8');
    return Object.fromEntries(
      texto
        .split(/\r?\n/)
        .filter((l) => l.trim() && !l.trim().startsWith('#') && l.includes('='))
        .map((l) => {
          const i = l.indexOf('=');
          return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')];
        }),
    );
  } catch {
    return {};
  }
}

async function cadenaDeConexion() {
  if (process.env.MIGRAR_DATABASE_URL) return process.env.MIGRAR_DATABASE_URL.trim();
  if (destino === 'dev') {
    const url = (await leerDevVars()).DATABASE_URL_DEV;
    if (!url) salir('Falta DATABASE_URL_DEV en el archivo .dev.vars (ver docs/citas-puesta-en-marcha.md).');
    return url;
  }
  if (destino === 'prod') {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const url = (await rl.question('Pega la cadena de conexión de PRODUCCIÓN y pulsa Enter: ')).trim();
    const ok = (await rl.question('Vas a cambiar la base de PRODUCCIÓN. Escribe SI para seguir: ')).trim();
    rl.close();
    if (ok !== 'SI') salir('Cancelado.');
    return url;
  }
  salir('Indica el entorno: npm run db:migrar -- dev   (o prod)');
}

if (!['dev', 'prod'].includes(destino)) salir('Indica el entorno: npm run db:migrar -- dev   (o prod)');

const url = await cadenaDeConexion();
if (!/^postgres(ql)?:\/\//.test(url)) salir('La cadena debe empezar con postgresql://');

const cliente = new pg.Client({ connectionString: url, ssl: url.includes('localhost') ? false : { rejectUnauthorized: true } });
await cliente.connect();

try {
  await cliente.query(`CREATE TABLE IF NOT EXISTS schema_migraciones (
    version     text PRIMARY KEY,
    huella      text NOT NULL,
    aplicada_en timestamptz NOT NULL DEFAULT now()
  )`);
  const { rows } = await cliente.query('SELECT version, huella FROM schema_migraciones');
  const aplicadas = new Map(rows.map((r) => [r.version, r.huella]));

  const archivos = (await readdir(carpeta)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  let nuevas = 0;

  for (const archivo of archivos) {
    const sql = await readFile(path.join(carpeta, archivo), 'utf8');
    const huella = createHash('sha256').update(sql).digest('hex');
    const previa = aplicadas.get(archivo);

    if (previa) {
      if (previa !== huella) salir(`${archivo} ya estaba aplicada pero su contenido cambió. Crea una migración nueva en lugar de editarla.`);
      console.log(`  ✓ ${archivo}`);
      continue;
    }
    if (soloEstado) {
      console.log(`  · ${archivo} (pendiente)`);
      continue;
    }
    process.stdout.write(`  → ${archivo} … `);
    await cliente.query('BEGIN');
    try {
      await cliente.query(sql);
      await cliente.query('INSERT INTO schema_migraciones (version, huella) VALUES ($1, $2)', [archivo, huella]);
      await cliente.query('COMMIT');
      console.log('aplicada');
      nuevas++;
    } catch (error) {
      await cliente.query('ROLLBACK');
      console.log('falló');
      salir(`${archivo}: ${error.message}`);
    }
  }
  console.log(soloEstado ? '\nSolo consulta, no se aplicó nada.' : `\nListo (${destino}). Migraciones nuevas: ${nuevas}.`);
} finally {
  await cliente.end();
}
