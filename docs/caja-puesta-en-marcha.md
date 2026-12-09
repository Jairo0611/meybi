# Conectar la Caja al Backoffice y retirar la caja de Netlify (paso a paso)

La Caja del Backoffice usa **la misma base de Firebase de siempre** (proyecto `control-gastos-app-2464e`,
colección `caja-psicología`). No se mueve ni se borra ningún dato. Lo que cambia es **quién puede
entrar**: hoy, cualquiera con la página de Netlify puede leer y borrar la caja sin contraseña. Al
terminar estos pasos, solo se entra desde el Backoffice, con login, y cada registro o borrado queda en
la auditoría.

Hazlo **después** de tener funcionando el Backoffice ([backoffice-puesta-en-marcha.md](backoffice-puesta-en-marcha.md)).
Tiempo: unos 15 minutos. Todo es gratis.

> **Regla de oro:** el archivo de la clave de Firebase es secreto. No lo envíes por chat ni lo subas a
> GitHub. Solo se pega en Cloudflare.

---

## 1. Crear la clave del Backoffice en Firebase

1. Entra a <https://console.firebase.google.com> y abre el proyecto **control-gastos-app**.
2. Arriba a la izquierda, pulsa el engranaje ⚙ → **Configuración del proyecto**.
3. Pestaña **Cuentas de servicio** → botón **Generar nueva clave privada** → **Generar clave**.
4. Se descarga un archivo que termina en `.json`. Ábrelo con el Bloc de notas (clic derecho → Abrir con).

## 2. Pegar la clave en Cloudflare

1. <https://dash.cloudflare.com> → **Workers & Pages** → **meybi-backoffice** → **Settings →
   Variables and Secrets → Add**.
2. **Type:** Secret · **Variable name:** `FIREBASE_CUENTA_SERVICIO`
3. **Value:** en el Bloc de notas pulsa `Ctrl + A` y `Ctrl + C` (todo el contenido, de la primera `{` a la
   última `}`) y pégalo aquí.
4. Pulsa **Deploy**.
5. Borra el archivo `.json` de tu computadora (y de la papelera). Si algún día lo necesitas, se genera otro.

## 3. Comprobar y descargar un respaldo

1. Entra al Backoffice → **Caja**. Elige un mes que tenga movimientos: deben aparecer los mismos que veías
   en la caja de Netlify, con los mismos totales.
2. Pulsa **Descargar respaldo**. Se baja un archivo `respaldo-caja-AAAA-MM-DD.json` con **todos** los
   movimientos. Guárdalo en un lugar seguro (por ejemplo, Google Drive). Hazlo antes del paso 4.

## 4. Cerrar Firebase para los navegadores

1. En Firebase → menú izquierdo **Firestore Database** → pestaña **Reglas**.
2. En ese proyecto, además de `caja-psicología`, hay otras colecciones (gastos, eventos, horarios,
   integrantes, pj, configuracion; revisado el 9 dic 2026) que usan otras aplicaciones. Por eso **no se
   cierra todo**: solo la caja. Borra todo el texto de las reglas y pega exactamente esto:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{coleccion}/{documento=**} {
      allow read, write: if coleccion != 'caja-psicología';
    }
  }
}
```

3. Las demás colecciones quedan abiertas como hoy. Eso es un riesgo para esas otras aplicaciones; se
   decide aparte.
4. Pulsa **Publicar**.
5. Vuelve al Backoffice → **Caja** y recarga: tiene que seguir funcionando igual (el Backoffice no pasa por
   estas reglas). La página de Netlify, en cambio, ya no mostrará datos.

## 5. Retirar la caja de Netlify

1. Entra a <https://app.netlify.com>, abre el sitio de la caja.
2. **Site configuration** → al final, **Delete this site** → confirma escribiendo el nombre.

Con las reglas del paso 4, aunque alguien tuviera una copia vieja de esa página, ya no puede leer ni
cambiar la caja.

---

## Qué cambió frente a la caja anterior

| Antes (Netlify) | Ahora (Backoffice) |
|---|---|
| Sin contraseña: cualquiera con el enlace leía y borraba | Solo administración, con login |
| Si fallaba internet, mostraba "¡Listo!" aunque no se guardara | Si Firebase falla, avisa y no se pierde lo escrito |
| Montos con coma flotante (0.1 + 0.2 = 0.30000000000000004) | Montos en céntimos enteros, sumas exactas |
| Borrar no dejaba rastro | Borrar pide motivo y guarda una copia completa en la auditoría |
| Un texto con código podía ejecutarse en la página (XSS) | Todo se muestra como texto |

## Si algo sale mal

- **La Caja dice "aún no está conectada a Firebase"**: falta el paso 2 o el texto pegado está incompleto.
  Vuelve a pegarlo completo.
- **Dice "No se pudo conectar con Firebase"**: revisa que la clave sea del proyecto
  `control-gastos-app-2464e`. Nada se guardó ni se borró.
- **Necesitas recuperar un movimiento borrado**: está completo en **Auditoría** (acción "Borró de caja").
  Pídemelo y lo restauro.
