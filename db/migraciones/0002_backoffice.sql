-- 0002 · Backoffice (etapa 3): usuarios con rol y registro de auditoría.
-- Ingreso propio (decisión de Jairo, 8 dic 2026): correo + contraseña. La contraseña se guarda solo como
-- hash PBKDF2-SHA256 con sal propia y "pimienta" (secreto del Worker). Las sesiones se guardan como hash
-- del token: si alguien leyera la base, no podría usar ni las contraseñas ni las sesiones.
-- Sin datos clínicos: el Backoffice solo gestiona el estado de las solicitudes de contacto.

CREATE TABLE rol_backoffice (
  id      text PRIMARY KEY CHECK (id ~ '^[a-z_]{2,30}$'),
  nombre  text NOT NULL
);

INSERT INTO rol_backoffice (id, nombre) VALUES
  ('recepcion',      'Recepción'),
  ('administracion', 'Administración');

CREATE TABLE usuario_backoffice (
  correo         text PRIMARY KEY CHECK (correo = lower(correo) AND correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nombre         text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  rol            text NOT NULL REFERENCES rol_backoffice (id),
  activo         boolean NOT NULL DEFAULT true,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  creado_por     text NOT NULL,
  ultimo_ingreso timestamptz,
  -- "pbkdf2-sha256$<iteraciones>$<sal base64>$<hash base64>". NULL hasta que la persona active su cuenta.
  clave_hash     text,
  clave_cambiada_en timestamptz
);

-- Sesiones abiertas. Se guarda el SHA-256 del token de la cookie, nunca el token.
CREATE TABLE sesion_backoffice (
  token_hash        text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  correo            text NOT NULL REFERENCES usuario_backoffice (correo) ON DELETE CASCADE,
  creada_en         timestamptz NOT NULL DEFAULT now(),
  ultima_actividad  timestamptz NOT NULL DEFAULT now(),
  expira_en         timestamptz NOT NULL,
  agente            text CHECK (char_length(agente) <= 200)
);

CREATE INDEX sesion_backoffice_correo_idx ON sesion_backoffice (correo);

-- Enlaces de un solo uso para crear o restablecer la contraseña (los genera administración).
CREATE TABLE enlace_clave_backoffice (
  token_hash  text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  correo      text NOT NULL REFERENCES usuario_backoffice (correo) ON DELETE CASCADE,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  expira_en   timestamptz NOT NULL,
  usado_en    timestamptz,
  creado_por  text NOT NULL
);

CREATE INDEX enlace_clave_backoffice_correo_idx ON enlace_clave_backoffice (correo);

-- Intentos de ingreso, para bloquear temporalmente tras varios fallos. Se borran a los 30 días.
CREATE TABLE intento_ingreso_backoffice (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado_en  timestamptz NOT NULL DEFAULT now(),
  correo     text NOT NULL,
  ip_hash    text,
  exitoso    boolean NOT NULL
);

CREATE INDEX intento_ingreso_correo_idx ON intento_ingreso_backoffice (correo, creado_en DESC);
CREATE INDEX intento_ingreso_ip_idx ON intento_ingreso_backoffice (ip_hash, creado_en DESC) WHERE ip_hash IS NOT NULL;

-- Registro de auditoría: solo se agregan filas, nunca se editan ni borran.
CREATE TABLE auditoria_backoffice (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,
  rol         text,
  accion      text NOT NULL CHECK (accion ~ '^[a-z_]{2,40}$'),
  entidad     text NOT NULL,
  entidad_id  text,
  detalle     jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX auditoria_backoffice_fecha_idx ON auditoria_backoffice (creado_en DESC);
CREATE INDEX auditoria_backoffice_entidad_idx ON auditoria_backoffice (entidad, entidad_id, creado_en DESC);

CREATE FUNCTION auditoria_solo_agregar() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro de auditoría no se puede modificar ni borrar.';
END;
$$;

CREATE TRIGGER auditoria_backoffice_inmutable
  BEFORE UPDATE OR DELETE ON auditoria_backoffice
  FOR EACH ROW EXECUTE FUNCTION auditoria_solo_agregar();

-- Búsqueda por código, nombre o teléfono en la lista del Backoffice.
CREATE INDEX solicitud_cita_creada_idx ON solicitud_cita (creada_en DESC);
