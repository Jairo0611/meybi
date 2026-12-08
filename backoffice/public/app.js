import { api, avisar, fecha, fechaLarga, h, ocupado, toast } from './comun.js';

const vista = document.getElementById('vista');
const panel = document.getElementById('panel');
const estado = { yo: null, permisos: [], catalogos: null, filtro: { estado: 'nueva', q: '', desde: '', hasta: '', pagina: 1 } };
const puede = (p) => estado.permisos.includes(p);

const ACCIONES = {
  ingreso: 'Ingresó', salida: 'Salió', alta_inicial: 'Creó la cuenta inicial', ver_solicitud: 'Vio los datos de contacto',
  cambiar_estado: 'Cambió el estado', crear_usuario: 'Creó un usuario', actualizar_usuario: 'Modificó un usuario',
  generar_enlace_clave: 'Generó enlace de contraseña', definir_clave: 'Definió su contraseña', cambiar_clave: 'Cambió su contraseña',
};
const ORIGENES = { web: 'Web', recepcion: 'QR de recepción', tarjetas: 'Tarjetas', volantes: 'Volantes' };
const ROLES = { recepcion: 'Recepción', administracion: 'Administración' };

const nombreDe = (lista, id) => lista?.find((o) => o.id === id)?.nombre ?? id;
const nombreEstado = (id) => nombreDe(estado.catalogos?.estados, id);
/** +51912345678 → +51 912 345 678 */
const telefono = (t) => (/^\+51\d{9}$/.test(t) ? `+51 ${t.slice(3, 6)} ${t.slice(6, 9)} ${t.slice(9)}` : t);
const insignia = (id) => h('span', { class: `estado estado-${id}` }, nombreEstado(id));

// ---------------------------------------------------------------- Arranque
async function iniciar() {
  const [yo, catalogos] = await Promise.all([api('/api/yo'), api('/api/catalogos')]);
  estado.yo = yo.usuario;
  estado.permisos = yo.permisos;
  estado.catalogos = catalogos;
  pintarCabecera();
  window.addEventListener('hashchange', enrutar);
  enrutar();
}

function pintarCabecera() {
  const salir = h('button', { class: 'boton secundario chico', type: 'button' }, 'Salir');
  salir.addEventListener('click', async () => {
    try { await api('/api/salida', { metodo: 'POST' }); } finally { location.href = '/ingresar'; }
  });
  document.getElementById('yo').replaceChildren(
    h('span', { class: 'nombre-yo' }, estado.yo.nombre, ' ', h('span', { class: 'rol' }, `· ${ROLES[estado.yo.rol]}`)),
    salir,
  );
}

function pintarMenu(actual) {
  const enlaces = [
    ['solicitudes', 'Citas'],
    ...(puede('gestionar_usuarios') ? [['usuarios', 'Usuarios']] : []),
    ...(puede('ver_auditoria') ? [['auditoria', 'Auditoría']] : []),
    ['cuenta', 'Mi cuenta'],
  ];
  document.getElementById('menu').replaceChildren(
    ...enlaces.map(([id, texto]) => h('a', { href: `#/${id}`, 'aria-current': id === actual ? 'page' : false }, texto)),
    h('span', { title: 'El módulo de caja se integrará más adelante' }, 'Caja', h('small', {}, 'pronto')),
  );
}

function enrutar() {
  const ruta = location.hash.replace(/^#\/?/, '') || 'solicitudes';
  const vistas = {
    solicitudes: vistaSolicitudes,
    usuarios: puede('gestionar_usuarios') ? vistaUsuarios : null,
    auditoria: puede('ver_auditoria') ? vistaAuditoria : null,
    cuenta: vistaCuenta,
  };
  const fn = vistas[ruta] ?? vistaSolicitudes;
  pintarMenu(vistas[ruta] ? ruta : 'solicitudes');
  fn().catch((e) => vista.replaceChildren(h('p', { class: 'aviso error' }, e.message)));
}

// ---------------------------------------------------------------- Solicitudes
async function vistaSolicitudes() {
  const f = estado.filtro;
  const params = new URLSearchParams({ pagina: String(f.pagina) });
  if (f.estado) params.set('estado', f.estado);
  if (f.q) params.set('q', f.q);
  if (f.desde) params.set('desde', f.desde);
  if (f.hasta) params.set('hasta', f.hasta);
  const datos = await api(`/api/solicitudes?${params}`);
  const total = Object.values(datos.conteo).reduce((a, b) => a + b, 0);

  const chip = (id, texto, n) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.estado === id) }, texto, h('b', {}, n ?? 0));
    b.addEventListener('click', () => { f.estado = id; f.pagina = 1; vistaSolicitudes(); });
    return b;
  };

  const buscador = h('form', { class: 'busqueda', role: 'search' },
    h('div', { class: 'campo' }, h('label', { for: 'q' }, 'Buscar'),
      h('input', { id: 'q', name: 'q', value: f.q, placeholder: 'Código, nombre o teléfono', autocomplete: 'off' })),
    h('details', { class: 'fechas', open: Boolean(f.desde || f.hasta) },
      h('summary', {}, 'Filtrar por fecha'),
      h('div', { class: 'fechas-campos' },
        h('div', { class: 'campo' }, h('label', { for: 'desde' }, 'Desde'), h('input', { id: 'desde', name: 'desde', type: 'date', value: f.desde })),
        h('div', { class: 'campo' }, h('label', { for: 'hasta' }, 'Hasta'), h('input', { id: 'hasta', name: 'hasta', type: 'date', value: f.hasta })))),
    h('button', { class: 'boton secundario', type: 'submit' }, 'Buscar'),
  );
  buscador.addEventListener('submit', (e) => {
    e.preventDefault();
    Object.assign(f, { q: buscador.q.value.trim(), desde: buscador.desde.value, hasta: buscador.hasta.value, pagina: 1 });
    vistaSolicitudes();
  });

  const servicios = estado.catalogos.servicios;
  const filas = datos.filas.map((s) => {
    const b = h('button', { class: 'fila', type: 'button' },
      h('span', { class: 'codigo' }, s.codigo),
      h('span', {}, h('span', { class: 'nombre' }, s.nombre), ' ', h('span', { class: 'suave' }, `· ${nombreDe(estado.catalogos.paraQuien, s.para_quien)}`)),
      h('span', { class: 'meta' }, nombreDe(servicios, s.servicio_id), ' · ', s.modalidad === 'virtual' ? 'Virtual' : 'Presencial'),
      h('span', { class: 'meta' }, telefono(s.telefono), ' · ', nombreDe(estado.catalogos.contacto, s.contacto_preferido)),
      h('span', { class: 'meta' }, fecha(s.creada_en)),
      insignia(s.estado),
    );
    b.addEventListener('click', () => abrirDetalle(s.codigo));
    return h('li', {}, b);
  });

  const paginas = Math.max(1, Math.ceil(datos.total / datos.porPagina));
  const paginacion = h('div', { class: 'paginacion' },
    h('span', {}, `${datos.total} ${datos.total === 1 ? 'solicitud' : 'solicitudes'}`),
    h('span', { class: 'acciones' },
      boton('Anterior', () => { f.pagina--; vistaSolicitudes(); }, 'secundario chico', f.pagina <= 1),
      h('span', {}, `Página ${f.pagina} de ${paginas}`),
      boton('Siguiente', () => { f.pagina++; vistaSolicitudes(); }, 'secundario chico', f.pagina >= paginas)),
  );

  vista.replaceChildren(
    h('div', { class: 'encabezado' },
      h('div', {}, h('h1', {}, 'Solicitudes de cita'),
        h('p', {}, 'Son pedidos de contacto desde la web. La cita se confirma al hablar con la persona.')),
      boton('Actualizar', () => vistaSolicitudes(), 'secundario chico')),
    h('div', { class: 'filtros' },
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' },
        chip('', 'Todas', total),
        ...estado.catalogos.estados.map((e) => chip(e.id, e.nombre, datos.conteo[e.id]))),
      buscador),
    filas.length
      ? h('div', {}, h('div', { class: 'cabeza-lista', 'aria-hidden': 'true' },
          h('span', {}, 'Código'), h('span', {}, 'Persona'), h('span', {}, 'Servicio'), h('span', {}, 'Contacto'), h('span', {}, 'Recibida'), h('span', {}, 'Estado')),
        h('ul', { class: 'lista' }, filas))
      : h('p', { class: 'vacio' }, f.estado === 'nueva' && !f.q ? 'No hay solicitudes nuevas. Todo al día.' : 'No hay solicitudes con estos filtros.'),
    paginas > 1 || datos.total ? paginacion : null,
  );
}

function boton(texto, accion, clase = '', deshabilitado = false) {
  const b = h('button', { class: `boton ${clase}`, type: 'button', disabled: deshabilitado }, texto);
  b.addEventListener('click', () => ocupado(b, accion));
  return b;
}

async function abrirDetalle(codigo) {
  panel.replaceChildren(h('div', { class: 'panel-contenido' }, h('p', { class: 'carga' }, 'Cargando…')));
  if (!panel.open) panel.showModal();
  let s;
  try {
    s = (await api(`/api/solicitudes/${encodeURIComponent(codigo)}`)).solicitud;
  } catch (e) {
    panel.replaceChildren(h('div', { class: 'panel-contenido' }, h('p', { class: 'aviso error' }, e.message), cerrarPanelBoton()));
    return;
  }
  const c = estado.catalogos;
  const final = c.estados.find((e) => e.id === s.estado)?.final;
  const bloqueado = final && !puede('reabrir_solicitud');
  const numero = s.telefono.replace(/\D/g, '');

  const mensajeEstado = h('p', { class: 'aviso error', role: 'alert', hidden: true });
  const botonesEstado = c.estados
    .filter((e) => e.id !== s.estado && e.id !== 'nueva')
    .map((e) => boton(e.nombre, async () => {
      try {
        await api(`/api/solicitudes/${encodeURIComponent(s.codigo)}/estado`, { metodo: 'POST', cuerpo: { anterior: s.estado, nuevo: e.id } });
        toast(`${s.codigo}: ${e.nombre}`);
        await abrirDetalle(s.codigo);
        vistaSolicitudes();
      } catch (err) {
        avisar(mensajeEstado, err.message);
        if (err.estado === 409) setTimeout(() => abrirDetalle(s.codigo), 1500);
      }
    }, 'secundario chico', bloqueado));

  panel.replaceChildren(h('div', { class: 'panel-contenido' },
    h('div', { class: 'panel-cabeza' },
      h('div', {}, h('p', { class: 'codigo suave' }, s.codigo), h('h2', { id: 'panel-titulo' }, s.nombre)),
      cerrarPanelBoton()),
    h('div', {}, insignia(s.estado)),
    h('section', { class: 'bloque', 'aria-label': 'Contacto' },
      h('div', { class: 'acciones' },
        h('a', { class: 'boton chico', href: `https://wa.me/${numero}`, target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
        h('a', { class: 'boton secundario chico', href: `tel:${s.telefono}` }, 'Llamar'),
        s.correo ? h('a', { class: 'boton secundario chico', href: `mailto:${s.correo}` }, 'Correo') : null),
      h('dl', { class: 'datos' },
        h('dt', {}, 'Teléfono'), h('dd', {}, telefono(s.telefono)),
        h('dt', {}, 'Correo'), h('dd', {}, s.correo ?? '—'),
        h('dt', {}, 'Prefiere'), h('dd', {}, nombreDe(c.contacto, s.contacto_preferido)))),
    h('section', { class: 'bloque', 'aria-label': 'Solicitud' },
      h('dl', { class: 'datos' },
        h('dt', {}, 'Para'), h('dd', {}, nombreDe(c.paraQuien, s.para_quien), s.edad != null ? ` · ${s.edad} años` : ''),
        h('dt', {}, 'Servicio'), h('dd', {}, nombreDe(c.servicios, s.servicio_id)),
        h('dt', {}, 'Modalidad'), h('dd', {}, nombreDe(c.modalidades, s.modalidad)),
        h('dt', {}, 'Días'), h('dd', {}, s.preferencia_dias.map((d) => nombreDe(c.dias, d)).join(', ') || 'Sin preferencia'),
        h('dt', {}, 'Horario'), h('dd', {}, s.preferencia_franjas.map((x) => { const o = c.franjas.find((f) => f.id === x); return o ? `${o.nombre} (${o.horas})` : x; }).join(', ') || 'Sin preferencia'),
        h('dt', {}, 'Recibida'), h('dd', {}, fechaLarga(s.creada_en)),
        h('dt', {}, 'Llegó por'), h('dd', {}, ORIGENES[s.origen] ?? s.origen))),
    h('section', { class: 'bloque', 'aria-labelledby': 'cambiar' },
      h('h3', { id: 'cambiar', class: 'etiqueta' }, 'Cambiar estado'),
      bloqueado ? h('p', { class: 'suave chico-texto' }, 'Esta solicitud está cerrada. Solo administración puede reabrirla.') : null,
      h('div', { class: 'estados-botones' }, botonesEstado),
      mensajeEstado),
    h('section', { class: 'bloque', 'aria-labelledby': 'hist' },
      h('h3', { id: 'hist', class: 'etiqueta' }, 'Historial'),
      h('ol', { class: 'historial' }, s.historial.map((x) => h('li', {},
        h('span', {}, x.estado_anterior ? `${nombreEstado(x.estado_anterior)} → ${nombreEstado(x.estado_nuevo)}` : 'Recibida desde la web'),
        h('small', {}, `${fechaLarga(x.creado_en)} · ${x.estado_anterior ? x.actor : 'formulario web'}`))))),
  ));
}

function cerrarPanelBoton() {
  const b = h('button', { class: 'boton secundario chico', type: 'button' }, 'Cerrar');
  b.addEventListener('click', () => panel.close());
  return b;
}
panel.addEventListener('click', (e) => { if (e.target === panel) panel.close(); });

// ---------------------------------------------------------------- Usuarios (administración)
function cajaEnlace(nombre, ruta) {
  const url = `${location.origin}${ruta}`;
  const campo = h('input', { readonly: true, value: url, 'aria-label': 'Enlace para crear contraseña' });
  const copiar = boton('Copiar enlace', async () => { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }, 'chico');
  const texto = `Hola ${nombre}, este es tu enlace para crear tu contraseña del Backoffice de MEYBI (vence en 48 horas y sirve una sola vez): ${url}`;
  return h('div', { class: 'aviso exito enlace-copiar' },
    h('p', {}, `Envía este enlace solo a ${nombre}. Sirve una vez y vence en 48 horas.`),
    campo,
    h('div', { class: 'acciones' }, copiar,
      h('a', { class: 'boton secundario chico', href: `https://wa.me/?text=${encodeURIComponent(texto)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Enviar por WhatsApp')));
}

async function vistaUsuarios(aviso) {
  const { usuarios } = await api('/api/usuarios');
  const mensaje = h('p', { class: 'aviso error', role: 'alert', hidden: true });
  const zonaEnlace = h('div', {}, aviso ?? null);

  const form = h('form', { class: 'formulario-linea bloque', novalidate: true },
    h('div', { class: 'campo' }, h('label', { for: 'u-nombre' }, 'Nombre'), h('input', { id: 'u-nombre', name: 'nombre', required: true, autocomplete: 'off' })),
    h('div', { class: 'campo' }, h('label', { for: 'u-correo' }, 'Correo'), h('input', { id: 'u-correo', name: 'correo', type: 'email', required: true, autocomplete: 'off' })),
    h('div', { class: 'campo' }, h('label', { for: 'u-rol' }, 'Rol'),
      h('select', { id: 'u-rol', name: 'rol' }, h('option', { value: 'recepcion' }, 'Recepción'), h('option', { value: 'administracion' }, 'Administración'))),
    h('button', { class: 'boton', type: 'submit' }, 'Crear usuario'),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    avisar(mensaje, '');
    await ocupado(form.querySelector('button'), async () => {
      try {
        const nombre = form.nombre.value.trim();
        const r = await api('/api/usuarios', { metodo: 'POST', cuerpo: { nombre, correo: form.correo.value, rol: form.rol.value } });
        await vistaUsuarios(r.enlace ? cajaEnlace(nombre, r.enlace) : null);
      } catch (err) { avisar(mensaje, err.message); }
    });
  });

  const cambiar = async (u, cambios) => {
    try {
      await api(`/api/usuarios/${encodeURIComponent(u.correo)}`, { metodo: 'PATCH', cuerpo: cambios });
      toast('Cambios guardados');
      await vistaUsuarios();
    } catch (err) { avisar(mensaje, err.message); }
  };

  const filas = usuarios.map((u) => {
    const selector = h('select', { 'aria-label': `Rol de ${u.nombre}`, disabled: !u.activo || u.correo === estado.yo.correo },
      ...Object.entries(ROLES).map(([id, n]) => h('option', { value: id, selected: u.rol === id }, n)));
    selector.addEventListener('change', () => cambiar(u, { rol: selector.value }));
    return h('tr', {},
      h('td', {}, h('strong', {}, u.nombre), h('br'), h('span', { class: 'suave' }, u.correo)),
      h('td', {}, selector),
      h('td', {}, u.activo ? (u.tiene_clave ? 'Activo' : 'Falta crear contraseña') : 'Desactivado'),
      h('td', {}, fecha(u.ultimo_ingreso)),
      h('td', {}, h('div', { class: 'acciones' },
        u.activo ? boton('Enlace de contraseña', async () => {
          try {
            const r = await api(`/api/usuarios/${encodeURIComponent(u.correo)}/enlace`, { metodo: 'POST' });
            zonaEnlace.replaceChildren(cajaEnlace(u.nombre, r.enlace));
            zonaEnlace.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch (err) { avisar(mensaje, err.message); }
        }, 'secundario chico') : null,
        u.correo === estado.yo.correo ? null
          : boton(u.activo ? 'Desactivar' : 'Activar', () => cambiar(u, { activo: !u.activo }), u.activo ? 'peligro chico' : 'secundario chico'))),
    );
  });

  vista.replaceChildren(
    h('div', { class: 'encabezado' }, h('div', {}, h('h1', {}, 'Usuarios'),
      h('p', {}, 'Crea la cuenta y envía el enlace a la persona: ella misma elige su contraseña. Nadie más la conoce.'))),
    form, mensaje, zonaEnlace,
    h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Persona'), h('th', {}, 'Rol'), h('th', {}, 'Estado'), h('th', {}, 'Último ingreso'), h('th', {}, 'Acciones'))),
      h('tbody', {}, filas))),
  );
}

// ---------------------------------------------------------------- Auditoría (administración)
async function vistaAuditoria(pagina = 1) {
  const d = await api(`/api/auditoria?pagina=${pagina}`);
  const describir = (f) => {
    if (f.accion === 'cambiar_estado') return `${nombreEstado(f.detalle.de)} → ${nombreEstado(f.detalle.a)}`;
    if (f.accion === 'crear_usuario') return `Rol: ${ROLES[f.detalle.rol] ?? f.detalle.rol}`;
    if (f.accion === 'actualizar_usuario') {
      const a = f.detalle.antes ?? {}; const b = f.detalle.despues ?? {};
      const cambios = [];
      if (a.rol !== b.rol) cambios.push(`Rol: ${ROLES[a.rol]} → ${ROLES[b.rol]}`);
      if (a.activo !== b.activo) cambios.push(b.activo ? 'Activado' : 'Desactivado');
      if (a.nombre !== b.nombre) cambios.push('Nombre cambiado');
      return cambios.join(' · ') || 'Sin cambios';
    }
    return '';
  };
  const paginas = Math.max(1, Math.ceil(d.total / d.porPagina));
  vista.replaceChildren(
    h('div', { class: 'encabezado' }, h('div', {}, h('h1', {}, 'Auditoría'),
      h('p', {}, 'Quién hizo qué y cuándo. Este registro no se puede editar ni borrar.'))),
    h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Fecha'), h('th', {}, 'Quién'), h('th', {}, 'Acción'), h('th', {}, 'Sobre'), h('th', {}, 'Detalle'))),
      h('tbody', {}, d.filas.map((f) => h('tr', {},
        h('td', {}, fechaLarga(f.creado_en)),
        h('td', {}, f.actor, h('br'), h('span', { class: 'suave' }, ROLES[f.rol] ?? '')),
        h('td', {}, ACCIONES[f.accion] ?? f.accion),
        h('td', { class: f.entidad === 'solicitud_cita' ? 'codigo' : '' }, f.entidad_id ?? ''),
        h('td', {}, describir(f))))))),
    h('div', { class: 'paginacion' }, h('span', {}, `${d.total} registros`),
      h('span', { class: 'acciones' },
        boton('Anterior', () => vistaAuditoria(pagina - 1), 'secundario chico', pagina <= 1),
        h('span', {}, `Página ${pagina} de ${paginas}`),
        boton('Siguiente', () => vistaAuditoria(pagina + 1), 'secundario chico', pagina >= paginas))),
  );
}

// ---------------------------------------------------------------- Mi cuenta
async function vistaCuenta() {
  const mensaje = h('p', { class: 'aviso error', role: 'alert', hidden: true });
  const form = h('form', { class: 'bloque', novalidate: true },
    h('h2', {}, 'Cambiar contraseña'),
    h('input', { type: 'email', name: 'correo', value: estado.yo.correo, autocomplete: 'username', hidden: true }),
    h('div', { class: 'campo' }, h('label', { for: 'actual' }, 'Contraseña actual'), h('input', { id: 'actual', name: 'actual', type: 'password', autocomplete: 'current-password', required: true })),
    h('div', { class: 'campo' }, h('label', { for: 'nueva' }, 'Contraseña nueva'), h('input', { id: 'nueva', name: 'nueva', type: 'password', autocomplete: 'new-password', minlength: 12, required: true }),
      h('p', { class: 'ayuda' }, 'Mínimo 12 caracteres. Al cambiarla se cierran tus sesiones en otros equipos.')),
    mensaje,
    h('div', {}, h('button', { class: 'boton', type: 'submit' }, 'Guardar')),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    avisar(mensaje, '');
    await ocupado(form.querySelector('button[type=submit]'), async () => {
      try {
        await api('/api/mi-clave', { metodo: 'POST', cuerpo: { actual: form.actual.value, nueva: form.nueva.value } });
        form.reset();
        avisar(mensaje, 'Contraseña actualizada.', 'exito');
      } catch (err) { avisar(mensaje, err.message); }
    });
  });
  vista.replaceChildren(
    h('div', { class: 'encabezado' }, h('div', {}, h('h1', {}, 'Mi cuenta'),
      h('p', {}, `${estado.yo.nombre} · ${estado.yo.correo} · ${ROLES[estado.yo.rol]}`))),
    h('div', { class: 'tabla-envoltura' }, form),
  );
}

iniciar().catch((e) => vista.replaceChildren(h('p', { class: 'aviso error' }, e.message)));
