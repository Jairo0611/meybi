/** Firestore en memoria para pruebas y para el servidor local. */
import type { ClienteFirestore, Documento } from '../src/firestore';
import { ErrorFirestore } from '../src/firestore';

export function firestoreEnMemoria(inicial: Documento[] = []) {
  const docs = new Map<string, Documento>(inicial.map((d) => [d.id, d]));
  let n = 0;
  let falla = false;
  const revisar = () => { if (falla) throw new ErrorFirestore('Firestore respondió HTTP 503.', 503); };
  const desenvolver = (v: unknown): unknown =>
    v && typeof v === 'object' && 'entero' in v ? (v as { entero: number }).entero : v instanceof Date ? v.toISOString() : v;
  const cliente: ClienteFirestore = {
    async consultarIgual(_c, campo, valor) { revisar(); return [...docs.values()].filter((d) => d[campo] === valor).map((d) => ({ ...d })); },
    async leer(_c, id) { revisar(); return docs.has(id) ? { ...docs.get(id)! } : null; },
    async crear(_c, datos) {
      revisar();
      const id = `doc${++n}x${Math.random().toString(36).slice(2, 8)}`;
      docs.set(id, { ...Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, desenvolver(v)])), id });
      return id;
    },
    async borrar(_c, id) { revisar(); if (!docs.delete(id)) throw new ErrorFirestore('Ese movimiento ya no existe.', 404); },
    async listarTodo() { revisar(); return [...docs.values()].map((d) => ({ ...d })); },
  };
  return { cliente, docs, fallar: (v: boolean) => { falla = v; } };
}
