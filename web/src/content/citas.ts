/**
 * MÓDULO DE SOLICITUD DE CITAS — OPCIONES CONFIGURABLES
 * =====================================================
 * Lo usan a la vez el formulario de la web (web/) y la API (api/), así que lo que se
 * cambie aquí se valida igual en los dos lados.
 *
 * Reglas del módulo (indicación de Jairo, 7 dic 2026):
 * - Solo datos para contactar y agendar. NUNCA motivo de consulta, diagnóstico ni texto libre.
 * - Consentimiento con casilla sin marcar.
 * - Lo marcado como `porConfirmar` es una propuesta del equipo de desarrollo que MEYBI debe revisar.
 */
import { servicios } from './meybi';

/** Interruptor general. En `false` la web vuelve a mostrar solo WhatsApp y teléfono. */
export const formularioActivo = true;

/**
 * Versión del texto de privacidad que la persona acepta. Se guarda con cada solicitud.
 * Cambiarla cada vez que cambie el texto de /privacidad.
 */
export const versionPolitica = '2026-12-07';

export const servicioPorDefinir = { id: 'por-definir', nombre: 'Aún no lo sé, quiero orientación' } as const;

/** Servicios que se pueden elegir: los mismos de la web, más "aún no lo sé". */
export const opcionesServicio = [
  ...servicios.map((s) => ({ id: s.id, nombre: s.nombre })),
  servicioPorDefinir,
];

export const opcionesModalidad = [
  { id: 'presencial', nombre: 'Presencial, en la sede' },
  { id: 'virtual', nombre: 'Virtual, en línea' },
] as const;

/** Fines de semana: mismo horario, con S/ 5 adicionales (confirmado por Jairo). */
export const opcionesDias = [
  { id: 'lunes-viernes', nombre: 'Lunes a viernes' },
  { id: 'fin-de-semana', nombre: 'Sábado o domingo', nota: 'S/ 5 adicionales' },
] as const;

/**
 * Franjas dentro del horario de 9:00 a 20:00. Las horas de corte son una propuesta del
 * equipo de desarrollo (Jairo no las fijó): se pueden cambiar aquí sin tocar la base de datos.
 */
export const opcionesFranja = [
  { id: 'manana', nombre: 'Mañana', horas: '9:00 a 13:00' },
  { id: 'tarde', nombre: 'Tarde', horas: '13:00 a 17:00' },
  { id: 'noche', nombre: 'Noche', horas: '17:00 a 20:00' },
] as const;

/** Para quién es la cita (confirmado por Jairo). La edad es opcional. */
export const opcionesParaQuien = [
  { id: 'para-mi', nombre: 'Para mí' },
  { id: 'hijo-hija', nombre: 'Para mi hijo o hija' },
  { id: 'pareja', nombre: 'En pareja' },
  { id: 'familia', nombre: 'En familia' },
] as const;

/** Edad de la persona que se atenderá (opcional). MEYBI atiende desde los 3 años. */
export const edad = { minima: 3, maxima: 110 };

export const opcionesContacto = [
  { id: 'whatsapp', nombre: 'WhatsApp' },
  { id: 'llamada', nombre: 'Llamada' },
  { id: 'correo', nombre: 'Correo' },
] as const;

/** Origen de la visita (QR de recepción, tarjetas, volantes) o la web directa. */
export const opcionesOrigen = ['web', 'recepcion', 'tarjetas', 'volantes'] as const;

/** Textos del formulario. */
export const textosCita = {
  titulo: 'Solicita tu cita',
  bajada:
    'Déjanos tus datos y te escribimos para acordar el día y la hora. No te pedimos el motivo de consulta: eso lo conversamos con calma en la primera sesión.',
  exito: 'Recibimos tu solicitud',
  exitoTexto: 'Te contactaremos por el medio que elegiste para confirmar el horario.',
  noDisponible:
    'Por ahora no podemos recibir solicitudes en línea. Escríbenos por WhatsApp o llámanos y te atendemos enseguida.',
};
