/**
 * API del Backoffice (todas las rutas exigen un usuario ya identificado y activo).
 *
 *   GET   /api/yo                          → usuario actual, rol y permisos
 *   POST  /api/salida                      → cierra la sesión
 *   POST  /api/mi-clave                    { actual, nueva }
 *   GET   /api/catalogos                   → estados, servicios, modalidades, días, franjas…
 *   GET   /api/solicitudes?estado=&q=&desde=&hasta=&pagina=
 *   GET   /api/solicitudes/:codigo         → detalle + historial (queda en auditoría)
 *   POST  /api/solicitudes/:codigo/estado  { anterior, nuevo }
 *   GET   /api/usuarios                    (administración)
 *   POST  /api/usuarios                    { correo, nombre, rol }  (administración)
 *   PATCH /api/usuarios/:correo            { rol?, activo?, nombre? } (administración)
 *   POST  /api/usuarios/:correo/enlace     → enlace nuevo para definir contraseña (administración)
 *   GET   /api/auditoria?pagina=&entidad=  (administración)
 *   GET   /api/caja?mes=AAAA-MM            → movimientos del mes (Firebase)  (administración)
 *   POST  /api/caja                        { sede, tipo, fecha, descripcion, categoria, metodo, monto }
 *   POST  /api/caja/:id/borrar             { motivo }  → copia completa a la auditoría y borra
 *   GET   /api/caja/respaldo               → descarga JSON con toda la colección
 */
import { z } from 'zod';
import type { Actor, RepositorioBackoffice, Rol, Usuario } from './repositorio';
import { hashClave, problemaConClave, verificarClave } from './claves';
import { cookieBorrada, nuevoEnlaceClave } from './autenticacion';
import { respuestaJson } from './respuesta';
import type { ClienteFirestore } from './firestore';
import {
  CATEGORIAS, COLECCION_CAJA, METODOS, SEDES, documentoNuevo, esquemaBorrado, esquemaMovimiento, movimientosDelMes, normalizar,
} from './caja';
import {
  opcionesServicio, opcionesModalidad, opcionesDias, opcionesFranja, opcionesParaQuien, opcionesContacto,
} from '../../web/src/content/citas';

export const PERMISOS = {
  recepcion: ['ver_solicitudes', 'cambiar_estado'],
  administracion: [
    'ver_solicitudes', 'cambiar_estado', 'reabrir_solicitud', 'gestionar_usuarios', 'ver_auditoria',
    'ver_caja', 'registrar_caja', 'borrar_caja', 'respaldo_caja',
  ],
} as const satisfies Record<Rol, readonly string[]>;

export type Permiso = (typeof PERMISOS)['administracion'][number];

export const puede = (rol: Rol, permiso: Permiso) => (PERMISOS[rol] as readonly string[]).includes(permiso);

const POR_PAGINA = 25;

const error = (estado: number, mensaje: string, extra: Record<string, unknown> = {}) =>
  respuestaJson({ ok: false, error: mensaje, ...extra }, estado);

const codigoValido = z.string().regex(/^[A-Z0-9]{6}$/);
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined);
const rol = z.enum(['recepcion', 'administracion']);

const esquemaFiltro = z.object({
  estado: z.string().regex(/^[a-z_]{2,30}$/).optional().catch(undefined),
  q: z.string().trim().max(60).optional().catch(undefined),
  desde: fecha,
  hasta: fecha,
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1),
});

const esquemaCambioEstado = z.object({
  anterior: z.string().regex(/^[a-z_]{2,30}$/),
  nuevo: z.string().regex(/^[a-z_]{2,30}$/),
}).strict();

const esquemaNuevoUsuario = z.object({
  correo: z.email('Revisa el correo.').max(254).transform((v) => v.trim().toLowerCase()),
  nombre: z.string().trim().min(2, 'Escribe el nombre.').max(80),
  rol,
}).strict();

const esquemaCambioUsuario = z.object({
  rol: rol.optional(),
  activo: z.boolean().optional(),
  nombre: z.string().trim().min(2).max(80).optional(),
}).strict().refine((d) => Object.keys(d).length > 0, 'Nada que cambiar.');

async function leerJson(request: Request): Promise<unknown> {
  const texto = await request.text();
  if (texto.length > 4096) throw new Error('grande');
  return JSON.parse(texto);
}

export interface Sesion {
  usuario: Usuario;
  /** SHA-256 del token de la sesión actual. */
  sesionHash: string;
  pimienta: string;
  /** Cliente de Firebase para la caja, o null si falta la cuenta de servicio. */
  caja?: () => ClienteFirestore | null;
  ahora?: () => Date;
}

export async function manejarApi(
  request: Request,
  url: URL,
  { usuario, sesionHash, pimienta, caja, ahora = () => new Date() }: Sesion,
  repo: RepositorioBackoffice,
): Promise<Response> {
  const actor: Actor = { correo: usuario.correo, rol: usuario.rol };
  const ruta = url.pathname.replace(/\/+$/, '');
  const metodo = request.method;
  const exigir = (p: Permiso) => (puede(usuario.rol, p) ? null : error(403, 'Tu rol no permite esta acción.'));

  if (ruta === '/api/yo' && metodo === 'GET') {
    return respuestaJson({ ok: true, usuario: { correo: usuario.correo, nombre: usuario.nombre, rol: usuario.rol }, permisos: PERMISOS[usuario.rol] });
  }

  if (ruta === '/api/salida' && metodo === 'POST') {
    await repo.cerrarSesion(sesionHash, actor);
    const r = respuestaJson({ ok: true });
    r.headers.append('Set-Cookie', cookieBorrada);
    return r;
  }

  if (ruta === '/api/mi-clave' && metodo === 'POST') {
    let cuerpo: unknown;
    try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
    const d = z.object({ actual: z.string().max(200), nueva: z.string().max(200) }).strict().safeParse(cuerpo);
    if (!d.success) return error(422, 'Completa los dos campos.');
    const u = await repo.usuarioParaIngreso(usuario.correo);
    if (!(await verificarClave(d.data.actual, u?.clave_hash ?? null, pimienta))) return error(401, 'Tu contraseña actual no coincide.');
    const problema = problemaConClave(d.data.nueva, usuario.correo);
    if (problema) return error(422, problema);
    await repo.cambiarMiClave(actor, await hashClave(d.data.nueva, pimienta), sesionHash);
    return respuestaJson({ ok: true });
  }

  if (ruta === '/api/catalogos' && metodo === 'GET') {
    return respuestaJson({
      ok: true,
      estados: await repo.estados(),
      servicios: opcionesServicio,
      modalidades: opcionesModalidad,
      dias: opcionesDias,
      franjas: opcionesFranja,
      paraQuien: opcionesParaQuien,
      contacto: opcionesContacto,
    });
  }

  if (ruta === '/api/solicitudes' && metodo === 'GET') {
    const f = esquemaFiltro.parse(Object.fromEntries(url.searchParams));
    const [lista, conteo] = await Promise.all([
      repo.listarSolicitudes({ estado: f.estado, busqueda: f.q || undefined, desde: f.desde, hasta: f.hasta, pagina: f.pagina, porPagina: POR_PAGINA }),
      repo.conteoPorEstado(),
    ]);
    return respuestaJson({ ok: true, ...lista, pagina: f.pagina, porPagina: POR_PAGINA, conteo });
  }

  const mSolicitud = ruta.match(/^\/api\/solicitudes\/([^/]+)(\/estado)?$/);
  if (mSolicitud) {
    const codigo = codigoValido.safeParse(decodeURIComponent(mSolicitud[1]).toUpperCase());
    if (!codigo.success) return error(404, 'No existe esa solicitud.');

    if (!mSolicitud[2] && metodo === 'GET') {
      const detalle = await repo.verSolicitud(codigo.data, actor);
      return detalle ? respuestaJson({ ok: true, solicitud: detalle }) : error(404, 'No existe esa solicitud.');
    }

    if (mSolicitud[2] && metodo === 'POST') {
      const negado = exigir('cambiar_estado');
      if (negado) return negado;
      let cuerpo: unknown;
      try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
      const d = esquemaCambioEstado.safeParse(cuerpo);
      if (!d.success) return error(422, 'Datos no válidos.');
      if (d.data.anterior === d.data.nuevo) return error(422, 'La solicitud ya está en ese estado.');

      const estados = await repo.estados();
      const de = estados.find((e) => e.id === d.data.anterior);
      const a = estados.find((e) => e.id === d.data.nuevo);
      if (!de || !a) return error(422, 'Estado desconocido.');
      if (a.id === 'nueva') return error(422, 'Una solicitud no puede volver a "Nueva".');
      // Recepción no reabre solicitudes cerradas (agendada, no concretada, descartada): eso lo hace administración.
      if (de.final && !puede(usuario.rol, 'reabrir_solicitud')) {
        return error(403, 'Esta solicitud ya está cerrada. Pide a administración que la reabra.');
      }

      const cambiado = await repo.cambiarEstado(codigo.data, d.data.anterior, d.data.nuevo, actor);
      if (!cambiado) {
        const actual = await repo.estadoActual(codigo.data);
        if (!actual) return error(404, 'No existe esa solicitud.');
        return error(409, 'Otra persona cambió esta solicitud hace un momento. Revisa el estado actual.', { estadoActual: actual });
      }
      return respuestaJson({ ok: true, estado: d.data.nuevo });
    }
    return error(405, 'Método no permitido.');
  }

  if (ruta === '/api/usuarios' || ruta.startsWith('/api/usuarios/')) {
    const negado = exigir('gestionar_usuarios');
    if (negado) return negado;

    if (ruta === '/api/usuarios' && metodo === 'GET') {
      return respuestaJson({ ok: true, usuarios: await repo.listarUsuarios(), roles: [
        { id: 'recepcion', nombre: 'Recepción' }, { id: 'administracion', nombre: 'Administración' },
      ] });
    }
    if (ruta === '/api/usuarios' && metodo === 'POST') {
      let cuerpo: unknown;
      try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
      const d = esquemaNuevoUsuario.safeParse(cuerpo);
      if (!d.success) return error(422, d.error.issues[0]?.message ?? 'Datos no válidos.');
      const creado = await repo.crearUsuario(d.data, actor);
      if (!creado) return error(409, 'Ese correo ya tiene usuario.');
      return respuestaJson({ ok: true, enlace: await nuevoEnlaceClave(repo, d.data.correo, actor) }, 201);
    }

    const mEnlace = ruta.match(/^\/api\/usuarios\/([^/]+)\/enlace$/);
    if (mEnlace && metodo === 'POST') {
      const correo = decodeURIComponent(mEnlace[1]).toLowerCase();
      const enlace = await nuevoEnlaceClave(repo, correo, actor);
      return enlace ? respuestaJson({ ok: true, enlace }) : error(404, 'No existe ese usuario o está desactivado.');
    }

    const mUsuario = ruta.match(/^\/api\/usuarios\/([^/]+)$/);
    if (mUsuario && metodo === 'PATCH') {
      const correo = decodeURIComponent(mUsuario[1]).toLowerCase();
      let cuerpo: unknown;
      try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
      const d = esquemaCambioUsuario.safeParse(cuerpo);
      if (!d.success) return error(422, 'Datos no válidos.');
      const quitaAdmin = d.data.activo === false || d.data.rol === 'recepcion';
      if (correo === usuario.correo && quitaAdmin) {
        return error(422, 'No puedes quitarte tu propio acceso de administración. Pídeselo a otra persona de administración.');
      }
      if (quitaAdmin) {
        const objetivo = await repo.usuarioPorCorreo(correo);
        if (objetivo?.rol === 'administracion' && objetivo.activo && (await repo.contarAdminsActivos()) <= 1) {
          return error(422, 'Debe quedar al menos una persona con rol de administración.');
        }
      }
      const ok = await repo.actualizarUsuario(correo, d.data, actor);
      return ok ? respuestaJson({ ok: true }) : error(404, 'No existe ese usuario.');
    }
    return error(405, 'Método no permitido.');
  }

  if (ruta === '/api/auditoria' && metodo === 'GET') {
    const negado = exigir('ver_auditoria');
    if (negado) return negado;
    const pagina = z.coerce.number().int().min(1).max(10_000).catch(1).parse(url.searchParams.get('pagina'));
    const entidad = z.string().max(254).optional().catch(undefined).parse(url.searchParams.get('entidad') || undefined);
    const r = await repo.auditoria(pagina, 50, entidad);
    return respuestaJson({ ok: true, ...r, pagina, porPagina: 50 });
  }

  if (ruta === '/api/caja' || ruta.startsWith('/api/caja/')) {
    const negado = exigir('ver_caja');
    if (negado) return negado;
    const fs = caja?.() ?? null;
    if (!fs) return error(503, 'La caja aún no está conectada a Firebase (falta FIREBASE_CUENTA_SERVICIO).');

    if (ruta === '/api/caja' && metodo === 'GET') {
      const mes = url.searchParams.get('mes') ?? '';
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return error(422, 'Elige un mes.');
      return respuestaJson({
        ok: true,
        mes,
        movimientos: await movimientosDelMes(fs, mes),
        catalogos: { sedes: SEDES, categorias: CATEGORIAS, metodos: METODOS },
        permisos: { registrar: puede(usuario.rol, 'registrar_caja'), borrar: puede(usuario.rol, 'borrar_caja') },
      });
    }

    if (ruta === '/api/caja' && metodo === 'POST') {
      const negado2 = exigir('registrar_caja');
      if (negado2) return negado2;
      let cuerpo: unknown;
      try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
      const d = esquemaMovimiento.safeParse(cuerpo);
      if (!d.success) return error(422, d.error.issues[0]?.message ?? 'Revisa los datos.');
      const doc = documentoNuevo(d.data, usuario.correo, ahora());
      // Si Firebase falla, el error llega a la pantalla: no hay "guardado" falso.
      const id = await fs.crear(COLECCION_CAJA, doc);
      try {
        await repo.auditar(actor, 'caja_registrar', 'caja', id, {
          sede: doc.sede, tipo: doc.tipo, fecha: doc.fecha, categoria: doc.categoria, metodo: doc.metodo,
          centimos: d.data.monto, descripcion: doc.descripcion,
        });
      } catch (e) {
        // Sin auditoría no queda el movimiento: se deshace para no tener registros sin rastro.
        await fs.borrar(COLECCION_CAJA, id).catch(() => undefined);
        throw e;
      }
      return respuestaJson({ ok: true, id, movimiento: normalizar({ ...doc, montoCentimos: d.data.monto, creadoEn: doc.creadoEn.toISOString(), id }) }, 201);
    }

    if (ruta === '/api/caja/respaldo' && metodo === 'GET') {
      const negado2 = exigir('respaldo_caja');
      if (negado2) return negado2;
      const todo = await fs.listarTodo(COLECCION_CAJA);
      await repo.auditar(actor, 'caja_respaldo', 'caja', null, { documentos: todo.length });
      const fecha = ahora().toISOString().slice(0, 10);
      return new Response(JSON.stringify({ coleccion: COLECCION_CAJA, generado: ahora().toISOString(), documentos: todo }, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="respaldo-caja-${fecha}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const mBorrar = ruta.match(/^\/api\/caja\/([A-Za-z0-9_-]{1,64})\/borrar$/);
    if (mBorrar && metodo === 'POST') {
      const negado2 = exigir('borrar_caja');
      if (negado2) return negado2;
      let cuerpo: unknown;
      try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
      const d = esquemaBorrado.safeParse(cuerpo);
      if (!d.success) return error(422, d.error.issues[0]?.message ?? 'Escribe el motivo.');
      const id = mBorrar[1];
      const original = await fs.leer(COLECCION_CAJA, id);
      if (!original) return error(404, 'Ese movimiento ya no existe. Actualiza la lista.');
      // Primero la copia completa en la auditoría (no se puede borrar), después el borrado en Firebase.
      await repo.auditar(actor, 'caja_borrar', 'caja', id, { motivo: d.data.motivo, movimiento: original });
      try {
        await fs.borrar(COLECCION_CAJA, id);
      } catch (e) {
        await repo.auditar(actor, 'caja_borrar_fallido', 'caja', id, { motivo: d.data.motivo }).catch(() => undefined);
        throw e;
      }
      return respuestaJson({ ok: true });
    }
    return error(405, 'Método no permitido.');
  }

  return error(404, 'No encontrado.');
}
