import { z } from 'zod';
import {
  opcionesServicio, opcionesModalidad, opcionesDias, opcionesFranja, opcionesContacto, opcionesOrigen, opcionesParaQuien, edad,
} from '../../web/src/content/citas';

const ids = <T extends readonly { id: string }[]>(lista: T) => lista.map((o) => o.id) as [T[number]['id'], ...T[number]['id'][]];

/**
 * Normaliza un teléfono a formato internacional (+51…).
 * Acepta celulares peruanos de 9 dígitos (empiezan con 9), con o sin 51 delante,
 * y números internacionales escritos con + (8 a 15 dígitos).
 */
export function normalizarTelefono(valor: string): string | null {
  const limpio = valor.replace(/[\s().-]/g, '');
  if (/^9\d{8}$/.test(limpio)) return `+51${limpio}`;
  if (/^(51|0051)9\d{8}$/.test(limpio)) return `+51${limpio.slice(-9)}`;
  if (/^\+\d{8,15}$/.test(limpio)) return limpio;
  return null;
}

const texto = (max: number) => z.string().trim().max(max);

export const esquemaSolicitud = z
  .object({
    nombre: texto(100)
      .min(2, 'Escribe tu nombre.')
      .regex(/^[\p{L}][\p{L}\p{M} .'’-]*$/u, 'Usa solo letras en el nombre.'),
    telefono: texto(25).transform((v, ctx) => {
      const n = normalizarTelefono(v);
      if (!n) {
        ctx.addIssue({ code: 'custom', message: 'Escribe un celular válido, por ejemplo 912 345 678.' });
        return z.NEVER;
      }
      return n;
    }),
    correo: z
      .union([z.literal(''), z.email('Revisa el correo.').max(254)])
      .optional()
      .transform((v) => (v ? v.toLowerCase() : null)),
    contactoPreferido: z.enum(ids(opcionesContacto)),
    paraQuien: z.enum(ids(opcionesParaQuien)),
    edad: z
      .union([z.literal(''), z.null(), z.coerce.number().int().min(edad.minima, `Atendemos desde los ${edad.minima} años.`).max(edad.maxima, 'Revisa la edad.')])
      .optional()
      .transform((v) => (typeof v === 'number' ? v : null)),
    servicio: z.enum(ids(opcionesServicio)),
    modalidad: z.enum(ids(opcionesModalidad)),
    dias: z.array(z.enum(ids(opcionesDias))).max(opcionesDias.length).default([]),
    franjas: z.array(z.enum(ids(opcionesFranja))).max(opcionesFranja.length).default([]),
    origen: z.enum(opcionesOrigen).catch('web'),
    consentimiento: z.literal(true, 'Necesitamos tu autorización para contactarte.'),
    turnstileToken: z.string().min(1, 'Completa la verificación.').max(2048),
    /** Campo trampa para bots: invisible para personas, debe llegar vacío. */
    sitioWeb: z.string().max(200).optional(),
  })
  .strict()
  .refine((d) => d.contactoPreferido !== 'correo' || d.correo, {
    path: ['correo'],
    message: 'Escribe tu correo si prefieres que te contactemos por ahí.',
  });

export type SolicitudValida = z.output<typeof esquemaSolicitud>;

const mensajesPorDefecto: Record<string, string> = {
  nombre: 'Escribe tu nombre.',
  telefono: 'Escribe un celular válido, por ejemplo 912 345 678.',
  correo: 'Revisa el correo.',
  contactoPreferido: 'Elige cómo prefieres que te contactemos.',
  paraQuien: 'Elige para quién es la cita.',
  edad: 'Revisa la edad.',
  servicio: 'Elige un servicio.',
  modalidad: 'Elige presencial o virtual.',
  dias: 'Revisa los días elegidos.',
  franjas: 'Revisa los horarios elegidos.',
  consentimiento: 'Necesitamos tu autorización para contactarte.',
  turnstileToken: 'Completa la verificación.',
};

/** Códigos de zod cuyo mensaje por defecto (en inglés) no se muestra a la persona. */
const codigosGenericos = new Set(['invalid_type', 'invalid_value', 'invalid_union', 'unrecognized_keys', 'too_big', 'invalid_format']);

/** Errores por campo, en español y listos para mostrar en el formulario. */
export function erroresPorCampo(error: z.ZodError): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const issue of error.issues) {
    const campo = issue.code === 'unrecognized_keys' ? 'formulario' : String(issue.path[0] ?? 'formulario');
    if (salida[campo]) continue;
    const generico = codigosGenericos.has(issue.code) && !Object.values(mensajesPorDefecto).includes(issue.message);
    salida[campo] = generico ? (mensajesPorDefecto[campo] ?? 'Revisa los datos del formulario.') : issue.message;
  }
  return salida;
}
