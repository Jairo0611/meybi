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

## Integración futura con Caja

El menú tiene el lugar "Caja · pronto". La caja actual (Firebase Firestore) no se toca; se integrará como
segundo módulo detrás del mismo ingreso cuando se decida el camino.
