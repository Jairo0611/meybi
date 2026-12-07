# 0003 · Solicitud de citas self-service (etapa 2)

Fecha: 7 dic 2026 · Estado: implementado, pendiente de cargar secretos.

## Decisiones

- **Base de datos: Neon (PostgreSQL gratis).** Jairo confirmó PostgreSQL y dejó el proveedor a nuestro
  criterio sin costo. Neon: plan gratis sin tarjeta, ramas `production` y `dev`, driver HTTP pensado para
  Workers, compatible con DataGrip. Supabase gratis pausa proyectos inactivos; por eso no se eligió.
  El código usa SQL estándar: cambiar de proveedor es cambiar la cadena de conexión.
- **Backend en el mismo Worker** que la web (gratis, sin servidor aparte). Solo `/api/*` ejecuta código.
- **Es una solicitud, no una reserva.** No hay calendario ni horarios en línea: MEYBI contacta y agenda.
  Estados: nueva → contactada → agendada | no_concretada | descartada (tabla `estado_solicitud`, editable).
- **Datos mínimos:** para quién (+ edad opcional), servicio, modalidad, días y franjas, nombre, celular,
  correo opcional, medio de contacto preferido y consentimiento. Sin motivo de consulta ni texto libre.
- **Franjas** (propuesta, Jairo no fijó horas): mañana 9–13, tarde 13–17, noche 17–20. Configurables.
- **Fines de semana:** mismo horario, S/ 5 adicionales; se muestra en la web por pedido de Jairo.
- **Aviso:** correo con Resend gratis a mey0509sa@gmail.com. WhatsApp automático no es gratis.
- **Migraciones** SQL numeradas en `db/migraciones`, aplicadas con `db/migrar.mjs` o el workflow manual
  de GitHub "Migrar base de datos".
