import { describe, expect, it } from 'vitest';
import { centimosDe, documentoNuevo, esquemaMovimiento, fechaCreacionLima, montoACentimos, COLECCION_CAJA } from '../src/caja';
import { aValor, clienteFirestore, deValor, firmarJwtGoogle, leerCuentaServicio } from '../src/firestore';

describe('montos en céntimos', () => {
  it('lee montos sin coma flotante', () => {
    expect(montoACentimos('150')).toBe(15000);
    expect(montoACentimos('150.5')).toBe(15050);
    expect(montoACentimos('150,50')).toBe(15050);
    expect(montoACentimos('S/ 0.10')).toBe(10);
    expect(montoACentimos('0.29')).toBe(29); // 0.29 * 100 = 28.999999999999996 en coma flotante
  });
  it('rechaza montos ambiguos o inválidos', () => {
    for (const malo of ['', '0', '-5', '1.500', '1,234.50', '12.345', 'abc', '1e3', '10000000.01']) {
      expect(montoACentimos(malo), malo).toBeNull();
    }
  });
  it('suma montos antiguos guardados como float sin errores', () => {
    const docs = [{ monto: 0.1 }, { monto: 0.2 }, { monto: '19.99' }, { monto: 50 }, { montoCentimos: 1, monto: 999 }, { monto: 'x' }];
    expect(docs.reduce((s, d) => s + centimosDe(d), 0)).toBe(10 + 20 + 1999 + 5000 + 1);
  });
});

describe('documento compatible con la caja original', () => {
  it('mantiene los campos de siempre y agrega los nuevos', () => {
    const m = esquemaMovimiento.parse({ sede: 'MEYBI', tipo: 'ingreso', fecha: '2026-12-08', descripcion: ' Pago <b>sesión</b> ', categoria: 'Actividad de empresa', metodo: 'yape', monto: '80.30' });
    const d = documentoNuevo(m, 'jefa@meybi.pe', new Date('2026-12-08T19:05:00Z'));
    expect(d).toMatchObject({ sede: 'MEYBI', tipo: 'ingreso', fecha: '2026-12-08', mesRef: '2026-12', descripcion: 'Pago <b>sesión</b>', monto: 80.3, montoCentimos: { entero: 8030 }, fechaCreacion: '08/12 14:05', creadoPor: 'jefa@meybi.pe' });
  });
  it('rechaza fechas imposibles y categorías desconocidas', () => {
    const base = { sede: 'MEYBI', tipo: 'egreso', descripcion: 'x y', categoria: 'Ahorro', metodo: 'efectivo', monto: '1' };
    expect(esquemaMovimiento.safeParse({ ...base, fecha: '2026-02-30' }).success).toBe(false);
    expect(esquemaMovimiento.safeParse({ ...base, fecha: '2026-02-28', categoria: 'Otra' }).success).toBe(false);
    expect(esquemaMovimiento.safeParse({ ...base, fecha: '2026-02-28', extra: 1 }).success).toBe(false);
  });
  it('hora de Lima', () => {
    expect(fechaCreacionLima(new Date('2026-01-01T04:30:00Z'))).toBe('31/12 23:30');
  });
  it('el nombre de la colección es exactamente el original', () => {
    expect(COLECCION_CAJA).toBe('caja-psicología');
    expect(COLECCION_CAJA.normalize('NFC')).toBe(COLECCION_CAJA);
  });
});

describe('Firestore REST', () => {
  it('convierte valores en ambos sentidos', () => {
    expect(aValor('a')).toEqual({ stringValue: 'a' });
    expect(aValor(80.3)).toEqual({ doubleValue: 80.3 });
    expect(aValor({ entero: 8030 })).toEqual({ integerValue: '8030' });
    expect(deValor({ integerValue: '50' })).toBe(50);
    expect(deValor({ doubleValue: 0.1 })).toBe(0.1);
  });

  async function cuentaDePrueba() {
    const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', par.privateKey) as ArrayBuffer);
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8)).match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;
    return { par, json: JSON.stringify({ type: 'service_account', project_id: 'control-gastos-app-2464e', client_email: 'bo@control-gastos-app-2464e.iam.gserviceaccount.com', private_key: pem, private_key_id: 'k1' }) };
  }

  it('firma un JWT válido para Google', async () => {
    const { par, json } = await cuentaDePrueba();
    const cuenta = leerCuentaServicio(json)!;
    const jwt = await firmarJwtGoogle(cuenta, 1_800_000_000, 'https://www.googleapis.com/auth/datastore');
    const [c, p, f] = jwt.split('.');
    const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (x) => x.charCodeAt(0));
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', par.publicKey, dec(f), new TextEncoder().encode(`${c}.${p}`))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(dec(p)))).toMatchObject({ iss: cuenta.client_email, aud: 'https://oauth2.googleapis.com/token', exp: 1_800_003_600 });
    expect(leerCuentaServicio('{"type":"authorized_user"}')).toBeNull();
    expect(leerCuentaServicio('no es json')).toBeNull();
  });

  it('llama a las rutas correctas con el token', async () => {
    const { json } = await cuentaDePrueba();
    const llamadas: { url: string; metodo: string; cuerpo?: string; auth?: string }[] = [];
    const fetcher = (async (url: string, init: RequestInit = {}) => {
      llamadas.push({ url, metodo: init.method ?? 'GET', cuerpo: typeof init.body === 'string' ? init.body : undefined, auth: (init.headers as Record<string, string>)?.Authorization });
      if (url.startsWith('https://oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      if (url.endsWith(':runQuery')) return Response.json([{ document: { name: 'projects/p/databases/(default)/documents/caja-psicolog%C3%ADa/abc', fields: { monto: { integerValue: '50' }, mesRef: { stringValue: '2026-12' } } } }, { readTime: 'x' }]);
      if (init.method === 'POST') return Response.json({ name: 'projects/p/databases/(default)/documents/caja-psicolog%C3%ADa/nuevo1' });
      if (init.method === 'DELETE') return new Response('{}');
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const fs = clienteFirestore(leerCuentaServicio(json)!, fetcher);
    expect(await fs.consultarIgual(COLECCION_CAJA, 'mesRef', '2026-12')).toEqual([{ id: 'abc', monto: 50, mesRef: '2026-12' }]);
    expect(await fs.crear(COLECCION_CAJA, { monto: 1.5 })).toBe('nuevo1');
    await fs.borrar(COLECCION_CAJA, 'nuevo1');
    expect(await fs.leer(COLECCION_CAJA, 'nada')).toBeNull();
    const base = 'https://firestore.googleapis.com/v1/projects/control-gastos-app-2464e/databases/(default)/documents';
    expect(llamadas.filter((l) => !l.url.startsWith('https://oauth2')).map((l) => `${l.metodo} ${l.url}`)).toEqual([
      `POST ${base}:runQuery`,
      `POST ${base}/caja-psicolog%C3%ADa`,
      `DELETE ${base}/caja-psicolog%C3%ADa/nuevo1?currentDocument.exists=true`,
      `GET ${base}/caja-psicolog%C3%ADa/nada`,
    ]);
    expect(llamadas.filter((l) => l.url.startsWith('https://oauth2'))).toHaveLength(1); // token reutilizado
    expect(llamadas.every((l) => l.url.startsWith('https://oauth2') || l.auth === 'Bearer tok')).toBe(true);
  });
});
