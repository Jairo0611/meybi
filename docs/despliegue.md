# Despliegue en Cloudflare Pages (plan gratuito)

El sitio es estático: `npm run build` produce `web/dist/`, que se puede servir desde cualquier hosting
estático. Elegimos **Cloudflare Pages** porque su plan gratuito alcanza de sobra para MEYBI
(500 compilaciones al mes, ancho de banda de archivos estáticos sin cargo, HTTPS automático y
vista previa por cada pull request). Fuente: <https://developers.cloudflare.com/pages/platform/limits/>.

> El sitio **no depende de Claude**. Una vez publicado vive en Cloudflare y en GitHub; si se deja de
> usar Claude, la web sigue funcionando igual.

## Conectar el repositorio (una sola vez, ~5 minutos)

1. Crear una cuenta gratuita en <https://dash.cloudflare.com/sign-up>.
2. Ir a **Workers & Pages → Create → Pages → Connect to Git** y autorizar GitHub.
3. Elegir el repositorio `Jairo0611/meybi`.
4. Configuración de compilación:
   - **Framework preset:** Astro
   - **Root directory:** `web`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - Variable de entorno: `NODE_VERSION` = `22`
5. Guardar. La rama de producción es `main`.

Resultado: cada fusión a `main` publica en `https://<proyecto>.pages.dev` y cada pull request recibe su
propia URL de vista previa para revisarla desde el celular.

Si el nombre `meybi` está libre, la URL será `https://meybi.pages.dev`. Si Cloudflare asigna otro
nombre, actualizar `sitio.url` en `web/src/content/meybi.ts` y la línea `Sitemap` de `web/public/robots.txt`.

## Dominio propio (cuando exista)

En el proyecto de Pages: **Custom domains → Set up a custom domain**. Después, cambiar `sitio.url`.
El dominio se paga aparte (no es parte del plan gratuito).

## Códigos QR

Los QR deben apuntar a la URL con un parámetro de origen, sin cookies:

- Recepción: `https://meybi.pages.dev/?origen=recepcion`
- Tarjetas: `https://meybi.pages.dev/?origen=tarjetas`
- Volantes: `https://meybi.pages.dev/?origen=volantes`

Para contar visitas por origen se puede activar **Cloudflare Web Analytics** (gratuito, sin cookies)
cuando el sitio esté publicado.

## Cambiar de proveedor

Netlify u otro hosting estático sirven igual: directorio base `web`, comando `npm run build`,
carpeta publicada `web/dist`. El archivo `web/public/_headers` funciona en Cloudflare Pages y en Netlify.
