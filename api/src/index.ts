/**
 * Worker de MEYBI: sirve la web estática (web/dist) y la API en /api/*.
 *
 * Endpoints públicos (los únicos sin login):
 *   GET  /api/citas/config   → si el formulario está disponible y la clave pública de Turnstile
 *   POST /api/citas          → crea una solicitud de cita
 *
 * Entornos: si el host está en HOSTS_PRODUCCION se usa la base de producción (DATABASE_URL);
 * en cualquier otro host (vistas previas por rama, local) se usa DATABASE_URL_DEV y las
 * claves de prueba de Turnstile. Así una vista previa nunca escribe en producción.
 */
import type { Entorno } from './entorno';
import { crearSolicitud, huellaIp, nombreModalidad, nombreServicio } from './solicitudes';
import { repositorioNeon } from './repositorio-neon';
import { TURNSTILE_PRUEBA, verificarTurnstile } from './turnstile';
import { avisarAdministrador } from './notificar';
import { formularioActivo } from '../../web/src/content/citas';

const MAX_CUERPO = 8 * 1024;

const lista = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

function esProduccion(url: URL, env: Entorno) {
  return lista(env.HOSTS_PRODUCCION).includes(url.hostname);
}

function configuracion(url: URL, env: Entorno) {
  const prod = esProduccion(url, env);
  return {
    prod,
    baseDatos: prod ? env.DATABASE_URL : env.DATABASE_URL_DEV,
    turnstile: prod
      ? { siteKey: env.TURNSTILE_SITE_KEY, secret: env.TURNSTILE_SECRET }
      : TURNSTILE_PRUEBA,
  };
}

/** Solo se aceptan llamadas desde el propio sitio (o los orígenes extra configurados). */
function origenPermitido(request: Request, url: URL, env: Entorno): string | null | false {
  const origen = request.headers.get('Origin');
  if (!origen) return null; // Mismo origen en GET o herramientas sin navegador.
  if (origen === url.origin || lista(env.ORIGENES_EXTRA).includes(origen)) return origen;
  return false;
}

function json(datos: unknown, estado = 200, origen?: string | null): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (origen) {
    headers.set('Access-Control-Allow-Origin', origen);
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(datos), { status: estado, headers });
}

async function manejarApi(request: Request, env: Entorno, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const origen = origenPermitido(request, url, env);
  if (origen === false) return json({ ok: false, error: 'Origen no permitido.' }, 403);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...(origen ? { 'Access-Control-Allow-Origin': origen, Vary: 'Origin' } : {}),
        'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      },
    });
  }

  const cfg = configuracion(url, env);
  // Si una clave está mal cargada (por ejemplo, solo la contraseña en lugar de la cadena completa,
  // o la clave pública de Turnstile en lugar de la secreta), el formulario se apaga y la web
  // ofrece WhatsApp, en lugar de fallar en cada envío.
  const disponible =
    formularioActivo &&
    /^postgres(ql)?:\/\//.test(cfg.baseDatos ?? '') &&
    Boolean(cfg.turnstile.siteKey && cfg.turnstile.secret) &&
    cfg.turnstile.secret !== cfg.turnstile.siteKey;
  if (!disponible && formularioActivo && url.pathname === '/api/citas/config') {
    console.warn('Formulario de citas apagado: revisar DATABASE_URL / TURNSTILE_SECRET / TURNSTILE_SITE_KEY.');
  }

  if (url.pathname === '/api/citas/config' && request.method === 'GET') {
    return json({ disponible, turnstileSiteKey: disponible ? cfg.turnstile.siteKey : null }, 200, origen);
  }

  if (url.pathname === '/api/citas' && request.method === 'POST') {
    if (!disponible) return json({ ok: false, error: 'El formulario no está disponible en este momento.' }, 503, origen);
    if (!(request.headers.get('Content-Type') ?? '').includes('application/json')) {
      return json({ ok: false, error: 'Formato no admitido.' }, 415, origen);
    }

    const ip = request.headers.get('CF-Connecting-IP');
    if (env.LIMITE_SOLICITUDES && ip) {
      const { success } = await env.LIMITE_SOLICITUDES.limit({ key: `citas:${ip}` });
      if (!success) return json({ ok: false, error: 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.' }, 429, origen);
    }

    const texto = await request.text();
    if (texto.length > MAX_CUERPO) return json({ ok: false, error: 'Solicitud demasiado grande.' }, 413, origen);
    let cuerpo: unknown;
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      return json({ ok: false, error: 'Formato no válido.' }, 400, origen);
    }

    try {
      const repo = repositorioNeon(cfg.baseDatos!);
      const r = await crearSolicitud(cuerpo, {
        repo,
        verificarBot: (token) => verificarTurnstile(token, cfg.turnstile.secret!, ip, cfg.prod ? url.hostname : null),
        ipHash: await huellaIp(ip, env.IP_SALT),
        limiteDiarioIp: Number(env.LIMITE_DIARIO_IP) || 5,
      });
      if ('nueva' in r && r.nueva) {
        const f = r.nueva;
        ctx.waitUntil(
          avisarAdministrador(env, {
            codigo: f.codigo,
            servicio: nombreServicio(f.servicio),
            modalidad: nombreModalidad(f.modalidad),
            nombre: f.nombre,
            telefono: f.telefono,
            esProduccion: cfg.prod,
          }),
        );
      }
      return json(r.cuerpo, r.estado, origen);
    } catch (error) {
      // Sin datos personales en el registro.
      console.error('Error al crear solicitud:', error instanceof Error ? error.message : 'desconocido');
      return json({ ok: false, error: 'No pudimos registrar tu solicitud. Inténtalo en un momento o escríbenos por WhatsApp.' }, 500, origen);
    }
  }

  return json({ ok: false, error: 'No encontrado.' }, 404, origen);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return manejarApi(request, env, ctx);
    return env.ASSETS.fetch(request);
  },

  /** Tarea diaria: borra las huellas de IP de más de 30 días (minimización de datos). */
  async scheduled(_evento, env) {
    for (const url of [env.DATABASE_URL, env.DATABASE_URL_DEV]) {
      if (url) await repositorioNeon(url).limpiarHuellasIp(30);
    }
  },
} satisfies ExportedHandler<Entorno>;
