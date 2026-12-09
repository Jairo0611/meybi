# Poner en marcha el Backoffice (paso a paso)

El Backoffice es la página **privada** donde recepción y administración ven las solicitudes de cita,
las filtran y les cambian el estado. Vive en su propia dirección, separada de la web pública:

**https://meybi-backoffice.jairobruce-06.workers.dev**

Todo es **gratis**. Tiempo aproximado: 20 minutos. Hazlo **después** de que el PR del Backoffice esté
fusionado en `main`.

> **Regla de oro:** las claves secretas **nunca** se escriben en el código, en GitHub (salvo en
> *Secrets*) ni en el chat. Solo se pegan en los paneles de Cloudflare, Neon y GitHub.

---

## 1. Crear las tablas nuevas en la base de datos

1. Entra a <https://github.com/Jairo0611/meybi> → pestaña **Actions**.
2. A la izquierda, elige **Migrar base de datos** → botón **Run workflow**.
3. En **Base a migrar** elige `dev` → **Run workflow**. Espera el visto verde ✓.
4. Repite con `prod`.

Si el workflow no tiene los secretos, la otra forma es el **SQL Editor** de Neon: abre el archivo
`db/migraciones/0002_backoffice.sql`, copia todo, pégalo en el SQL Editor de la rama (primero `dev`,
luego `production`) y pulsa **Run**. Después ejecuta también esta línea en cada rama:

```sql
INSERT INTO schema_migraciones (version, huella)
VALUES ('0002_backoffice.sql', '2b21a58389b0d29d21ddc80d07d4a721f6eb86dd690d3f4deb2df66673eabcca');
```

## 2. Crear el Worker del Backoffice en Cloudflare

1. Entra a <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → pestaña **Workers** →
   **Import a repository**.
2. Elige la cuenta de GitHub y el repositorio **meybi** → **Next**.
3. Completa:
   - **Project name:** `meybi-backoffice` (tiene que ser exactamente este nombre).
   - **Build command:** déjalo vacío.
   - **Deploy command:** `npx wrangler deploy`
   - Abre **Advanced settings** → **Path** (o *Root directory*): `backoffice`
4. Pulsa **Create and deploy**. La primera vez la página dirá *"El Backoffice aún no está configurado"*:
   es normal, falta el paso 3.

## 3. Cargar las claves secretas

En **Workers & Pages** → abre **meybi-backoffice** → **Settings → Variables and Secrets → Add**.
Para cada fila elige **Type: Secret**:

| Variable name | Valor |
|---|---|
| `DATABASE_URL` | La misma cadena de la rama **production** de Neon que usa el Worker `meybi` |
| `DATABASE_URL_DEV` | La cadena de la rama **dev** de Neon |
| `CLAVE_PIMIENTA` | Un texto largo al azar, **mínimo 40** letras y números inventados (ver nota) |
| `CODIGO_ALTA_INICIAL` | Un código que inventes, **mínimo 12** caracteres. Lo vas a escribir una sola vez en el paso 4 |

Pulsa **Deploy** (o **Save and deploy**).

> **Nota sobre `CLAVE_PIMIENTA`:** se mezcla con todas las contraseñas antes de guardarlas. Así, aunque
> alguien copiara la base de datos, no podría probar contraseñas. Escríbela una vez y **no la cambies
> nunca**: si cambia, ninguna contraseña funcionará (ver "Si nadie puede entrar").
> Para inventarla, puedes usar el generador de contraseñas de tu navegador (Chrome: clic derecho en un
> campo de contraseña → *Sugerir contraseña segura*) y pegarla dos veces seguidas.

## 4. Crear tu cuenta de administración

1. Abre **https://meybi-backoffice.jairobruce-06.workers.dev/alta**
2. Escribe el **código de alta** (el `CODIGO_ALTA_INICIAL` del paso 3), tu nombre, tu correo y una
   contraseña de **12 caracteres o más** (una frase de varias palabras es fácil de recordar).
3. Pulsa **Crear cuenta e ingresar**. Esta página solo funciona mientras no exista ninguna cuenta.

## 5. Crear la cuenta de recepción

1. En el Backoffice ve a **Usuarios**.
2. Escribe nombre y correo de la persona, elige **Recepción** y pulsa **Crear usuario**.
3. Aparece un **enlace**: pulsa **Enviar por WhatsApp** (o **Copiar enlace**) y envíaselo solo a esa
   persona. Con ese enlace ella misma crea su contraseña. Sirve **una vez** y vence en **48 horas**.
4. Si olvida su contraseña, en **Usuarios** pulsa **Enlace de contraseña** y envíale el nuevo enlace.

## Qué puede hacer cada rol

| | Recepción | Administración |
|---|:-:|:-:|
| Ver solicitudes, buscar y filtrar | ✓ | ✓ |
| Ver datos de contacto y abrir WhatsApp o llamar | ✓ | ✓ |
| Cambiar el estado (contactada, agendada, no se concretó, descartada) | ✓ | ✓ |
| Reabrir una solicitud cerrada | | ✓ |
| Crear, desactivar o cambiar el rol de usuarios | | ✓ |
| Ver el registro de auditoría | | ✓ |
| Caja: ver, registrar, borrar con motivo y descargar respaldo | | ✓ |

## 6. Conectar la Caja

Sigue [caja-puesta-en-marcha.md](caja-puesta-en-marcha.md): crear la clave de Firebase, pegarla en
Cloudflare, descargar un respaldo y cerrar el acceso directo a Firebase.

## Seguridad, en corto

- Contraseñas de 12+ caracteres, guardadas solo como *hash* (PBKDF2-SHA256 con sal y pimienta).
- Tras **5 intentos fallidos** en 15 minutos, ese correo queda bloqueado 15 minutos.
- La sesión dura como máximo **10 horas** y se cierra tras **60 minutos** sin uso.
- Al desactivar a alguien o cambiarle el rol, sus sesiones se cierran al instante.
- Cada ingreso, vista de datos de contacto, cambio de estado y cambio de usuarios queda en la
  **Auditoría**, que no se puede editar ni borrar.

## Si nadie puede entrar

Por ejemplo, si se perdió la contraseña de la única cuenta de administración o se cambió
`CLAVE_PIMIENTA`. En el **SQL Editor** de Neon (rama `production`) ejecuta:

```sql
DELETE FROM usuario_backoffice;
```

Con eso se borran las cuentas (la auditoría se conserva) y vuelve a funcionar la página `/alta` del
paso 4 con tu `CODIGO_ALTA_INICIAL`. Luego crea de nuevo la cuenta de recepción.

## Vistas previas

Cada rama con cambios tiene su propia dirección de prueba y usa **siempre la base `dev`**. Si quieres
usarlas, carga `DATABASE_URL_DEV` y `CLAVE_PIMIENTA` también en **meybi-backoffice → Settings →
Previews** (configuración base).
