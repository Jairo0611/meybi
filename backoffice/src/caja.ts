/**
 * Módulo Caja del Backoffice.
 *
 * Lee y escribe la MISMA colección de Firebase que usa la caja original (index.html), con los mismos
 * campos, para no mover ni perder datos:
 *   { sede, tipo, fecha, mesRef, descripcion, categoria, metodo, monto, fechaCreacion }
 * Agrega campos nuevos que la caja original simplemente ignora:
 *   montoCentimos (entero, fuente de verdad del monto), creadoPor, creadoEn.
 *
 * Mejoras frente a la caja original:
 * - Montos en céntimos enteros: las sumas no arrastran errores de coma flotante.
 * - Si Firebase falla, se informa el error: nunca se "guarda" en la memoria del navegador.
 * - Borrar exige un motivo y guarda una copia completa del movimiento en la auditoría (PostgreSQL).
 * - Todo pasa por el Worker con login: el navegador no tiene acceso directo a Firebase.
 */
import { z } from 'zod';
import type { ClienteFirestore, Documento } from './firestore';
import { entero } from './firestore';

/** Nombre exacto de la colección (con "í" precompuesta, U+00ED, igual que la caja original). */
export const COLECCION_CAJA = 'caja-psicología';

export const SEDES = ['COES', 'MEYBI'] as const;
export const TIPOS = ['ingreso', 'egreso'] as const;
export const METODOS = [
  { id: 'yape', nombre: 'Yape' },
  { id: 'efectivo', nombre: 'Efectivo' },
  { id: 'transferencia', nombre: 'Transferencia' },
  { id: 'plin', nombre: 'Plin' },
] as const;
export const CATEGORIAS = ['Actividad de empresa', 'Sueldo CIO', 'Sueldo licenciados', 'Gasto de alquiler', 'Ahorro'] as const;

/** Monto máximo de un movimiento: S/ 1 000 000,00. */
const MAX_CENTIMOS = 100_000_000;

/** "1234.5" / "1234,50" / "1234" → céntimos. null si no es válido. Sin pasar por coma flotante.
 *  No se aceptan separadores de miles para evitar ambigüedad ("1.500" ¿mil quinientos o uno cincuenta?). */
export function montoACentimos(texto: string): number | null {
  const limpio = texto.trim().replace(/^S\/\.?\s*/i, '');
  const m = limpio.match(/^(\d{1,9})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const total = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_CENTIMOS) return null;
  return total;
}

/** Céntimos de un documento: usa montoCentimos si existe; si no, redondea el monto antiguo. */
export function centimosDe(doc: Record<string, unknown>): number {
  const c = doc.montoCentimos;
  if (typeof c === 'number' && Number.isSafeInteger(c)) return c;
  const n = typeof doc.monto === 'number' ? doc.monto : parseFloat(String(doc.monto ?? ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export interface Movimiento {
  id: string;
  sede: string;
  tipo: 'ingreso' | 'egreso';
  fecha: string;
  descripcion: string;
  categoria: string;
  metodo: string;
  centimos: number;
  fechaCreacion: string | null;
  creadoPor: string | null;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function normalizar(d: Documento): Movimiento {
  return {
    id: d.id,
    sede: texto(d.sede),
    tipo: d.tipo === 'ingreso' ? 'ingreso' : 'egreso',
    fecha: texto(d.fecha),
    descripcion: texto(d.descripcion),
    categoria: texto(d.categoria),
    metodo: texto(d.metodo),
    centimos: centimosDe(d),
    fechaCreacion: d.fechaCreacion ? texto(d.fechaCreacion) : null,
    creadoPor: d.creadoPor ? texto(d.creadoPor) : null,
  };
}

function fechaValida(s: string) {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const esquemaMovimiento = z.object({
  sede: z.enum(SEDES, 'Elige la sede.'),
  tipo: z.enum(TIPOS, 'Elige ingreso o egreso.'),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Revisa la fecha.').refine(fechaValida, 'Revisa la fecha.')
    .refine((f) => f >= '2020-01-01' && f <= '2100-12-31', 'Revisa la fecha.'),
  descripcion: z.string().trim().min(2, 'Escribe una descripción.').max(120, 'Usa como máximo 120 caracteres.'),
  categoria: z.enum(CATEGORIAS, 'Elige una categoría.'),
  metodo: z.enum(METODOS.map((m) => m.id) as [string, ...string[]], 'Elige el método.'),
  monto: z.string().max(20).transform((v, ctx) => {
    const c = montoACentimos(v);
    if (c === null) {
      ctx.addIssue({ code: 'custom', message: 'Escribe el monto sin separador de miles, por ejemplo 1500 o 150.50.' });
      return z.NEVER;
    }
    return c;
  }),
}).strict();

export const esquemaBorrado = z.object({
  motivo: z.string().trim().min(3, 'Escribe por qué se borra (mínimo 3 letras).').max(200),
}).strict();

/** "08/12 14:05" en hora de Lima, el mismo formato que usaba la caja original. */
export function fechaCreacionLima(ahora: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(ahora).map((x) => [x.type, x.value]));
  const dos = (s: string) => s.padStart(2, '0');
  return `${dos(p.day)}/${dos(p.month)} ${dos(p.hour)}:${dos(p.minute)}`;
}

/** Documento a guardar en Firestore, compatible con la caja original. */
export function documentoNuevo(m: z.output<typeof esquemaMovimiento>, correo: string, ahora: Date) {
  return {
    sede: m.sede,
    tipo: m.tipo,
    fecha: m.fecha,
    mesRef: m.fecha.slice(0, 7),
    descripcion: m.descripcion,
    categoria: m.categoria,
    metodo: m.metodo,
    // La caja original lee "monto" como número en soles; se guarda redondeado a 2 decimales.
    monto: Math.round(m.monto) / 100,
    montoCentimos: entero(m.monto),
    fechaCreacion: fechaCreacionLima(ahora),
    creadoPor: correo,
    creadoEn: ahora,
  };
}

export async function movimientosDelMes(fs: ClienteFirestore, mes: string): Promise<Movimiento[]> {
  const docs = await fs.consultarIgual(COLECCION_CAJA, 'mesRef', mes);
  return docs.map(normalizar).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.fechaCreacion ?? '').localeCompare(a.fechaCreacion ?? ''));
}
