# Skills de diseño (instaladas a nivel de proyecto)

Instaladas el 7 de diciembre de 2026 a pedido de Jairo, para que funcionen también en sesiones cloud.
Se copiaron solo los textos (SKILL.md y referencias). Se revisó la procedencia de cada una:

| Skill | Origen | Licencia | Qué se dejó fuera y por qué |
|---|---|---|---|
| `impeccable` | github.com/pbakaus/impeccable (commit 83b397e) | Apache 2.0 | `scripts/`: el lanzador descarga un binario externo en el primer uso. Sin él, la skill indica leer las referencias directamente. |
| `design-taste-frontend` | github.com/leonxlnx/taste-skill (commit 952435f) | MIT | `assets/` (40 MB), `scripts/` y el hook `Stop` que ejecutaba `gate.mjs` al terminar cada turno. |
| `emil-design-eng`, `animate`, `improve-animations`, `review-animations`, `animation-performance`, `animation-vocabulary`, `find-animation-opportunities`, `choreograph`, `fix-layout-shift`, `learn-taste`, `break-ui` | github.com/emilkowalski/skills (commit f2a50de) | MIT | Las de Swift, Expo, React Native y Sonner (no aplican a esta web) y un script de `fix-layout-shift`. |

MCP del proyecto: `.mcp.json` registra `@playwright/mcp` (equivale a `claude mcp add playwright npx @playwright/mcp@latest`).
El plugin de Figma no se instala en el repositorio: requiere iniciar sesión en Figma y un archivo de diseño.

## Reglas de MEYBI que mandan sobre las skills
- No inventar datos institucionales; no publicar precios ni colegiaturas.
- No usar fotos de banco: solo fotos reales de MEYBI cuando las entregue (taste-skill sugiere fotos de stock; aquí no aplica).
- Datos de contacto reales (taste-skill sugiere ocultarlos; aquí no aplica).
- WCAG 2.2 AA y Lighthouse ≥ 90 en móvil.
