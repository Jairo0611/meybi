// Utilidades compartidas. Todo el texto se inserta con textContent: nunca HTML con datos.

/** Crea un elemento: h('p', { class: 'x' }, 'texto', otroNodo) */
export function h(etiqueta, attrs = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const hijo of hijos.flat()) {
    if (hijo == null || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
  return el;
}

/** Llamada a la API del propio Backoffice. Lanza un Error con el mensaje en español si falla. */
export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  const r = await fetch(ruta, {
    method: metodo,
    headers: cuerpo !== undefined || metodo !== 'GET' ? { 'Content-Type': 'application/json' } : {},
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : metodo !== 'GET' ? '{}' : undefined,
    credentials: 'same-origin',
  });
  let datos = {};
  try { datos = await r.json(); } catch { /* respuesta vacía */ }
  if (r.status === 401 && datos.sesion === false) {
    location.href = '/ingresar';
    throw new Error(datos.error);
  }
  if (!r.ok || datos.ok === false) {
    const e = new Error(datos.error || 'No se pudo completar la acción.');
    e.estado = r.status;
    e.datos = datos;
    throw e;
  }
  return datos;
}

/** Muestra u oculta un mensaje en un contenedor .aviso */
export function avisar(el, texto, tipo = 'error') {
  if (!texto) { el.hidden = true; el.textContent = ''; return; }
  el.className = `aviso ${tipo}`;
  el.textContent = texto;
  el.hidden = false;
}

/** Deshabilita un botón mientras corre una promesa. */
export async function ocupado(boton, tarea) {
  boton.disabled = true;
  try { return await tarea(); } finally { boton.disabled = false; }
}

const formatoFecha = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});
const formatoFechaLarga = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short',
});
export const fecha = (iso) => (iso ? formatoFecha.format(new Date(iso)) : '—');
export const fechaLarga = (iso) => (iso ? formatoFechaLarga.format(new Date(iso)) : '—');

let ultimoToast;
export function toast(texto) {
  ultimoToast?.remove();
  ultimoToast = h('div', { class: 'toast', role: 'status' }, texto);
  // Dentro del panel abierto, para que no quede detrás del fondo oscuro.
  (document.querySelector('dialog[open]') ?? document.body).append(ultimoToast);
  const este = ultimoToast;
  setTimeout(() => este.remove(), 3200);
}

export function marca() {
  return h('div', { class: 'marca' },
    h('img', { src: '/favicon.svg', alt: '', width: 32, height: 32 }),
    h('span', {}, 'MEYBI ', h('small', {}, 'Backoffice')));
}
