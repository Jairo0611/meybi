/**
 * Ingreso propio del Backoffice: correo + contraseña, sesión en cookie HttpOnly.
 *
 *   POST /api/ingreso              { correo, clave }       → abre sesión (cookie)
 *   GET  /api/alta-inicial                                 → ¿se puede crear la primera cuenta?
 *   POST /api/alta-inicial         { codigo, correo, nombre, clave }
 *   POST /api/enlace/consultar     { token }               → a quién pertenece un enlace de contraseña
 *   POST /api/enlace/usar          { token, clave }        → define la contraseña con el enlace
 */
import { z } from 'zod';
import type { RepositorioBackoffice, Usuario } from './repositorio';
import { hashClave, problemaConClave, sha256Hex, tokenAleatorio, verificarClave } from './claves';
import { respuestaJson } from './respuesta';

export const COOKIE = '__Host-meybi_bo';
/** Duración máxima de una sesión y minutos sin actividad antes de pedir la contraseña otra vez. */
export const SESION_HORAS = 10;
export const INACTIVIDAD_MINUTOS = 60;
/** Bloqueo temporal tras varios fallos. */
export const VENTANA_MINUTOS = 15;
export const MAX_FALLOS_CORREO = 5;
export const MAX_FALLOS_IP = 30;
/** Vigencia de los enlaces para crear o restablecer contraseña. */
export const ENLACE_HORAS = 48;

export interface DepsIngreso {
  repo: RepositorioBackoffice;
  pimienta: string;
  codigoAltaInicial?: string;
  ipHash: string | null;
  agente: string | null;
  /** true si se pasó el límite por minuto de Cloudflare. */
  limitado: () => Promise<boolean>;
}

const error = (estado: number, mensaje: string) => respuestaJson({ ok: false, error: mensaje }, estado);
const correo = z.email().max(254).transform((v) => v.trim().toLowerCase());

export function cookieSesion(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESION_HORAS * 3600}`;
}
export const cookieBorrada = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function tokenDeCookie(request: Request): string | null {
  const m = (request.headers.get('Cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`));
  return m ? m[1] : null;
}

async function leerJson(request: Request): Promise<unknown> {
  const texto = await request.text();
  if (texto.length > 4096) throw new Error('grande');
  return JSON.parse(texto);
}

/** Compara dos textos sin filtrar por el tiempo cuánto coinciden. */
async function igualesSeguros(a: string, b: string) {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let d = 0;
  for (let i = 0; i < ha.length; i++) d |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return d === 0;
}

async function abrir(deps: DepsIngreso, usuario: Usuario): Promise<Response> {
  const token = tokenAleatorio();
  await deps.repo.abrirSesion(await sha256Hex(token), usuario, SESION_HORAS, deps.agente);
  const r = respuestaJson({ ok: true, usuario: { correo: usuario.correo, nombre: usuario.nombre, rol: usuario.rol } });
  r.headers.append('Set-Cookie', cookieSesion(token));
  return r;
}

/** Devuelve una respuesta si la ruta es de ingreso; null si no le corresponde. */
export async function manejarIngreso(request: Request, url: URL, deps: DepsIngreso): Promise<Response | null> {
  const ruta = url.pathname.replace(/\/+$/, '');
  const metodo = request.method;

  if (ruta === '/api/ingreso' && metodo === 'POST') {
    if (await deps.limitado()) return error(429, 'Demasiados intentos. Espera un minuto.');
    let cuerpo: unknown;
    try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
    const d = z.object({ correo, clave: z.string().min(1).max(128) }).safeParse(cuerpo);
    if (!d.success) return error(422, 'Escribe tu correo y tu contraseña.');

    const fallos = await deps.repo.fallosRecientes(d.data.correo, deps.ipHash, VENTANA_MINUTOS);
    if (fallos.porCorreo >= MAX_FALLOS_CORREO || fallos.porIp >= MAX_FALLOS_IP) {
      return error(429, `Hubo varios intentos fallidos. Por seguridad, espera ${VENTANA_MINUTOS} minutos e inténtalo de nuevo.`);
    }
    const u = await deps.repo.usuarioParaIngreso(d.data.correo);
    // Siempre se calcula el hash, exista o no el usuario, para no revelar qué correos existen.
    const ok = await verificarClave(d.data.clave, u?.clave_hash ?? null, deps.pimienta);
    if (!u || !ok || !u.activo) {
      await deps.repo.registrarIntento(d.data.correo, deps.ipHash, false);
      return error(401, 'Correo o contraseña incorrectos.');
    }
    await deps.repo.registrarIntento(d.data.correo, deps.ipHash, true);
    return abrir(deps, u);
  }

  if (ruta === '/api/alta-inicial') {
    const disponible = Boolean(deps.codigoAltaInicial && deps.codigoAltaInicial.length >= 12) && (await deps.repo.cantidadUsuarios()) === 0;
    if (metodo === 'GET') return respuestaJson({ ok: true, disponible });
    if (metodo !== 'POST') return error(405, 'Método no permitido.');
    if (!disponible) return error(403, 'La cuenta inicial ya fue creada. Ingresa con tu correo y contraseña.');
    if (await deps.limitado()) return error(429, 'Demasiados intentos. Espera un minuto.');
    const fallos = await deps.repo.fallosRecientes('alta-inicial', deps.ipHash, VENTANA_MINUTOS);
    if (fallos.porCorreo >= MAX_FALLOS_CORREO) return error(429, `Hubo varios intentos fallidos. Espera ${VENTANA_MINUTOS} minutos.`);
    let cuerpo: unknown;
    try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
    const d = z.object({
      codigo: z.string().max(200),
      correo,
      nombre: z.string().trim().min(2, 'Escribe tu nombre.').max(80),
      clave: z.string().max(200),
    }).strict().safeParse(cuerpo);
    if (!d.success) return error(422, d.error.issues[0]?.message ?? 'Revisa los datos.');
    if (!(await igualesSeguros(d.data.codigo.trim(), deps.codigoAltaInicial!.trim()))) {
      await deps.repo.registrarIntento('alta-inicial', deps.ipHash, false);
      return error(403, 'El código de alta no coincide.');
    }
    const problema = problemaConClave(d.data.clave, d.data.correo);
    if (problema) return error(422, problema);
    const creado = await deps.repo.crearPrimerAdmin(d.data.correo, d.data.nombre, await hashClave(d.data.clave, deps.pimienta));
    if (!creado) return error(409, 'La cuenta inicial ya fue creada.');
    return abrir(deps, { correo: d.data.correo, nombre: d.data.nombre, rol: 'administracion', activo: true });
  }

  // El token viaja en el cuerpo (nunca en la dirección) para que no quede en registros.
  if ((ruta === '/api/enlace/consultar' || ruta === '/api/enlace/usar') && metodo === 'POST') {
    if (await deps.limitado()) return error(429, 'Demasiados intentos. Espera un minuto.');
    let cuerpo: unknown;
    try { cuerpo = await leerJson(request); } catch { return error(400, 'Formato no válido.'); }
    const d = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), clave: z.string().max(200).optional() }).strict().safeParse(cuerpo);
    const vencido = 'Este enlace ya se usó o venció. Pide uno nuevo a administración.';
    if (!d.success) return error(404, vencido);
    const hash = await sha256Hex(d.data.token);
    const enlace = await deps.repo.enlaceVigente(hash);
    if (!enlace) return error(404, vencido);
    if (ruta === '/api/enlace/consultar') return respuestaJson({ ok: true, ...enlace });
    if (!d.data.clave) return error(422, 'Escribe una contraseña.');
    const problema = problemaConClave(d.data.clave, enlace.correo);
    if (problema) return error(422, problema);
    const listo = await deps.repo.usarEnlaceClave(hash, await hashClave(d.data.clave, deps.pimienta));
    if (!listo) return error(404, vencido);
    return respuestaJson({ ok: true });
  }

  return null;
}

/** Genera un enlace nuevo para definir contraseña. Devuelve la ruta (con el token) o null. */
export async function nuevoEnlaceClave(repo: RepositorioBackoffice, correoUsuario: string, actor: { correo: string; rol: Usuario['rol'] }) {
  const token = tokenAleatorio();
  const ok = await repo.crearEnlaceClave(await sha256Hex(token), correoUsuario, ENLACE_HORAS, actor);
  return ok ? `/clave.html#${token}` : null;
}
