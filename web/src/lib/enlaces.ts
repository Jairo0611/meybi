import { contacto, sede } from '../content/meybi';

export const enlaceTelefono = `tel:${contacto.telefono}`;
export const enlaceWhatsapp = `https://wa.me/${contacto.whatsapp}?text=${encodeURIComponent(contacto.mensajeWhatsapp)}`;
export const enlaceMapa = sede.mapa;
export const direccionCompleta = `${sede.direccion}, ${sede.distrito} ${sede.codigoPostal}, ${sede.ciudad}`;

/** Secciones de la página de inicio, en orden. Un solo lugar para el menú y los anclas. */
export const navegacion = [
  { id: 'servicios', texto: 'Servicios' },
  { id: 'primera-consulta', texto: 'Primera consulta' },
  { id: 'equipo', texto: 'Equipo' },
  { id: 'preguntas', texto: 'Preguntas' },
  { id: 'visitanos', texto: 'Visítanos' },
];
