/**
 * Acceso a PostgreSQL del Backoffice. Todas las consultas van con parámetros ($1, $2…), nunca con
 * texto pegado. Las escrituras van en una sola transacción junto con su fila de auditoría.
 */
import { neon } from '@neondatabase/serverless';

export type Fila = Record<string, unknown>;
export interface Consulta { texto: string; valores: unknown[] }

/** Ejecuta consultas sueltas o varias en una transacción. Se implementa con Neon (Worker) o pg (pruebas). */
export interface Ejecutor {
  consultar(c: Consulta): Promise<Fila[]>;
  transaccion(cs: Consulta[]): Promise<Fila[][]>;
}

export const q = (texto: string, ...valores: unknown[]): Consulta => ({ texto, valores });

export function ejecutorNeon(url: string): Ejecutor {
  const sql = neon(url);
  return {
    consultar: (c) => sql.query(c.texto, c.valores) as Promise<Fila[]>,
    transaccion: (cs) => sql.transaction(cs.map((c) => sql.query(c.texto, c.valores))) as Promise<Fila[][]>,
  };
}

export type Rol = 'recepcion' | 'administracion';

export interface Usuario {
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface Actor { correo: string; rol: Rol }

export interface FiltroSolicitudes {
  estado?: string;
  busqueda?: string;
  desde?: string;
  hasta?: string;
  pagina: number;
  porPagina: number;
}

/** Cambia el "actor" que el disparador escribe en el historial de estados (solo dura la transacción). */
const fijarActor = (correo: string) => q(`SELECT set_config('meybi.actor', $1, true)`, correo);

const auditar = (actor: Actor, accion: string, entidad: string, entidadId: string | null, detalle: unknown) =>
  q(
    `INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id, detalle)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    actor.correo, actor.rol, accion, entidad, entidadId, JSON.stringify(detalle ?? {}),
  );

export function repositorioBackoffice(db: Ejecutor) {
  return {
    async usuarioPorCorreo(correo: string): Promise<Usuario | null> {
      const [f] = await db.consultar(q(
        `SELECT correo, nombre, rol, activo FROM usuario_backoffice WHERE correo = $1`, correo,
      ));
      return (f as unknown as Usuario) ?? null;
    },

    // ---------------- Ingreso y sesiones ----------------

    async usuarioParaIngreso(correo: string): Promise<(Usuario & { clave_hash: string | null }) | null> {
      const [f] = await db.consultar(q(
        `SELECT correo, nombre, rol, activo, clave_hash FROM usuario_backoffice WHERE correo = $1`, correo,
      ));
      return (f as unknown as Usuario & { clave_hash: string | null }) ?? null;
    },

    async fallosRecientes(correo: string, ipHash: string | null, minutos: number) {
      const [f] = await db.consultar(q(
        `SELECT count(*) FILTER (WHERE correo = $1)::int AS por_correo,
                count(*) FILTER (WHERE $2::text IS NOT NULL AND ip_hash = $2)::int AS por_ip
           FROM intento_ingreso_backoffice
          WHERE NOT exitoso AND creado_en > now() - make_interval(mins => $3)
            AND (correo = $1 OR ($2::text IS NOT NULL AND ip_hash = $2))`,
        correo, ipHash, minutos,
      ));
      return { porCorreo: (f?.por_correo as number) ?? 0, porIp: (f?.por_ip as number) ?? 0 };
    },

    async registrarIntento(correo: string, ipHash: string | null, exitoso: boolean) {
      await db.consultar(q(
        `INSERT INTO intento_ingreso_backoffice (correo, ip_hash, exitoso) VALUES ($1, $2, $3)`, correo, ipHash, exitoso,
      ));
    },

    async abrirSesion(tokenHash: string, usuario: Usuario, horas: number, agente: string | null) {
      await db.transaccion([
        q(`INSERT INTO sesion_backoffice (token_hash, correo, expira_en, agente)
           VALUES ($1, $2, now() + make_interval(hours => $3), $4)`, tokenHash, usuario.correo, horas, agente?.slice(0, 200) ?? null),
        q(`UPDATE usuario_backoffice SET ultimo_ingreso = now() WHERE correo = $1`, usuario.correo),
        auditar({ correo: usuario.correo, rol: usuario.rol }, 'ingreso', 'usuario_backoffice', usuario.correo, {}),
      ]);
    },

    /**
     * Usuario dueño de la sesión, si la sesión sigue vigente (no venció ni pasó el tiempo de inactividad)
     * y el usuario sigue activo. De paso renueva la última actividad.
     */
    async usuarioPorSesion(tokenHash: string, inactividadMinutos: number): Promise<Usuario | null> {
      const [f] = await db.consultar(q(
        `UPDATE sesion_backoffice s SET ultima_actividad = now()
           FROM usuario_backoffice u
          WHERE s.token_hash = $1 AND u.correo = s.correo AND u.activo
            AND s.expira_en > now() AND s.ultima_actividad > now() - make_interval(mins => $2)
        RETURNING u.correo, u.nombre, u.rol, u.activo`,
        tokenHash, inactividadMinutos,
      ));
      return (f as unknown as Usuario) ?? null;
    },

    async cerrarSesion(tokenHash: string, actor: Actor | null) {
      await db.transaccion([
        q(`DELETE FROM sesion_backoffice WHERE token_hash = $1`, tokenHash),
        ...(actor ? [auditar(actor, 'salida', 'usuario_backoffice', actor.correo, {})] : []),
      ]);
    },

    async cantidadUsuarios(): Promise<number> {
      const [f] = await db.consultar(q(`SELECT count(*)::int AS n FROM usuario_backoffice`));
      return (f?.n as number) ?? 0;
    },

    /** Crea la primera cuenta de administración. Solo funciona si todavía no hay ningún usuario. */
    async crearPrimerAdmin(correo: string, nombre: string, claveHash: string): Promise<boolean> {
      const [, filas] = await db.transaccion([
        q(`SELECT pg_advisory_xact_lock(7340001)`),
        q(`WITH nuevo AS (
             INSERT INTO usuario_backoffice (correo, nombre, rol, creado_por, clave_hash, clave_cambiada_en)
             SELECT $1, $2, 'administracion', 'alta_inicial', $3, now()
              WHERE NOT EXISTS (SELECT 1 FROM usuario_backoffice)
             RETURNING correo
           )
           INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id)
           SELECT correo, 'administracion', 'alta_inicial', 'usuario_backoffice', correo FROM nuevo
           RETURNING entidad_id`, correo, nombre, claveHash),
      ]);
      return filas.length === 1;
    },

    /** Enlace de un solo uso para crear o restablecer la contraseña. Invalida los enlaces anteriores. */
    async crearEnlaceClave(tokenHash: string, correo: string, horas: number, actor: Actor): Promise<boolean> {
      const [, filas] = await db.transaccion([
        q(`UPDATE enlace_clave_backoffice SET usado_en = now() WHERE correo = $1 AND usado_en IS NULL`, correo),
        q(`WITH nuevo AS (
             INSERT INTO enlace_clave_backoffice (token_hash, correo, expira_en, creado_por)
             SELECT $1, correo, now() + make_interval(hours => $3), $4 FROM usuario_backoffice WHERE correo = $2 AND activo
             RETURNING correo
           )
           INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id)
           SELECT $4, $5, 'generar_enlace_clave', 'usuario_backoffice', correo FROM nuevo
           RETURNING entidad_id`, tokenHash, correo, horas, actor.correo, actor.rol),
      ]);
      return filas.length === 1;
    },

    async enlaceVigente(tokenHash: string): Promise<{ correo: string; nombre: string } | null> {
      const [f] = await db.consultar(q(
        `SELECT u.correo, u.nombre FROM enlace_clave_backoffice e JOIN usuario_backoffice u ON u.correo = e.correo
          WHERE e.token_hash = $1 AND e.usado_en IS NULL AND e.expira_en > now() AND u.activo`, tokenHash,
      ));
      return (f as { correo: string; nombre: string }) ?? null;
    },

    /** Usa el enlace (una sola vez), guarda la contraseña y cierra todas las sesiones de esa persona. */
    async usarEnlaceClave(tokenHash: string, claveHash: string): Promise<string | null> {
      const [filas] = await db.transaccion([
        q(`WITH e AS (
             UPDATE enlace_clave_backoffice SET usado_en = now()
              WHERE token_hash = $1 AND usado_en IS NULL AND expira_en > now() RETURNING correo
           ), u AS (
             UPDATE usuario_backoffice SET clave_hash = $2, clave_cambiada_en = now()
               FROM e WHERE usuario_backoffice.correo = e.correo AND usuario_backoffice.activo
             RETURNING usuario_backoffice.correo, usuario_backoffice.rol
           ), d AS (
             DELETE FROM sesion_backoffice WHERE correo IN (SELECT correo FROM u)
           )
           INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id)
           SELECT correo, rol, 'definir_clave', 'usuario_backoffice', correo FROM u
           RETURNING entidad_id`, tokenHash, claveHash),
      ]);
      return (filas[0]?.entidad_id as string) ?? null;
    },

    /** Cambio de contraseña por la propia persona: cierra sus otras sesiones. */
    async cambiarMiClave(actor: Actor, claveHash: string, sesionActual: string) {
      await db.transaccion([
        q(`UPDATE usuario_backoffice SET clave_hash = $2, clave_cambiada_en = now() WHERE correo = $1`, actor.correo, claveHash),
        q(`DELETE FROM sesion_backoffice WHERE correo = $1 AND token_hash <> $2`, actor.correo, sesionActual),
        auditar(actor, 'cambiar_clave', 'usuario_backoffice', actor.correo, {}),
      ]);
    },

    /** Limpieza diaria: sesiones vencidas, enlaces viejos e intentos de más de 30 días. */
    async limpiar() {
      await db.transaccion([
        q(`DELETE FROM sesion_backoffice WHERE expira_en < now() OR ultima_actividad < now() - interval '1 day'`),
        q(`DELETE FROM enlace_clave_backoffice WHERE expira_en < now() - interval '30 days'`),
        q(`DELETE FROM intento_ingreso_backoffice WHERE creado_en < now() - interval '30 days'`),
      ]);
    },

    // ---------------- Solicitudes ----------------

    async listarSolicitudes(f: FiltroSolicitudes) {
      const condiciones: string[] = [];
      const valores: unknown[] = [];
      const p = (v: unknown) => { valores.push(v); return `$${valores.length}`; };
      if (f.estado) condiciones.push(`s.estado = ${p(f.estado)}`);
      if (f.busqueda) {
        const t = f.busqueda.trim();
        const digitos = t.replace(/\D/g, '');
        const partes = [`s.codigo = ${p(t.toUpperCase())}`, `s.nombre ILIKE ${p(`%${t.replace(/[\\%_]/g, '\\$&')}%`)}`];
        if (digitos.length >= 4) partes.push(`s.telefono LIKE ${p(`%${digitos}%`)}`);
        condiciones.push(`(${partes.join(' OR ')})`);
      }
      if (f.desde) condiciones.push(`s.creada_en >= (${p(f.desde)}::date AT TIME ZONE 'America/Lima')`);
      if (f.hasta) condiciones.push(`s.creada_en < ((${p(f.hasta)}::date + 1) AT TIME ZONE 'America/Lima')`);
      const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
      const limite = p(f.porPagina);
      const desplazamiento = p((f.pagina - 1) * f.porPagina);
      const filas = await db.consultar(q(
        `SELECT s.codigo, s.creada_en, s.actualizada_en, s.estado, s.nombre, s.telefono, s.contacto_preferido,
                s.servicio_id, s.modalidad, s.preferencia_dias, s.preferencia_franjas, s.para_quien,
                count(*) OVER ()::int AS total
           FROM solicitud_cita s ${donde}
          ORDER BY s.creada_en DESC
          LIMIT ${limite} OFFSET ${desplazamiento}`,
        ...valores,
      ));
      const total = (filas[0]?.total as number) ?? 0;
      return { total, filas: filas.map(({ total: _t, ...resto }) => resto) };
    },

    async conteoPorEstado(): Promise<Record<string, number>> {
      const filas = await db.consultar(q(`SELECT estado, count(*)::int AS n FROM solicitud_cita GROUP BY estado`));
      return Object.fromEntries(filas.map((f) => [f.estado as string, f.n as number]));
    },

    async estados() {
      return db.consultar(q(`SELECT id, nombre, orden, final FROM estado_solicitud ORDER BY orden`));
    },

    /** Detalle con historial. Queda en auditoría que el usuario vio los datos de contacto. */
    async verSolicitud(codigo: string, actor: Actor) {
      const [solicitudes, historial] = await db.transaccion([
        q(`SELECT codigo, creada_en, actualizada_en, estado, nombre, telefono, correo, contacto_preferido,
                  para_quien, edad, servicio_id, modalidad, preferencia_dias, preferencia_franjas, origen,
                  consentimiento_en, politica_version
             FROM solicitud_cita WHERE codigo = $1`, codigo),
        q(`SELECT h.estado_anterior, h.estado_nuevo, h.actor, h.creado_en
             FROM solicitud_cita_historial h JOIN solicitud_cita s ON s.id = h.solicitud_id
            WHERE s.codigo = $1 ORDER BY h.id`, codigo),
        q(`INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id)
           SELECT $2, $3, 'ver_solicitud', 'solicitud_cita', codigo FROM solicitud_cita WHERE codigo = $1`,
          codigo, actor.correo, actor.rol),
      ]);
      if (!solicitudes[0]) return null;
      return { ...solicitudes[0], historial };
    },

    /**
     * Cambia el estado solo si sigue siendo `anterior` (si otra persona lo cambió antes, no pisa su cambio).
     * Devuelve false si no hubo cambio.
     */
    async cambiarEstado(codigo: string, anterior: string, nuevo: string, actor: Actor): Promise<boolean> {
      const [, filas] = await db.transaccion([
        fijarActor(actor.correo),
        q(`WITH cambio AS (
             UPDATE solicitud_cita SET estado = $2 WHERE codigo = $1 AND estado = $3 RETURNING codigo
           )
           INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id, detalle)
           SELECT $4, $5, 'cambiar_estado', 'solicitud_cita', codigo, jsonb_build_object('de', $3::text, 'a', $2::text)
             FROM cambio RETURNING entidad_id`,
          codigo, nuevo, anterior, actor.correo, actor.rol),
      ]);
      return filas.length === 1;
    },

    async estadoActual(codigo: string): Promise<string | null> {
      const [f] = await db.consultar(q(`SELECT estado FROM solicitud_cita WHERE codigo = $1`, codigo));
      return (f?.estado as string) ?? null;
    },

    async listarUsuarios() {
      return db.consultar(q(
        `SELECT correo, nombre, rol, activo, creado_en, creado_por, ultimo_ingreso,
                clave_hash IS NOT NULL AS tiene_clave
           FROM usuario_backoffice ORDER BY activo DESC, nombre`,
      ));
    },

    async crearUsuario(u: Omit<Usuario, 'activo'>, actor: Actor): Promise<boolean> {
      const filas = await db.consultar(q(
        `WITH nuevo AS (
           INSERT INTO usuario_backoffice (correo, nombre, rol, creado_por) VALUES ($1, $2, $3, $4)
           ON CONFLICT (correo) DO NOTHING RETURNING correo, nombre, rol
         )
         INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id, detalle)
         SELECT $4, $5, 'crear_usuario', 'usuario_backoffice', correo, jsonb_build_object('rol', rol, 'nombre', nombre)
           FROM nuevo RETURNING entidad_id`,
        u.correo, u.nombre, u.rol, actor.correo, actor.rol,
      ));
      return filas.length === 1;
    },

    async actualizarUsuario(correo: string, cambios: { rol?: Rol; activo?: boolean; nombre?: string }, actor: Actor): Promise<boolean> {
      const [, filas] = await db.transaccion([
        fijarActor(actor.correo),
        q(`WITH antes AS (SELECT correo, rol, activo, nombre FROM usuario_backoffice WHERE correo = $1 FOR UPDATE),
                cambio AS (
                  UPDATE usuario_backoffice u
                     SET rol = coalesce($2, u.rol), activo = coalesce($3, u.activo), nombre = coalesce($4, u.nombre)
                    FROM antes WHERE u.correo = antes.correo
                  RETURNING u.correo, u.rol, u.activo, u.nombre, antes.rol AS rol_antes, antes.activo AS activo_antes, antes.nombre AS nombre_antes
                )
           INSERT INTO auditoria_backoffice (actor, rol, accion, entidad, entidad_id, detalle)
           SELECT $5, $6, 'actualizar_usuario', 'usuario_backoffice', correo,
                  jsonb_build_object('antes', jsonb_build_object('rol', rol_antes, 'activo', activo_antes, 'nombre', nombre_antes),
                                     'despues', jsonb_build_object('rol', rol, 'activo', activo, 'nombre', nombre))
             FROM cambio RETURNING entidad_id`,
          correo, cambios.rol ?? null, cambios.activo ?? null, cambios.nombre ?? null, actor.correo, actor.rol),
        // Al desactivar a alguien o cambiarle el rol, sus sesiones abiertas se cierran.
        q(`DELETE FROM sesion_backoffice WHERE correo = $1 AND ($2::text IS NOT NULL OR $3::boolean IS NOT NULL)`,
          correo, cambios.rol ?? null, cambios.activo ?? null),
      ]);
      return filas.length === 1;
    },

    /** Fila de auditoría suelta (por ejemplo, acciones sobre la caja de Firebase). */
    async auditar(actor: Actor, accion: string, entidad: string, entidadId: string | null, detalle: unknown) {
      await db.consultar(auditar(actor, accion, entidad, entidadId, detalle));
    },

    async contarAdminsActivos(): Promise<number> {
      const [f] = await db.consultar(q(`SELECT count(*)::int AS n FROM usuario_backoffice WHERE rol = 'administracion' AND activo`));
      return (f?.n as number) ?? 0;
    },

    async auditoria(pagina: number, porPagina: number, entidadId?: string) {
      const filtro = entidadId ? `WHERE entidad_id = $3` : '';
      const valores: unknown[] = [porPagina, (pagina - 1) * porPagina];
      if (entidadId) valores.push(entidadId);
      const filas = await db.consultar(q(
        `SELECT id, creado_en, actor, rol, accion, entidad, entidad_id, detalle, count(*) OVER ()::int AS total
           FROM auditoria_backoffice ${filtro} ORDER BY id DESC LIMIT $1 OFFSET $2`,
        ...valores,
      ));
      const total = (filas[0]?.total as number) ?? 0;
      return { total, filas: filas.map(({ total: _t, ...resto }) => resto) };
    },
  };
}

export type RepositorioBackoffice = ReturnType<typeof repositorioBackoffice>;
