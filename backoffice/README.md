# backoffice/ · Backoffice de MEYBI (etapa 3)

Worker de Cloudflare **aparte** de la web (`meybi-backoffice`), con ingreso propio por correo y contraseña,
roles (recepción y administración) y auditoría. Decisiones: [docs/decisiones/0004-backoffice.md](../docs/decisiones/0004-backoffice.md).
Puesta en marcha: [docs/backoffice-puesta-en-marcha.md](../docs/backoffice-puesta-en-marcha.md).

| Carpeta | Qué hay |
|---|---|
| `src/index.ts` | Entrada del Worker: cabeceras de seguridad, sesión, CSRF, base según `ENTORNO` |
| `src/autenticacion.ts` | Ingreso, alta inicial, enlaces para crear contraseña, cookie de sesión |
| `src/claves.ts` | Hash de contraseñas (PBKDF2 + pimienta), tokens, reglas de contraseña |
| `src/rutas.ts` | API: solicitudes, cambio de estado, usuarios, auditoría, permisos por rol |
| `src/caja.ts`, `src/firestore.ts` | Caja: misma colección de Firebase, por REST con cuenta de servicio desde el Worker |
| `src/repositorio.ts` | Consultas SQL (parametrizadas; escrituras con su fila de auditoría en la misma transacción) |
| `public/` | Pantallas en HTML + JS sin compilación. Todo el texto se inserta con `textContent` |
| `test/` | Pruebas unitarias y recorrido completo contra PostgreSQL real |

## Desarrollo local

```bash
cd backoffice && npm install
# Pruebas (necesitan un PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://… npm test
# Verlo en el navegador contra ese PostgreSQL, en http://localhost:8788:
TEST_DATABASE_URL=postgresql://… npx tsx test/servidor-local.ts
```

El código de alta local es `codigo-local-de-alta` (solo en `test/servidor-local.ts`).

## Caja

Módulo para administración. Lee y escribe la colección `caja-psicología` del proyecto Firebase
`control-gastos-app-2464e` con los mismos campos que la caja original, más `montoCentimos`, `creadoPor` y
`creadoEn`. El Worker usa una cuenta de servicio (secreto `FIREBASE_CUENTA_SERVICIO`); el navegador no
habla con Firebase. En vistas previas y local la caja está apagada (el servidor local usa una caja falsa en
memoria). Guía: [docs/caja-puesta-en-marcha.md](../docs/caja-puesta-en-marcha.md).
