/**
 * Recorrido completo del Backoffice contra un PostgreSQL real (con las migraciones aplicadas).
 *   TEST_DATABASE_URL=postgresql://… npm test
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearWorker } from '../src/index';
import { ejecutorPg } from './pg';
import type { Entorno } from '../src/entorno';
import { firestoreEnMemoria } from './cajaFalsa';

const url = process.env.TEST_DATABASE_URL;
const ORIGEN = 'https://meybi-backoffice.ejemplo.dev';

describe.skipIf(!url)('Backoffice con PostgreSQL real', () => {
  const db = ejecutorPg(url!);
  const caja = firestoreEnMemoria([
    // Movimientos antiguos tal como los guardaba la caja original (monto en float, sin montoCentimos).
    { id: 'antiguo1', sede: 'MEYBI', tipo: 'ingreso', fecha: '2026-06-03', mesRef: '2026-06', descripcion: 'Sesión', categoria: 'Actividad de empresa', metodo: 'efectivo', monto: 0.1, fechaCreacion: '03/06 10:00' },
    { id: 'antiguo2', sede: 'COES', tipo: 'egreso', fecha: '2026-06-04', mesRef: '2026-06', descripcion: 'Alquiler', categoria: 'Gasto de alquiler', metodo: 'transferencia', monto: 0.2, fechaCreacion: '04/06 10:00' },
  ]);
  const worker = crearWorker(() => db, () => caja.cliente);
  const env = {
    ASSETS: { fetch: async (r: Request) => new Response(`archivo ${new URL(r.url).pathname}`) },
    ENTORNO: 'produccion',
    DATABASE_URL: url,
    CLAVE_PIMIENTA: 'pimienta-de-prueba-con-mas-de-32-caracteres',
    CODIGO_ALTA_INICIAL: 'codigo-de-alta-de-prueba',
    IP_SALT: 'sal',
  } as unknown as Entorno;

  const pedir = async (ruta: string, op: { metodo?: string; cuerpo?: unknown; cookie?: string; origen?: string; ip?: string } = {}) => {
    const headers: Record<string, string> = { 'CF-Connecting-IP': op.ip ?? '203.0.113.7' };
    if (op.cookie) headers.Cookie = op.cookie;
    const metodo = op.metodo ?? 'GET';
    if (metodo !== 'GET') {
      headers.Origin = op.origen ?? ORIGEN;
      headers['Content-Type'] = 'application/json';
    }
    const r = await worker.fetch(
      new Request(`${ORIGEN}${ruta}`, { method: metodo, headers, body: metodo !== 'GET' ? JSON.stringify(op.cuerpo ?? {}) : undefined, redirect: 'manual' }),
      env, {} as ExecutionContext,
    );
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* no es json */ }
    const cookie = (r.headers.get('Set-Cookie') ?? '').split(';')[0];
    return { estado: r.status, json, texto, cookie, headers: r.headers };
  };

  let admin = '';
  let codigo = '';

  beforeAll(async () => {
    await db.consultar({ texto: `TRUNCATE usuario_backoffice, sesion_backoffice, enlace_clave_backoffice, intento_ingreso_backoffice, solicitud_cita CASCADE`, valores: [] });
    await db.consultar({ texto: `ALTER TABLE auditoria_backoffice DISABLE TRIGGER auditoria_backoffice_inmutable`, valores: [] });
    await db.consultar({ texto: `DELETE FROM auditoria_backoffice`, valores: [] });
    await db.consultar({ texto: `ALTER TABLE auditoria_backoffice ENABLE TRIGGER auditoria_backoffice_inmutable`, valores: [] });
    const [f] = await db.consultar({ texto: `INSERT INTO solicitud_cita (codigo, nombre, telefono, contacto_preferido, para_quien, servicio_id, modalidad, consentimiento_en, politica_version)
      VALUES ('ABC234', 'Lucía Prueba', '+51912345678', 'whatsapp', 'para-mi', 'terapia-individual', 'presencial', now(), 'v') RETURNING codigo`, valores: [] });
    codigo = f.codigo as string;
  });
  afterAll(() => db.cerrar());

  it('sin sesión: la aplicación redirige a ingresar y la API responde 401', async () => {
    const r = await pedir('/');
    expect(r.estado).toBe(302);
    expect(r.headers.get('Location')).toBe(`${ORIGEN}/ingresar`);
    expect((await pedir('/api/solicitudes')).estado).toBe(401);
    expect((await pedir('/ingresar')).texto).toBe('archivo /ingresar');
    expect(r.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('alta inicial: exige el código y solo funciona una vez', async () => {
    expect((await pedir('/api/alta-inicial')).json.disponible).toBe(true);
    const malo = await pedir('/api/alta-inicial', { metodo: 'POST', cuerpo: { codigo: 'otro', correo: 'jefa@meybi.pe', nombre: 'Jefa', clave: 'una frase larga y segura' } });
    expect(malo.estado).toBe(403);
    const debil = await pedir('/api/alta-inicial', { metodo: 'POST', cuerpo: { codigo: 'codigo-de-alta-de-prueba', correo: 'jefa@meybi.pe', nombre: 'Jefa', clave: 'corta' } });
    expect(debil.estado).toBe(422);
    const ok = await pedir('/api/alta-inicial', { metodo: 'POST', cuerpo: { codigo: 'codigo-de-alta-de-prueba', correo: 'Jefa@MEYBI.pe', nombre: 'Jefa', clave: 'una frase larga y segura' } });
    expect(ok.estado).toBe(200);
    expect(ok.headers.get('Set-Cookie')).toMatch(/^__Host-meybi_bo=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict/);
    admin = ok.cookie;
    expect((await pedir('/api/alta-inicial')).json.disponible).toBe(false);
    const otra = await pedir('/api/alta-inicial', { metodo: 'POST', cuerpo: { codigo: 'codigo-de-alta-de-prueba', correo: 'x@y.pe', nombre: 'X', clave: 'una frase larga y segura' } });
    expect(otra.estado).toBe(403);
  });

  it('la sesión guarda solo el hash del token', async () => {
    const filas = await db.consultar({ texto: `SELECT token_hash FROM sesion_backoffice`, valores: [] });
    expect(filas.some((f) => admin.endsWith(f.token_hash as string))).toBe(false);
    expect(filas[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('administración ve y gestiona solicitudes; queda en historial y auditoría', async () => {
    const yo = await pedir('/api/yo', { cookie: admin });
    expect(yo.json.usuario).toMatchObject({ correo: 'jefa@meybi.pe', rol: 'administracion' });

    const lista = await pedir('/api/solicitudes?estado=nueva', { cookie: admin });
    expect(lista.json.filas.map((f: any) => f.codigo)).toContain(codigo);
    expect(lista.json.conteo.nueva).toBe(1);
    expect((await pedir('/api/solicitudes?q=912345', { cookie: admin })).json.total).toBe(1);
    expect((await pedir('/api/solicitudes?q=lucía', { cookie: admin })).json.total).toBe(1);
    expect((await pedir('/api/solicitudes?q=nadie', { cookie: admin })).json.total).toBe(0);

    const det = await pedir(`/api/solicitudes/${codigo}`, { cookie: admin });
    expect(det.json.solicitud).toMatchObject({ codigo, telefono: '+51912345678' });

    const cambio = await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: admin, cuerpo: { anterior: 'nueva', nuevo: 'contactada' } });
    expect(cambio.estado).toBe(200);
    // Alguien con la pantalla desactualizada no pisa el cambio.
    const tarde = await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: admin, cuerpo: { anterior: 'nueva', nuevo: 'descartada' } });
    expect(tarde.estado).toBe(409);
    expect(tarde.json.estadoActual).toBe('contactada');
    expect((await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: admin, cuerpo: { anterior: 'contactada', nuevo: 'nueva' } })).estado).toBe(422);

    const hist = (await pedir(`/api/solicitudes/${codigo}`, { cookie: admin })).json.solicitud.historial;
    expect(hist.at(-1)).toMatchObject({ estado_anterior: 'nueva', estado_nuevo: 'contactada', actor: 'jefa@meybi.pe' });

    const aud = await pedir('/api/auditoria', { cookie: admin });
    const acciones = aud.json.filas.map((f: any) => f.accion);
    expect(acciones).toEqual(expect.arrayContaining(['alta_inicial', 'ingreso', 'ver_solicitud', 'cambiar_estado']));
  });

  it('bloquea peticiones desde otro sitio (CSRF)', async () => {
    const r = await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: admin, origen: 'https://malo.example', cuerpo: { anterior: 'contactada', nuevo: 'agendada' } });
    expect(r.estado).toBe(403);
  });

  let recepcion = '';
  it('crea una cuenta de recepción con enlace de un solo uso', async () => {
    const r = await pedir('/api/usuarios', { metodo: 'POST', cookie: admin, cuerpo: { correo: 'recepcion@meybi.pe', nombre: 'Rosa', rol: 'recepcion' } });
    expect(r.estado).toBe(201);
    const token = r.json.enlace.split('#')[1];
    expect((await pedir('/api/usuarios', { metodo: 'POST', cookie: admin, cuerpo: { correo: 'recepcion@meybi.pe', nombre: 'Rosa', rol: 'recepcion' } })).estado).toBe(409);

    // Sin contraseña todavía: no puede ingresar.
    expect((await pedir('/api/ingreso', { metodo: 'POST', cuerpo: { correo: 'recepcion@meybi.pe', clave: '' } })).estado).toBe(422);

    expect((await pedir('/api/enlace/consultar', { metodo: 'POST', cuerpo: { token } })).json).toMatchObject({ correo: 'recepcion@meybi.pe', nombre: 'Rosa' });
    expect((await pedir('/api/enlace/usar', { metodo: 'POST', cuerpo: { token, clave: 'rosa' } })).estado).toBe(422);
    expect((await pedir('/api/enlace/usar', { metodo: 'POST', cuerpo: { token, clave: 'girasoles en la ventana' } })).estado).toBe(200);
    expect((await pedir('/api/enlace/usar', { metodo: 'POST', cuerpo: { token, clave: 'otra clave muy larga' } })).estado).toBe(404);

    const ingreso = await pedir('/api/ingreso', { metodo: 'POST', ip: '198.51.100.1', cuerpo: { correo: 'RECEPCION@meybi.pe', clave: 'girasoles en la ventana' } });
    expect(ingreso.estado).toBe(200);
    recepcion = ingreso.cookie;
  });

  it('recepción cambia estados pero no reabre, ni ve usuarios ni auditoría', async () => {
    expect((await pedir('/api/usuarios', { cookie: recepcion })).estado).toBe(403);
    expect((await pedir('/api/auditoria', { cookie: recepcion })).estado).toBe(403);
    expect((await pedir('/api/yo', { cookie: recepcion })).json.permisos).not.toContain('reabrir_solicitud');
    const ok = await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: recepcion, cuerpo: { anterior: 'contactada', nuevo: 'agendada' } });
    expect(ok.estado).toBe(200);
    const reabrir = await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: recepcion, cuerpo: { anterior: 'agendada', nuevo: 'contactada' } });
    expect(reabrir.estado).toBe(403);
    // Administración sí puede reabrir.
    expect((await pedir(`/api/solicitudes/${codigo}/estado`, { metodo: 'POST', cookie: admin, cuerpo: { anterior: 'agendada', nuevo: 'contactada' } })).estado).toBe(200);
  });

  it('bloquea tras 5 contraseñas incorrectas, sin revelar si el correo existe', async () => {
    const ip = '192.0.2.50';
    const inexistente = await pedir('/api/ingreso', { metodo: 'POST', ip, cuerpo: { correo: 'nadie@meybi.pe', clave: 'algo cualquiera' } });
    const malo = await pedir('/api/ingreso', { metodo: 'POST', ip, cuerpo: { correo: 'recepcion@meybi.pe', clave: 'algo cualquiera' } });
    expect(inexistente.json.error).toBe(malo.json.error);
    for (let i = 0; i < 4; i++) await pedir('/api/ingreso', { metodo: 'POST', ip, cuerpo: { correo: 'recepcion@meybi.pe', clave: `mala ${i}` } });
    const bloqueado = await pedir('/api/ingreso', { metodo: 'POST', ip, cuerpo: { correo: 'recepcion@meybi.pe', clave: 'girasoles en la ventana' } });
    expect(bloqueado.estado).toBe(429);
  });

  it('administración no puede quitarse su propio acceso', async () => {
    const r = await pedir('/api/usuarios/jefa%40meybi.pe', { metodo: 'PATCH', cookie: admin, cuerpo: { activo: false } });
    expect(r.estado).toBe(422);
  });

  it('al desactivar a alguien, su sesión deja de valer', async () => {
    expect((await pedir('/api/yo', { cookie: recepcion })).estado).toBe(200);
    const r = await pedir('/api/usuarios/recepcion%40meybi.pe', { metodo: 'PATCH', cookie: admin, cuerpo: { activo: false } });
    expect(r.estado).toBe(200);
    expect((await pedir('/api/yo', { cookie: recepcion })).estado).toBe(401);
    const usuarios = (await pedir('/api/usuarios', { cookie: admin })).json.usuarios;
    expect(usuarios.find((u: any) => u.correo === 'recepcion@meybi.pe')).toMatchObject({ activo: false, tiene_clave: true });
    expect(JSON.stringify(usuarios)).not.toContain('pbkdf2');
  });

  it('cambiar la propia contraseña exige la actual', async () => {
    expect((await pedir('/api/mi-clave', { metodo: 'POST', cookie: admin, cuerpo: { actual: 'mal', nueva: 'nueva frase muy segura' } })).estado).toBe(401);
    expect((await pedir('/api/mi-clave', { metodo: 'POST', cookie: admin, cuerpo: { actual: 'una frase larga y segura', nueva: 'nueva frase muy segura' } })).estado).toBe(200);
    expect((await pedir('/api/yo', { cookie: admin })).estado).toBe(200);
  });

  it('la auditoría no se puede editar ni borrar', async () => {
    await expect(db.consultar({ texto: `DELETE FROM auditoria_backoffice`, valores: [] })).rejects.toThrow(/auditoría/);
    await expect(db.consultar({ texto: `UPDATE auditoria_backoffice SET actor = 'otro'`, valores: [] })).rejects.toThrow(/auditoría/);
  });

  it('caja: solo administración; lee los movimientos antiguos sin errores de redondeo', async () => {
    expect((await pedir('/api/caja?mes=2026-06', { cookie: recepcion })).estado).toBe(401); // recepción fue desactivada antes
    const r = await pedir('/api/caja?mes=2026-06', { cookie: admin });
    expect(r.estado).toBe(200);
    expect(r.json.movimientos.map((m: any) => [m.id, m.centimos])).toEqual([['antiguo2', 20], ['antiguo1', 10]]);
    expect((await pedir('/api/caja?mes=junio', { cookie: admin })).estado).toBe(422);
  });

  it('caja: registra en Firebase con montos en céntimos y deja auditoría', async () => {
    const cuerpo = { sede: 'MEYBI', tipo: 'ingreso', fecha: '2026-06-10', descripcion: '<img src=x onerror=alert(1)>', categoria: 'Actividad de empresa', metodo: 'yape', monto: '0.29' };
    const r = await pedir('/api/caja', { metodo: 'POST', cookie: admin, cuerpo });
    expect(r.estado).toBe(201);
    const guardado = caja.docs.get(r.json.id)!;
    expect(guardado).toMatchObject({ mesRef: '2026-06', monto: 0.29, montoCentimos: 29, creadoPor: 'jefa@meybi.pe', descripcion: cuerpo.descripcion });
    const aud = await db.consultar({ texto: `SELECT detalle FROM auditoria_backoffice WHERE accion = 'caja_registrar' AND entidad_id = $1`, valores: [r.json.id] });
    expect(aud[0].detalle).toMatchObject({ centimos: 29, sede: 'MEYBI' });
    expect((await pedir('/api/caja', { metodo: 'POST', cookie: admin, cuerpo: { ...cuerpo, monto: '1.500' } })).estado).toBe(422);
  });

  it('caja: si Firebase falla, avisa el error y no guarda nada', async () => {
    const antes = caja.docs.size;
    caja.fallar(true);
    const r = await pedir('/api/caja', { metodo: 'POST', cookie: admin, cuerpo: { sede: 'COES', tipo: 'egreso', fecha: '2026-06-11', descripcion: 'Luz', categoria: 'Gasto de alquiler', metodo: 'efectivo', monto: '40' } });
    caja.fallar(false);
    expect(r.estado).toBe(502);
    expect(r.json.error).toMatch(/No se guardó/);
    expect(caja.docs.size).toBe(antes);
  });

  it('caja: borrar exige motivo y guarda una copia completa en la auditoría', async () => {
    expect((await pedir('/api/caja/antiguo1/borrar', { metodo: 'POST', cookie: admin, cuerpo: { motivo: '' } })).estado).toBe(422);
    const r = await pedir('/api/caja/antiguo1/borrar', { metodo: 'POST', cookie: admin, cuerpo: { motivo: 'Registro duplicado' } });
    expect(r.estado).toBe(200);
    expect(caja.docs.has('antiguo1')).toBe(false);
    const [fila] = await db.consultar({ texto: `SELECT detalle FROM auditoria_backoffice WHERE accion = 'caja_borrar' AND entidad_id = 'antiguo1'`, valores: [] });
    expect(fila.detalle).toMatchObject({ motivo: 'Registro duplicado', movimiento: { id: 'antiguo1', monto: 0.1, descripcion: 'Sesión' } });
    expect((await pedir('/api/caja/antiguo1/borrar', { metodo: 'POST', cookie: admin, cuerpo: { motivo: 'otra vez' } })).estado).toBe(404);
  });

  it('caja: respaldo descargable con toda la colección', async () => {
    const r = await pedir('/api/caja/respaldo', { cookie: admin });
    expect(r.estado).toBe(200);
    expect(r.headers.get('Content-Disposition')).toMatch(/respaldo-caja-\d{4}-\d{2}-\d{2}\.json/);
    expect(r.json.documentos.length).toBe(caja.docs.size);
  });

  it('cerrar sesión invalida la cookie', async () => {
    expect((await pedir('/api/salida', { metodo: 'POST', cookie: admin })).estado).toBe(200);
    expect((await pedir('/api/yo', { cookie: admin })).estado).toBe(401);
  });

  it('sin secretos configurados, se niega todo', async () => {
    const r = await worker.fetch(new Request(`${ORIGEN}/api/yo`), { ...env, CLAVE_PIMIENTA: undefined } as Entorno, {} as ExecutionContext);
    expect(r.status).toBe(503);
  });
});
