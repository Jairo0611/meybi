# 0002 · Dirección visual "crecer desde adentro"

Fecha: 7 de diciembre de 2026 · Estado: aceptada (Jairo: "está bien, la paleta en base al logo")

| Rol | Hex | Contraste sobre lino #F8F3EC |
|---|---|---|
| Tinta (texto) | #1E3640 | 11,48 |
| Petróleo (titulares, fondo de "Visítanos") | #2F5F70 | 6,36 |
| Teal profundo (botones, enlaces) | #23707A | 5,18 (texto blanco encima: 5,72) |
| Malva MEYBI (acentos) | #7B4A89 | 5,98 |
| Gris piedra (texto secundario) | #5A6B70 | 5,04 |
| Teal logo #59B0B9, rosa #BF7399, arena #C5AEA3 | solo decorativos | — |

Principios: fondo lino en vez de blanco, la tipografía hace el trabajo, listas editoriales en vez de
filas de tarjetas, la onda del logo como separador, el color de las hojas solo como pequeña firma
por servicio, movimiento mínimo (aparición de 300 ms, sin parallax ni carruseles).
Sin fotos de banco: cuando MEYBI entregue fotos reales de la sede y del equipo se incorporan.

## Revisión 2 (7 dic 2026): más vida

Jairo vio la primera versión "un poco apagada". Se rediseñó aplicando las skills instaladas
(`impeccable`, `design-taste-frontend`, skills de animación de Emil Kowalski):

- **Color por regiones:** bruma en "¿Para quién?", mosaico de servicios con el tinte de cada hoja del
  logo, banda malva para la sesión de 45 minutos + familia, bloque teal de reseñas, sede en petróleo.
- **Un momento principal:** al cargar, el símbolo brota y las hojas aparecen alrededor; el titular sube
  desenfocado y se dibuja un trazo rosa bajo "por dentro". Una sola vez; nada con `prefers-reduced-motion`.
- **Microinteracciones:** botones con presión `scale(0.97)`, curvas `cubic-bezier(0.23, 1, 0.32, 1)`,
  teselas que se elevan 2 px, preguntas frecuentes que abren con suavidad.
- **Se quitó** (prohibido por impeccable): antetítulos sobre los encabezados, numeración 01-06 de
  servicios y la barra lateral del aviso de crisis.
- Tintes nuevos: texto tinta sobre todos ellos ≥ 9:1. Lighthouse móvil: 100 en las cuatro categorías.
