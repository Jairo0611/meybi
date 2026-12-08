# Poner en marcha el formulario de citas (paso a paso)

Todo es **gratis**. Tiempo aproximado: 30 minutos. Mientras no termines estos pasos, la web sigue
funcionando y el botón "Solicitar cita" muestra un aviso con WhatsApp y teléfono.

> **Regla de oro:** las contraseñas y claves secretas **nunca** se escriben en el código, en GitHub
> (salvo en *Secrets*) ni en el chat. Solo se pegan en los paneles de Neon, Cloudflare y GitHub.

---

## 1. Crear la base de datos en Neon (PostgreSQL gratis)

1. Entra a <https://neon.tech> y pulsa **Sign up**. Puedes entrar con tu cuenta de GitHub.
2. Crea un proyecto:
   - **Project name:** `meybi`
   - **Postgres version:** la que venga por defecto.
   - **Region:** *AWS South America (São Paulo)* si aparece (es la más cercana a Lima). Si no aparece,
     *AWS US East (N. Virginia)*.
3. Neon crea una rama llamada **production**. Esa es la base de **producción**.
4. Crea la base de **desarrollo**: menú **Branches → New branch** → nombre `dev` → *Create*.
5. Copia las dos cadenas de conexión (las vas a pegar en los pasos 4 y 5):
   - Pulsa **Connect** arriba a la derecha.
   - Elige la rama (**production** o **dev**) y copia la línea que empieza con `postgresql://`.
   - Guárdalas un momento en un lugar seguro (por ejemplo, el gestor de contraseñas de tu navegador).

## 2. Crear la verificación anti‑robots (Cloudflare Turnstile)

1. Entra a <https://dash.cloudflare.com> → menú izquierdo **Turnstile** → **Add widget**.
2. Completa:
   - **Widget name:** `meybi-citas`
   - **Hostnames:** `meybi.jairobruce-06.workers.dev` (cuando tengas dominio propio, agrégalo aquí).
   - **Widget mode:** *Managed*.
3. Pulsa **Create**. Verás dos claves:
   - **Site Key** (pública): envíamela por el chat o pégala en `wrangler.jsonc` → `TURNSTILE_SITE_KEY`.
     No es secreta.
   - **Secret Key** (secreta): la pegas en el paso 4.

## 3. Crear la cuenta de avisos por correo (Resend)

1. Entra a <https://resend.com> → **Sign up** usando **mey0509sa@gmail.com**.
   Importante: sin dominio propio, Resend solo puede enviar correos al mismo correo de la cuenta.
2. Menú **API Keys → Create API Key** → nombre `meybi-avisos`, permiso **Sending access** → *Add*.
3. Copia la clave (empieza con `re_`). Solo se muestra una vez.

## 4. Cargar los secretos en Cloudflare

1. En <https://dash.cloudflare.com> → **Workers & Pages** → abre **meybi**.
2. **Settings → Variables and Secrets → Add**. Para cada fila elige **Type: Secret**:

| Variable name | Valor |
|---|---|
| `DATABASE_URL` | Cadena de la rama **production** de Neon |
| `DATABASE_URL_DEV` | Cadena de la rama **dev** de Neon |
| `TURNSTILE_SECRET` | Secret Key de Turnstile |
| `IP_SALT` | Un texto largo al azar (por ejemplo, 40 letras y números inventados) |
| `RESEND_API_KEY` | Clave de Resend (`re_…`) |
| `AVISO_CORREO` | `mey0509sa@gmail.com` |

3. Pulsa **Deploy** (o **Save and deploy**).

> **Forma usada en MEYBI (7 dic 2026):** los 6 valores se cargaron en **Settings → Builds → Variables
> and secrets** (variables de compilación). El comando de despliegue del panel es
> `npx wrangler deploy --secrets-file .secretos-cloudflare.env`: en cada publicación Wrangler toma esos
> valores y los sube como secretos del Worker. El archivo `.secretos-cloudflare.env` solo tiene los
> nombres, nunca los valores. Si se borra una variable de compilación, el secreto quedaría vacío en el
> siguiente despliegue. Conviene marcar cada una como tipo **Secret** para que no se vea su valor.

> Solo `meybi.jairobruce-06.workers.dev` escribe en **production**.

**Opcional, para probar en las vistas previas de cada rama:** las vistas previas (Previews) no reciben
los secretos de producción. Si quieres que el formulario funcione en ellas, en el Worker **meybi** abre
la sección **Previews** → configuración base (*Base configuration*) y agrega como secretos solo
`DATABASE_URL_DEV` (rama **dev**) e `IP_SALT`. Siempre usan la base **dev** y una verificación de prueba.

## 5. Crear las tablas (migraciones) desde GitHub

1. En GitHub, abre el repositorio **meybi** → **Settings → Secrets and variables → Actions →
   New repository secret**. Crea dos:
   - `DATABASE_URL_DEV` = cadena de la rama **dev**.
   - `DATABASE_URL_PROD` = cadena de la rama **production**.
2. Ve a la pestaña **Actions** → **Migrar base de datos** → **Run workflow**:
   - Primero con **entorno = dev**. Debe terminar en verde.
   - Luego con **entorno = prod**.
3. Listo: las tablas ya existen. Cada vez que agreguemos una migración nueva, se repite este paso.

## 6. Ver las solicitudes en DataGrip

1. DataGrip → **New → Data Source → PostgreSQL**.
2. En **URL** pega la cadena de Neon cambiando el inicio `postgresql://usuario:clave@` por
   `jdbc:postgresql://` y escribe el usuario y la contraseña en sus casillas. (También puedes copiar
   *Host*, *Database*, *User* y *Password* por separado desde el botón **Connect** de Neon.)
3. Pestaña **SSH/SSL** → marca **Use SSL** → *Mode: require*.
4. **Test Connection** → **OK**.
5. Las solicitudes están en la tabla `solicitud_cita`. Consulta útil:

```sql
SELECT codigo, creada_en AT TIME ZONE 'America/Lima' AS fecha, estado, nombre, telefono,
       para_quien, edad, servicio_id, modalidad, preferencia_dias, preferencia_franjas
FROM solicitud_cita
ORDER BY creada_en DESC;
```

Para marcar una solicitud como contactada:

```sql
BEGIN;
SET LOCAL meybi.actor = 'jairo';
UPDATE solicitud_cita SET estado = 'contactada' WHERE codigo = 'ABC123';
COMMIT;
```

## 7. Probar

1. Abre `https://meybi.jairobruce-06.workers.dev/solicitar-cita` en el celular.
2. Envía una solicitud de prueba con tu número.
3. Debe aparecer el código, llegar el correo a `mey0509sa@gmail.com` y verse la fila en DataGrip.
4. Marca esa fila como `descartada` para que no se confunda con una real.

---

## Trabajar en local (opcional, para desarrollo)

```bash
npm install               # en la raíz
cp .dev.vars.example .dev.vars   # y pega DATABASE_URL_DEV e IP_SALT
npm run dev               # web + API en http://localhost:8787
npm test                  # pruebas de la API
```
