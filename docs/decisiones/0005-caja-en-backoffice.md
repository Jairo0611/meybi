# 0005 · Caja dentro del Backoffice

Fecha: 8 dic 2026 · Estado: implementado, pendiente de la clave de Firebase y de cerrar las reglas.

## Decisiones

- **Los datos no se mueven.** La caja sigue en Firebase (proyecto `control-gastos-app-2464e`, colección
  `caja-psicología`, con "í" U+00ED). Mismos campos que la caja original; se agregan `montoCentimos`
  (entero, fuente de verdad), `creadoPor` y `creadoEn`, que la caja vieja ignora.
- **El Worker habla con Firebase, no el navegador.** Firestore REST con una cuenta de servicio
  (JWT RS256 firmado con WebCrypto → token de Google, alcance `datastore`). Así sirve el mismo login, los
  roles y la auditoría en PostgreSQL, y las reglas de Firestore pueden cerrarse del todo.
- **Se retira la caja de Netlify** (decisión de Jairo, 8 dic 2026) y se cierran las reglas
  (`firebase/firestore.rules`), después de descargar un respaldo completo desde el Backoffice.
- **Solo administración** ve y usa la caja (permisos `ver_caja`, `registrar_caja`, `borrar_caja`,
  `respaldo_caja`), para poder darle después la caja a otro rol sin tocar código de pantallas.
- **Se mantienen las dos sedes (COES y MEYBI)**, como en la caja original.
- **Riesgos corregidos:** XSS (todo con `textContent`), guardado falso sin red (si Firebase falla, error y
  nada guardado), coma flotante (céntimos enteros; los montos antiguos se redondean al leer), borrados sin
  rastro (motivo obligatorio y copia completa del documento en `auditoria_backoffice` antes de borrar).
- **Montos:** sin separador de miles ("1.500" se rechaza por ambiguo), máximo S/ 1 000 000.
- **Vistas previas y local:** la caja está apagada para no tocar datos reales.
