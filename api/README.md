# api/ · Backend en el Worker de Cloudflare

La web estática y esta API corren en **el mismo Worker** (`wrangler.jsonc` en la raíz). Solo las rutas
`/api/*` ejecutan código; el resto se sirve como archivo estático.

| Ruta | Qué hace |
|---|---|
| `GET /api/citas/config` | Dice si el formulario está disponible y entrega la clave pública de Turnstile |
| `POST /api/citas` | Crea una solicitud de cita |

## Defensas

- **Validación de esquema** con zod (`src/esquema.ts`). Se rechaza cualquier campo no previsto: no hay
  forma de enviar motivo de consulta ni texto libre.
- **Anti‑bots:** Cloudflare Turnstile verificado en el servidor + campo trampa.
- **Límite de frecuencia:** 5 por minuto por IP (binding de Cloudflare) y 5 por día por IP (en base de
  datos, con huella SHA‑256 con sal que se borra a los 30 días). Un mismo teléfono con una solicitud
  "nueva" en las últimas 24 h recibe el mismo código en lugar de crear otra.
- **CORS restringido:** solo el propio sitio (y `ORIGENES_EXTRA` en local).
- **Entornos separados:** `HOSTS_PRODUCCION` usa `DATABASE_URL`; cualquier otro host (local) usa
  `DATABASE_URL_DEV` y las claves de prueba de Turnstile. Las vistas previas de Cloudflare (bloque
  `previews` de `wrangler.jsonc`) no heredan nada de producción: tienen `HOSTS_PRODUCCION` vacío y sus
  propios secretos en la configuración base de Previews.
- **Secretos** solo como *secrets* de Cloudflare. Registros sin datos personales.

## Aviso al administrador

Correo con Resend (gratis) a `AVISO_CORREO`. Opcional: Telegram (`TELEGRAM_BOT_TOKEN`,
`TELEGRAM_CHAT_ID`). Por defecto el aviso trae código, servicio y modalidad; con
`AVISO_CON_CONTACTO = "si"` incluye nombre y teléfono.

## Opciones del formulario

Se editan en [`web/src/content/citas.ts`](../web/src/content/citas.ts) y valen para la web y la API a la
vez (servicios, modalidad, días, franjas, para quién, edad, interruptor `formularioActivo`).

## Pruebas

```bash
npm test                                   # lógica y validación
TEST_DATABASE_URL=postgresql://… npm test  # además, contra un PostgreSQL real con las migraciones
```

## Etapas siguientes (aún no implementadas)

El Backoffice (etapa 3) está en [`backoffice/`](../backoffice/README.md), en un Worker aparte.

- Pagos Izipay: el token de sesión se genera solo aquí y un pago solo pasa a `pagado` con IPN
  verificado o consulta a la API de Izipay.
