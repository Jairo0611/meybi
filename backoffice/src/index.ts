/**
 * Worker del Backoffice de MEYBI (aparte de la web pública).
 *
 * - Páginas públicas: /ingresar.html, /clave.html, /alta.html y sus estilos y scripts.
 * - Todo lo demás (la aplicación y /api/*) exige una sesión válida.
 * - Entorno: ENTORNO = "produccion" usa DATABASE_URL; si no, DATABASE_URL_DEV (vistas previas y local).
 */
import type { Entorno } from './entorno';
import { ejecutorNeon, repositorioBackoffice, type Ejecutor } from './repositorio';
import { manejarApi } from './rutas';
import { INACTIVIDAD_MINUTOS, cookieBorrada, manejarIngreso, tokenDeCookie } from './autenticacion';
import { huellaIp, sha256Hex } from './claves';
import { respuestaJson } from './respuesta';
import { ErrorFirestore, clienteFirestore, leerCuentaServicio, type ClienteFirestore } from './firestore';

/** Archivos que se pueden ver sin sesión. */
const PUBLICOS = new Set(['/ingresar', '/ingresar.html', '/clave', '/clave.html', '/alta', '/alta.html',
  '/estilos.css', '/comun.js', '/ingresar.js', '/clave.js', '/alta.js', '/favicon.svg', '/robots.txt']);

const CABECERAS_SEGURIDAD: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

function conSeguridad(r: Response): Response {
  const nueva = new Response(r.body, r);
  for (const [k, v] of Object.entries(CABECERAS_SEGURIDAD)) nueva.headers.set(k, v);
  return nueva;
}

/** Bloquea peticiones que cambian datos desde otro sitio (CSRF), además de la cookie SameSite=Strict. */
function mismoOrigen(request: Request, url: URL): boolean {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const origen = request.headers.get('Origin');
  if (origen !== url.origin) return false;
  if (request.headers.get('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin') return false;
  return (request.headers.get('Content-Type') ?? '').includes('application/json');
}

function configurado(env: Entorno) {
  const baseDatos = env.ENTORNO === 'produccion' ? env.DATABASE_URL : env.DATABASE_URL_DEV;
  const pimienta = env.CLAVE_PIMIENTA ?? '';
  const faltan: string[] = [];
  if (!/^postgres(ql)?:\/\//.test(baseDatos ?? '')) faltan.push(env.ENTORNO === 'produccion' ? 'DATABASE_URL' : 'DATABASE_URL_DEV');
  if (pimienta.length < 32) faltan.push('CLAVE_PIMIENTA');
  return { baseDatos: baseDatos ?? '', pimienta, faltan };
}

/** Firebase (caja) desde el secreto FIREBASE_CUENTA_SERVICIO: el JSON de la cuenta de servicio. */
function cajaDesdeEntorno(env: Entorno): ClienteFirestore | null {
  // La caja solo tiene datos reales: en vistas previas y en local queda apagada.
  if (env.ENTORNO !== 'produccion') return null;
  const cuenta = leerCuentaServicio(env.FIREBASE_CUENTA_SERVICIO);
  if (!cuenta) return null;
  if (env.FIREBASE_PROYECTO && cuenta.project_id !== env.FIREBASE_PROYECTO) {
    console.error('La cuenta de servicio de Firebase es de otro proyecto.');
    return null;
  }
  return clienteFirestore(cuenta);
}

async function manejar(
  request: Request,
  env: Entorno,
  fabrica: (url: string) => Ejecutor,
  fabricaCaja: (env: Entorno) => ClienteFirestore | null,
): Promise<Response> {
  const url = new URL(request.url);
  const ruta = url.pathname;
  const esApi = ruta.startsWith('/api/');

  if (PUBLICOS.has(ruta)) return env.ASSETS.fetch(request);
  if (!mismoOrigen(request, url)) return respuestaJson({ ok: false, error: 'Origen no permitido.' }, 403);

  const cfg = configurado(env);
  if (cfg.faltan.length) {
    console.error(`Backoffice sin configurar: faltan ${cfg.faltan.join(', ')}`);
    return esApi
      ? respuestaJson({ ok: false, error: `El Backoffice aún no está configurado (faltan: ${cfg.faltan.join(', ')}).` }, 503)
      : new Response(`El Backoffice aún no está configurado. Faltan estos secretos: ${cfg.faltan.join(', ')}. Ver docs/backoffice-puesta-en-marcha.md.`, {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
  }

  const repo = repositorioBackoffice(fabrica(cfg.baseDatos));
  const ip = request.headers.get('CF-Connecting-IP');

  if (esApi) {
    const respuesta = await manejarIngreso(request, url, {
      repo,
      pimienta: cfg.pimienta,
      codigoAltaInicial: env.CODIGO_ALTA_INICIAL,
      ipHash: await huellaIp(ip, env.IP_SALT ?? cfg.pimienta),
      agente: request.headers.get('User-Agent'),
      limitado: async () => Boolean(env.LIMITE_INGRESO && ip && !(await env.LIMITE_INGRESO.limit({ key: `ingreso:${ip}` })).success),
    });
    if (respuesta) return respuesta;
  }

  const token = tokenDeCookie(request);
  const sesionHash = token ? await sha256Hex(token) : null;
  const usuario = sesionHash ? await repo.usuarioPorSesion(sesionHash, INACTIVIDAD_MINUTOS) : null;

  if (!usuario || !sesionHash) {
    if (esApi) {
      const r = respuestaJson({ ok: false, error: 'Tu sesión terminó. Vuelve a ingresar.', sesion: false }, 401);
      if (token) r.headers.append('Set-Cookie', cookieBorrada);
      return r;
    }
    return Response.redirect(`${url.origin}/ingresar`, 302);
  }

  if (esApi) return manejarApi(request, url, { usuario, sesionHash, pimienta: cfg.pimienta, caja: () => fabricaCaja(env) }, repo);
  const r = await env.ASSETS.fetch(request);
  const conCache = new Response(r.body, r);
  conCache.headers.set('Cache-Control', 'no-store');
  return conCache;
}

/** Crea el Worker. Las pruebas pasan su propio ejecutor (PostgreSQL local con pg); en Cloudflare se usa Neon. */
export function crearWorker(
  fabrica: (url: string) => Ejecutor = ejecutorNeon,
  fabricaCaja: (env: Entorno) => ClienteFirestore | null = cajaDesdeEntorno,
) {
  return {
    async fetch(request, env) {
      try {
        return conSeguridad(await manejar(request, env, fabrica, fabricaCaja));
      } catch (e) {
        if (e instanceof ErrorFirestore) {
          console.error('Firebase (caja):', e.message);
          return conSeguridad(respuestaJson({
            ok: false,
            error: e.estado === 404 ? e.message : 'No se pudo conectar con Firebase. No se guardó ni se borró nada; inténtalo de nuevo.',
          }, e.estado === 404 ? 404 : 502));
        }
        // Sin datos personales en el registro.
        console.error('Error en el Backoffice:', e instanceof Error ? e.message : 'desconocido');
        return conSeguridad(respuestaJson({ ok: false, error: 'Ocurrió un error. Inténtalo de nuevo en un momento.' }, 500));
      }
    },

    /** Limpieza diaria de sesiones vencidas e intentos de ingreso antiguos. */
    async scheduled(_evento, env) {
      for (const url of [env.DATABASE_URL, env.DATABASE_URL_DEV]) {
        if (url && /^postgres(ql)?:\/\//.test(url)) await repositorioBackoffice(fabrica(url)).limpiar();
      }
    },
  } satisfies ExportedHandler<Entorno>;
}

export default crearWorker();
