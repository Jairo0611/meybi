# db/ · PostgreSQL (Neon)

Base de datos del sistema nuevo: solicitudes de cita y, más adelante, pagos y Backoffice.
La caja (Firestore) **no** se toca.

- `migraciones/`: cambios de esquema numerados (`0001_…sql`, `0002_…sql`). Una migración ya aplicada
  **nunca se edita**: se crea otra nueva.
- `migrar.mjs`: aplica las pendientes en orden y las registra en la tabla `schema_migraciones`.

```bash
npm run db:migrar -- dev            # base de desarrollo (lee .dev.vars)
npm run db:migrar -- dev --estado   # ver qué está aplicado
npm run db:migrar -- prod           # producción (pide la cadena, no la guarda)
```

Guía completa para crear la base y conectarla: [docs/citas-puesta-en-marcha.md](../docs/citas-puesta-en-marcha.md).

## Tablas

| Tabla | Para qué |
|---|---|
| `solicitud_cita` | Cada solicitud enviada desde la web. Campo `codigo` = código que ve la persona. |
| `solicitud_cita_historial` | Cada cambio de estado, con quién y cuándo (se llena solo con un trigger). |
| `estado_solicitud` | Estados posibles: nueva, contactada, agendada, no_concretada, descartada. |
| `servicio` | Catálogo de servicios (mismos `id` que la web). |

Para marcar una solicitud mientras no exista el Backoffice (por ejemplo, desde DataGrip):

```sql
BEGIN;
SET LOCAL meybi.actor = 'jairo';
UPDATE solicitud_cita SET estado = 'contactada' WHERE codigo = 'ABC123';
COMMIT;
```
