# 0001 · Arquitectura de la etapa 1 (web informativa)

Fecha: 7 de diciembre de 2026 · Estado: aceptada

## Contexto
MEYBI necesita una web informativa rápida para visitantes que llegan por QR desde el teléfono.
Después vendrán self-service de citas, pagos Izipay y un Backoffice. Jairo no quiere gastar en hosting.

## Decisiones
1. **Astro, salida 100 % estática.** HTML generado de antemano, cero JavaScript obligatorio para leer.
   Solo hay tres scripts pequeños: menú móvil, estado "abierto ahora" y copiar dirección.
   Astro permite añadir después páginas o islas interactivas (formulario de citas) sin reescribir.
2. **Sin framework de CSS.** CSS propio con variables (`web/src/styles/global.css`) y estilos por
   componente. Evita el aspecto de plantilla y dependencias innecesarias.
3. **Contenido en un solo archivo** (`web/src/content/meybi.ts`). Los datos faltantes son `null` y se
   ven como recuadros "Pendiente". Por decisión de MEYBI no se publican precios ni colegiaturas.
4. **Fuentes autoalojadas** (Fraunces con eje SOFT y Atkinson Hyperlegible Next, licencia OFL) vía
   Fontsource, subconjunto latino precargado, `font-display: swap`.
5. **Hosting: Cloudflare Pages gratuito**, conectado al repositorio. Sin acoplarse al proveedor.
6. **Monorepo ligero:** `web/` hoy; `api/`, `backoffice/` y `db/` reservados para etapas futuras.
   La web nunca hablará directo con la base de datos: lo hará a través de `api/`.
7. **Base de datos futura: PostgreSQL** (confirmado por Jairo). La caja en Firestore no se toca.

## Accesibilidad y rendimiento
- Paleta verificada en WCAG 2.2 AA; los colores originales del logo solo se usan decorativos.
- Texto base 18 px, áreas táctiles ≥ 48 px, foco visible, `prefers-reduced-motion` respetado.
- Barra inferior fija en móvil: Llamar, WhatsApp, Cómo llegar.
- Logo convertido a PNG con fondo transparente y servido en WebP con tamaños responsivos.
