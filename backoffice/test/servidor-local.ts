/**
 * Servidor local para ver el Backoffice en el navegador con un PostgreSQL local (sin Cloudflare ni Neon).
 *   TEST_DATABASE_URL=postgresql://… npx tsx test/servidor-local.ts   → http://localhost:8788
 * Solo para desarrollo. Las cookies __Host- con Secure funcionan en localhost.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { crearWorker } from '../src/index';
import { ejecutorPg } from './pg';
import { firestoreEnMemoria } from './cajaFalsa';

const url = process.env.TEST_DATABASE_URL!;
const db = ejecutorPg(url);
// Caja de ejemplo en memoria (nunca toca el Firebase real).
const mes = new Date().toISOString().slice(0, 7);
const caja = firestoreEnMemoria([
  { id: 'a1', sede: 'MEYBI', tipo: 'ingreso', fecha: `${mes}-02`, mesRef: mes, descripcion: 'Sesión individual', categoria: 'Actividad de empresa', metodo: 'yape', monto: 80, fechaCreacion: '02/12 10:15' },
  { id: 'a2', sede: 'MEYBI', tipo: 'ingreso', fecha: `${mes}-03`, mesRef: mes, descripcion: 'Terapia de pareja', categoria: 'Actividad de empresa', metodo: 'efectivo', monto: 120.5, fechaCreacion: '03/12 17:40' },
  { id: 'a3', sede: 'COES', tipo: 'egreso', fecha: `${mes}-05`, mesRef: mes, descripcion: 'Alquiler del local', categoria: 'Gasto de alquiler', metodo: 'transferencia', monto: 900, fechaCreacion: '05/12 09:00' },
  { id: 'a4', sede: 'COES', tipo: 'ingreso', fecha: `${mes}-06`, mesRef: mes, descripcion: '<img src=x onerror=alert(1)>', categoria: 'Actividad de empresa', metodo: 'plin', monto: 0.1, fechaCreacion: '06/12 11:00' },
]);
const worker = crearWorker(() => db, () => caja.cliente);
const tipos: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const publico = path.resolve(import.meta.dirname, '../public');

const ASSETS = {
  async fetch(r: Request) {
    let p = new URL(r.url).pathname;
    if (p === '/') p = '/index.html';
    if (!path.extname(p)) p += '.html';
    try {
      return new Response(await readFile(path.join(publico, path.normalize(p))), { headers: { 'Content-Type': tipos[path.extname(p)] ?? 'application/octet-stream' } });
    } catch {
      return new Response('No encontrado', { status: 404 });
    }
  },
};
const env = {
  ASSETS, ENTORNO: 'produccion', DATABASE_URL: url,
  CLAVE_PIMIENTA: 'pimienta-local-de-desarrollo-con-mas-de-32', CODIGO_ALTA_INICIAL: 'codigo-local-de-alta', IP_SALT: 'sal',
};

http.createServer(async (req, res) => {
  const cuerpo = await new Promise<Buffer>((ok) => { const p: Buffer[] = []; req.on('data', (c) => p.push(c)); req.on('end', () => ok(Buffer.concat(p))); });
  const r = await worker.fetch(new Request(`http://localhost:8788${req.url}`, {
    method: req.method, headers: req.headers as Record<string, string>, body: ['GET', 'HEAD'].includes(req.method!) ? undefined : cuerpo, redirect: 'manual',
  }), env as never, {} as ExecutionContext);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8788, () => console.log('Backoffice local en http://localhost:8788'));
