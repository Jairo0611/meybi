/** Ejecutor sobre pg (PostgreSQL local) para pruebas y para el servidor local. */
import pg from 'pg';
import type { Ejecutor } from '../src/repositorio';

export function ejecutorPg(url: string): Ejecutor & { cerrar(): Promise<void> } {
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  return {
    async consultar(c) { return (await pool.query(c.texto, c.valores)).rows; },
    async transaccion(cs) {
      const cliente = await pool.connect();
      try {
        await cliente.query('BEGIN');
        const salida = [];
        for (const c of cs) salida.push((await cliente.query(c.texto, c.valores)).rows);
        await cliente.query('COMMIT');
        return salida;
      } catch (e) {
        await cliente.query('ROLLBACK');
        throw e;
      } finally {
        cliente.release();
      }
    },
    cerrar: () => pool.end(),
  };
}
