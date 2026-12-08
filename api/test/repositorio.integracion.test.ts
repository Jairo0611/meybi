/**
 * Prueba contra un PostgreSQL real (no corre si no hay base).
 *   TEST_DATABASE_URL=postgresql://… npm test
 * La base debe tener aplicadas las migraciones (npm run db:migrar).
 */
import { describe, expect, it, afterAll } from 'vitest';
import pg from 'pg';
import { repositorioSql, type Sql } from '../src/repositorio-neon';
import { crearSolicitud } from '../src/solicitudes';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('repositorio con PostgreSQL real', () => {
  const cliente = new pg.Client({ connectionString: url });
  let conectado: Promise<void> | undefined;
  const sql: Sql = async (partes, ...valores) => {
    await (conectado ??= cliente.connect());
    const texto = partes.reduce((acc, p, i) => acc + p + (i < valores.length ? `$${i + 1}` : ''), '');
    return (await cliente.query(texto, valores)).rows;
  };
  const repo = repositorioSql(sql);
  afterAll(async () => { if (conectado) await cliente.end(); });

  const telefonoAzar = `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  const entrada = {
    nombre: 'Prueba Integración', telefono: telefonoAzar, correo: 'a@b.pe', contactoPreferido: 'correo',
    paraQuien: 'para-mi', edad: 30, servicio: 'por-definir', modalidad: 'virtual',
    dias: ['fin-de-semana'], franjas: ['manana', 'noche'], origen: 'volantes',
    consentimiento: true, turnstileToken: 't',
  };

  it('inserta, registra historial y evita duplicados por teléfono', async () => {
    const huella = telefonoAzar.padEnd(64, 'f');
    const ctx = { repo, verificarBot: async () => true, ipHash: huella, limiteDiarioIp: 5 };
    const r1 = await crearSolicitud(entrada, ctx);
    expect(r1.estado).toBe(201);
    const codigo = (r1.cuerpo as { codigo: string }).codigo;

    const [fila] = await sql`SELECT * FROM solicitud_cita WHERE codigo = ${codigo}`;
    expect(fila).toMatchObject({ estado: 'nueva', edad: 30, para_quien: 'para-mi', preferencia_franjas: ['manana', 'noche'] });
    const hist = await sql`SELECT estado_nuevo FROM solicitud_cita_historial h JOIN solicitud_cita s ON s.id = h.solicitud_id WHERE s.codigo = ${codigo}`;
    expect(hist).toEqual([{ estado_nuevo: 'nueva' }]);

    const r2 = await crearSolicitud(entrada, ctx);
    expect(r2).toMatchObject({ estado: 200, cuerpo: { codigo } });
    expect(await repo.contarPorIp(huella, 24)).toBe(1);

    await sql`UPDATE solicitud_cita SET estado = 'contactada' WHERE codigo = ${codigo}`;
    const hist2 = await sql`SELECT estado_anterior, estado_nuevo FROM solicitud_cita_historial h JOIN solicitud_cita s ON s.id = h.solicitud_id WHERE s.codigo = ${codigo} ORDER BY h.id`;
    expect(hist2[1]).toEqual({ estado_anterior: 'nueva', estado_nuevo: 'contactada' });

    expect(await repo.limpiarHuellasIp(0)).toBeGreaterThanOrEqual(1);
  });
});
