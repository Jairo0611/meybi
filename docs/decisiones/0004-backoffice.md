# 0004 · Backoffice de solicitudes de cita (etapa 3)

Fecha: 8 dic 2026 · Estado: implementado, pendiente de crear el Worker y cargar secretos.

## Decisiones

- **Worker aparte (`meybi-backoffice`)**, con su propia dirección. La web pública no cambia y un fallo
  en uno no afecta al otro. Ambos usan la misma base Neon (ramas `production` y `dev`).
- **Ingreso propio (correo + contraseña)**, decisión de Jairo (8 dic 2026). Se evaluó Cloudflare Access
  (gratis hasta 50 usuarios), pero pide registrar una tarjeta para activar Zero Trust, y Access a nivel de
  Worker protege todo el Worker. Con login propio:
  - Contraseñas con PBKDF2-SHA256 (100 000 iteraciones, el máximo de Workers), sal por usuario y
    "pimienta" (`CLAVE_PIMIENTA`, secreto del Worker). Mínimo 12 caracteres, lista de claves obvias.
  - Sesión: token aleatorio de 32 bytes en cookie `__Host-` `HttpOnly; Secure; SameSite=Strict`. En la
    base solo va su SHA-256. Máximo 10 h, 60 min de inactividad.
  - Bloqueo: 5 fallos por correo o 30 por IP en 15 min; además 10 intentos/min por IP (rate limit de
    Cloudflare). Mismo mensaje y mismo tiempo de respuesta exista o no el correo.
  - CSRF: SameSite=Strict + verificación de `Origin`/`Sec-Fetch-Site` + solo JSON.
  - CSP estricta (sin scripts ni estilos en línea), `frame-ancestors 'none'`, `noindex`.
  - Primera cuenta con `CODIGO_ALTA_INICIAL` (solo funciona si no hay usuarios). Las demás cuentas las
    crea administración y la persona define su contraseña con un enlace de un solo uso (48 h), que se
    envía por WhatsApp: Resend sin dominio solo puede escribir a mey0509sa@gmail.com.
  - Pendiente para más adelante: segundo factor (TOTP) cuando haya más personas con acceso.
- **Roles en la base** (`usuario_backoffice.rol`): `recepcion` y `administracion`. Recepción no reabre
  solicitudes cerradas ni gestiona usuarios ni ve la auditoría.
- **Auditoría** en `auditoria_backoffice`, de solo agregar (un disparador impide editar o borrar).
  Registra ingresos, salidas, cada vez que alguien abre los datos de contacto de una solicitud, cambios
  de estado y cambios de usuarios. El historial de estados (`solicitud_cita_historial`) guarda el correo
  de quien hizo el cambio.
- **Cambios de estado seguros entre varias personas:** el cambio solo se aplica si la solicitud sigue en
  el estado que la persona estaba viendo; si no, se avisa y se recarga.
- **Sin texto libre ni notas** en las solicitudes, para no guardar datos de salud por accidente.
- **Caja:** el módulo de caja (Firebase) no se toca. El menú ya muestra "Caja · pronto" para integrarlo
  como segundo módulo cuando Jairo decida cómo.

## Archivos

- `backoffice/` — Worker, API (`src/`), pantallas (`public/`, HTML+JS sin compilación) y pruebas.
- `db/migraciones/0002_backoffice.sql` — usuarios, sesiones, enlaces, intentos y auditoría.
- Guía para Jairo: [backoffice-puesta-en-marcha.md](../backoffice-puesta-en-marcha.md).
