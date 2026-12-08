import { neon } from '@neondatabase/serverless';
import type { Repositorio } from './solicitudes';

/** Función de consulta con plantilla (sql`SELECT …`), como la de Neon. */
export type Sql = (partes: TemplateStringsArray, ...valores: unknown[]) => Promise<Record<string, unknown>[]>;

/** Repositorio sobre Neon (consultas por HTTP, ideal para Workers). */
export function repositorioNeon(url: string) {
  return repositorioSql(neon(url) as unknown as Sql);
}

export function repositorioSql(sql: Sql): Repositorio & { limpiarHuellasIp(dias: number): Promise<number> } {
  return {
    async contarPorIp(ipHash, horas) {
      const filas = await sql`SELECT count(*)::int AS n FROM solicitud_cita
        WHERE ip_hash = ${ipHash} AND creada_en > now() - make_interval(hours => ${horas})`;
      return (filas[0]?.n as number) ?? 0;
    },
    async buscarPendientePorTelefono(telefono, horas) {
      const filas = await sql`SELECT codigo FROM solicitud_cita
        WHERE telefono = ${telefono} AND estado = 'nueva' AND creada_en > now() - make_interval(hours => ${horas})
        ORDER BY creada_en DESC LIMIT 1`;
      return (filas[0]?.codigo as string) ?? null;
    },
    async insertar(f) {
      const filas = await sql`INSERT INTO solicitud_cita
        (codigo, nombre, telefono, correo, contacto_preferido, para_quien, edad, servicio_id, modalidad,
         preferencia_dias, preferencia_franjas, origen, consentimiento_en, politica_version, ip_hash)
        VALUES (${f.codigo}, ${f.nombre}, ${f.telefono}, ${f.correo}, ${f.contactoPreferido}, ${f.paraQuien}, ${f.edad}, ${f.servicio}, ${f.modalidad},
         ${f.dias}, ${f.franjas}, ${f.origen}, ${f.consentimientoEn.toISOString()}, ${f.politicaVersion}, ${f.ipHash})
        ON CONFLICT (codigo) DO NOTHING
        RETURNING codigo`;
      return filas.length === 1;
    },
    async limpiarHuellasIp(dias) {
      const filas = await sql`UPDATE solicitud_cita SET ip_hash = NULL
        WHERE ip_hash IS NOT NULL AND creada_en < now() - make_interval(days => ${dias})
        RETURNING 1`;
      return filas.length;
    },
  };
}
