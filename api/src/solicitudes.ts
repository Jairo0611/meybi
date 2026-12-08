import { esquemaSolicitud, erroresPorCampo, type SolicitudValida } from './esquema';
import { opcionesServicio, opcionesModalidad, versionPolitica } from '../../web/src/content/citas';

/** Acceso a la base de datos. Se separa para poder probar la lógica sin una base real. */
export interface Repositorio {
  contarPorIp(ipHash: string, horas: number): Promise<number>;
  /** Solicitud "nueva" del mismo teléfono en las últimas horas (evita duplicados por doble envío). */
  buscarPendientePorTelefono(telefono: string, horas: number): Promise<string | null>;
  /** Devuelve false si el código ya existía (se reintenta con otro). */
  insertar(fila: FilaSolicitud): Promise<boolean>;
}

export interface FilaSolicitud {
  codigo: string;
  nombre: string;
  telefono: string;
  correo: string | null;
  contactoPreferido: string;
  paraQuien: string;
  edad: number | null;
  servicio: string;
  modalidad: string;
  dias: string[];
  franjas: string[];
  origen: string;
  consentimientoEn: Date;
  politicaVersion: string;
  ipHash: string | null;
}

export interface Contexto {
  repo: Repositorio;
  verificarBot: (token: string) => Promise<boolean>;
  ipHash: string | null;
  limiteDiarioIp: number;
  ahora?: () => Date;
}

export type Respuesta =
  | { estado: 201 | 200; cuerpo: { ok: true; codigo: string } ; nueva?: FilaSolicitud }
  | { estado: 400 | 403 | 422 | 429 | 503; cuerpo: { ok: false; error: string; campos?: Record<string, string> } };

// Sin letras ni números que se confunden al dictarlos (0/O, 1/I/L).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generarCodigo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}

export async function huellaIp(ip: string | null, sal: string | undefined): Promise<string | null> {
  if (!ip || !sal) return null;
  const datos = new TextEncoder().encode(`${sal}:${ip}`);
  const hash = await crypto.subtle.digest('SHA-256', datos);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const nombreServicio = (id: string) => opcionesServicio.find((s) => s.id === id)?.nombre ?? id;
export const nombreModalidad = (id: string) => opcionesModalidad.find((m) => m.id === id)?.nombre ?? id;

export async function crearSolicitud(cuerpo: unknown, ctx: Contexto): Promise<Respuesta> {
  const ahora = ctx.ahora?.() ?? new Date();
  const lectura = esquemaSolicitud.safeParse(cuerpo);
  if (!lectura.success) {
    return { estado: 422, cuerpo: { ok: false, error: 'Revisa los campos marcados.', campos: erroresPorCampo(lectura.error) } };
  }
  const datos: SolicitudValida = lectura.data;

  // Trampa para bots: se responde como si todo saliera bien, pero no se guarda nada.
  if (datos.sitioWeb) return { estado: 201, cuerpo: { ok: true, codigo: generarCodigo() } };

  if (!(await ctx.verificarBot(datos.turnstileToken))) {
    return { estado: 403, cuerpo: { ok: false, error: 'No pudimos verificar que no eres un robot. Recarga la página e inténtalo de nuevo.' } };
  }

  if (ctx.ipHash && (await ctx.repo.contarPorIp(ctx.ipHash, 24)) >= ctx.limiteDiarioIp) {
    return { estado: 429, cuerpo: { ok: false, error: 'Recibimos varias solicitudes desde tu conexión. Escríbenos por WhatsApp y te atendemos.' } };
  }

  const existente = await ctx.repo.buscarPendientePorTelefono(datos.telefono, 24);
  if (existente) return { estado: 200, cuerpo: { ok: true, codigo: existente } };

  const base: Omit<FilaSolicitud, 'codigo'> = {
    nombre: datos.nombre.replace(/\s+/g, ' '),
    telefono: datos.telefono,
    correo: datos.correo,
    contactoPreferido: datos.contactoPreferido,
    paraQuien: datos.paraQuien,
    edad: datos.edad,
    servicio: datos.servicio,
    modalidad: datos.modalidad,
    dias: [...new Set(datos.dias)],
    franjas: [...new Set(datos.franjas)],
    origen: datos.origen,
    consentimientoEn: ahora,
    politicaVersion: versionPolitica,
    ipHash: ctx.ipHash,
  };

  for (let intento = 0; intento < 5; intento++) {
    const fila = { ...base, codigo: generarCodigo() };
    if (await ctx.repo.insertar(fila)) return { estado: 201, cuerpo: { ok: true, codigo: fila.codigo }, nueva: fila };
  }
  return { estado: 503, cuerpo: { ok: false, error: 'No pudimos registrar tu solicitud. Inténtalo en un momento.' } };
}
