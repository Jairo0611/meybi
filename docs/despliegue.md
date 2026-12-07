# Despliegue en Cloudflare (plan gratuito)

El sitio es estático: `npm run build` produce `web/dist/`, que se puede servir desde cualquier hosting
estático. Elegimos **Cloudflare** porque su plan gratuito alcanza de sobra para MEYBI
(compilaciones mensuales incluidas, ancho de banda de archivos estáticos sin cargo, HTTPS automático y
vista previa por cada pull request). Fuente: <https://developers.cloudflare.com/pages/platform/limits/>.

> El sitio **no depende de Claude**. Una vez publicado vive en Cloudflare y en GitHub; si se deja de
> usar Claude, la web sigue funcionando igual.

## Configuración actual: Cloudflare Workers con archivos estáticos

El proyecto `meybi` se creó en Cloudflare como **Worker** conectado a GitHub. El repositorio ya trae lo
que necesita:

- `wrangler.jsonc` (raíz): publica la carpeta `web/dist` como archivos estáticos, con `404.html` para
  páginas inexistentes.
- `package.json` (raíz): `npm run build` instala y compila la web.
- `wrangler.jsonc` ejecuta ese `npm run build` antes de publicar, así que el panel funciona aunque
  **Build command** esté vacío.

En **Settings → Build** del Worker `meybi`, los valores deben ser:

| Campo | Valor |
|---|---|
| Root directory | `/` |
| Build command | vacío (o `npm run build`; ambos funcionan) |
| Deploy command | `npx wrangler deploy` |
| Variable de entorno | `NODE_VERSION` = `22` |
| Rama de producción | `main` (las demás ramas generan vistas previas) |

La URL queda en `https://meybi.<tu-subdominio>.workers.dev`. Cuando se conozca, actualizar `sitio.url`
en `web/src/content/meybi.ts` y la línea `Sitemap` de `web/public/robots.txt`.

## Alternativa: Cloudflare Pages

Si se prefiere un proyecto de Pages: **Workers & Pages → Create → Pages → Connect to Git**, con
directorio raíz `web`, comando `npm run build` y salida `dist`.

## Dominio propio (cuando exista)

En el Worker `meybi`: **Settings → Domains & Routes → Add → Custom domain**. Después, cambiar `sitio.url`.
El dominio se paga aparte (no es parte del plan gratuito).

## Códigos QR

Los QR deben apuntar a la URL con un parámetro de origen, sin cookies:

- Recepción: `https://meybi.jairobruce-06.workers.dev/?origen=recepcion`
- Tarjetas: `https://meybi.jairobruce-06.workers.dev/?origen=tarjetas`
- Volantes: `https://meybi.jairobruce-06.workers.dev/?origen=volantes`

Para contar visitas por origen se puede activar **Cloudflare Web Analytics** (gratuito, sin cookies)
cuando el sitio esté publicado.

## Cambiar de proveedor

Netlify u otro hosting estático sirven igual: directorio base `web`, comando `npm run build`,
carpeta publicada `web/dist`. El archivo `web/public/_headers` funciona en Cloudflare Pages y en Netlify.
