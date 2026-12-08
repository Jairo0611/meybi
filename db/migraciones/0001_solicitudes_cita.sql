-- 0001 · Solicitudes de cita del módulo self-service (etapa 2)
-- Solo datos para contactar y agendar. Sin motivo de consulta ni datos clínicos.

-- Catálogo de servicios. Los id son los mismos de web/src/content/meybi.ts.
CREATE TABLE servicio (
  id      text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  nombre  text NOT NULL,
  activo  boolean NOT NULL DEFAULT true
);

INSERT INTO servicio (id, nombre) VALUES
  ('terapia-individual',     'Terapia individual'),
  ('terapia-conductual',     'Terapia conductual'),
  ('terapia-emocional',      'Terapia emocional'),
  ('atencion-concentracion', 'Atención y concentración'),
  ('terapia-pareja',         'Terapia de pareja'),
  ('terapia-familiar',       'Terapia familiar'),
  ('por-definir',            'Aún no lo sé, quiere orientación');

-- Estados de una solicitud. Es una tabla (no un tipo fijo) para que el Backoffice
-- pueda ajustar nombres u orden sin cambiar código.
CREATE TABLE estado_solicitud (
  id      text PRIMARY KEY CHECK (id ~ '^[a-z_]{2,30}$'),
  nombre  text NOT NULL,
  orden   smallint NOT NULL,
  final   boolean NOT NULL DEFAULT false
);

INSERT INTO estado_solicitud (id, nombre, orden, final) VALUES
  ('nueva',         'Nueva',                 1, false),
  ('contactada',    'Contactada',            2, false),
  ('agendada',      'Cita agendada',         3, true),
  ('no_concretada', 'No se concretó',        4, true),
  ('descartada',    'Descartada (spam o duplicada)', 5, true);

CREATE TABLE solicitud_cita (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo              text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{6}$'),
  creada_en           timestamptz NOT NULL DEFAULT now(),
  actualizada_en      timestamptz NOT NULL DEFAULT now(),
  estado              text NOT NULL DEFAULT 'nueva' REFERENCES estado_solicitud (id),

  nombre              text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 100),
  telefono            text NOT NULL CHECK (telefono ~ '^\+[0-9]{8,15}$'),
  correo              text CHECK (correo IS NULL OR char_length(correo) <= 254),
  contacto_preferido  text NOT NULL CHECK (contacto_preferido IN ('whatsapp', 'llamada', 'correo')),

  -- Para quién es la cita (opciones configurables en web/src/content/citas.ts) y edad opcional.
  para_quien          text NOT NULL,
  edad                smallint CHECK (edad IS NULL OR edad BETWEEN 0 AND 120),

  servicio_id         text NOT NULL REFERENCES servicio (id),
  modalidad           text NOT NULL CHECK (modalidad IN ('presencial', 'virtual')),
  -- Las opciones de días y franjas son configurables (web/src/content/citas.ts); la API las valida.
  preferencia_dias    text[] NOT NULL DEFAULT '{}',
  preferencia_franjas text[] NOT NULL DEFAULT '{}',

  origen              text NOT NULL DEFAULT 'web',
  consentimiento_en   timestamptz NOT NULL,
  politica_version    text NOT NULL,

  -- Huella anónima de la IP (SHA-256 con sal) solo para frenar abusos. Se borra a los 30 días.
  ip_hash             text,

  CONSTRAINT correo_si_contacto_por_correo
    CHECK (contacto_preferido <> 'correo' OR correo IS NOT NULL)
);

CREATE INDEX solicitud_cita_estado_idx   ON solicitud_cita (estado, creada_en DESC);
CREATE INDEX solicitud_cita_telefono_idx ON solicitud_cita (telefono, creada_en DESC);
CREATE INDEX solicitud_cita_ip_idx       ON solicitud_cita (ip_hash, creada_en DESC) WHERE ip_hash IS NOT NULL;

-- Historial de cambios de estado (auditoría para el Backoffice).
-- `actor` lo fija el Backoffice con: SET LOCAL meybi.actor = 'usuario';
CREATE TABLE solicitud_cita_historial (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  solicitud_id     uuid NOT NULL REFERENCES solicitud_cita (id) ON DELETE CASCADE,
  estado_anterior  text,
  estado_nuevo     text NOT NULL,
  actor            text NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX solicitud_cita_historial_solicitud_idx ON solicitud_cita_historial (solicitud_id, creado_en);

CREATE FUNCTION registrar_estado_solicitud() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.actualizada_en := now();
    IF NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
      RETURN NEW;
    END IF;
  END IF;
  INSERT INTO solicitud_cita_historial (solicitud_id, estado_anterior, estado_nuevo, actor)
  VALUES (
    NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.estado END,
    NEW.estado,
    coalesce(nullif(current_setting('meybi.actor', true), ''), current_user)
  );
  RETURN NEW;
END;
$$;

-- AFTER para el alta (la fila ya existe cuando se escribe el historial), BEFORE para cambios.
CREATE TRIGGER solicitud_cita_alta
  AFTER INSERT ON solicitud_cita
  FOR EACH ROW EXECUTE FUNCTION registrar_estado_solicitud();

CREATE TRIGGER solicitud_cita_cambio
  BEFORE UPDATE ON solicitud_cita
  FOR EACH ROW EXECUTE FUNCTION registrar_estado_solicitud();
