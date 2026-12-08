# MEYBI · Plataforma web institucional

Sitio web del **Centro Psicológico MEYBI** (San Juan de Lurigancho, Lima).

| Carpeta | Qué contiene | Estado |
|---|---|---|
| `web/` | Web informativa (Astro, sitio estático) | **Etapa 1 · en construcción** |
| `api/` | Futuro backend: solicitudes de cita y confirmación de pagos Izipay | Reservado, sin código |
| `backoffice/` | Futuro panel interno (citas y, más adelante, caja) | Reservado, sin código |
| `db/` | Futuras migraciones de PostgreSQL | Reservado, sin código |
| `docs/` | Decisiones técnicas y guías | Activo |

El módulo de caja actual (`index.html` con Firestore) **no** vive en este repositorio y no se modifica.

## Editar el contenido

Todo el texto y los datos del sitio están en un único archivo:
[`web/src/content/meybi.ts`](web/src/content/meybi.ts).
Los datos que faltan valen `null` y la web muestra un recuadro **"Pendiente"** en su lugar.

## Trabajar en local

```bash
cd web
npm ci
npm run dev      # http://localhost:4321
npm run build    # genera web/dist/
```

Requiere Node 22 o superior.

## Publicación

Ver [docs/despliegue.md](docs/despliegue.md). Resumen: Cloudflare Workers con archivos estáticos (plan gratuito), conectado a este
repositorio; cada fusión a `main` publica el sitio y cada pull request genera una URL de vista previa.

## Decisiones técnicas

Ver [docs/decisiones/](docs/decisiones/).
