/**
 * CONTENIDO INSTITUCIONAL DE MEYBI — ÚNICO ARCHIVO A EDITAR
 * ==========================================================
 * Todo el texto y los datos del sitio salen de aquí. Para cambiar algo de la web,
 * se cambia este archivo y nada más.
 *
 * Reglas:
 * - `null` significa "dato que MEYBI todavía no entregó". La web muestra en su lugar
 *   un marcador visible ("Pendiente: …") para que nadie lo pase por alto.
 * - Lo marcado con `borrador: true` fue redactado por el equipo de desarrollo con
 *   autorización de Jairo y debe ser revisado por MEYBI.
 * - No inventar servicios, profesionales, precios, horarios ni direcciones.
 * - Por decisión de MEYBI (7 dic 2026) la web NO publica precios ni números de colegiatura.
 *
 * Fuente de los datos reales: respuestas de Jairo del 7 de diciembre de 2026.
 */

export type Pendiente = null;

export const sitio = {
  nombreCorto: 'MEYBI',
  nombre: 'Centro Psicológico MEYBI',
  /** Dirección pública. MEYBI aún no tiene dominio propio; mientras tanto se usa la gratuita de Cloudflare. */
  url: 'https://meybi.jairobruce-06.workers.dev',
  idioma: 'es-PE',
  descripcionSeo:
    'Centro Psicológico MEYBI en San Juan de Lurigancho, Lima. Terapia para niños desde 3 años, adolescentes, adultos, parejas y familias. Atención presencial y virtual.',
};

export const presentacion = {
  borrador: true,
  frase: 'Crecer empieza por dentro.',
  bajada:
    'Acompañamiento psicológico para niños desde los 3 años, adolescentes, adultos, parejas y familias. En nuestra sede de San Juan de Lurigancho o en línea.',
  /** Párrafo "quiénes somos". Historia y año de fundación: no entregados. */
  nosotros:
    'En MEYBI creemos que el cambio no se impone desde afuera: se cultiva. Por eso trabajamos sin prisa, con objetivos claros y con la familia cerca, porque lo que se aprende en consulta tiene que poder vivirse en casa.',
  historia: null as Pendiente,
};

export const contacto = {
  /** Mismo número para llamadas y WhatsApp (confirmado por Jairo). */
  telefono: '+51912509024',
  telefonoVisible: '912 509 024',
  whatsapp: '51912509024',
  mensajeWhatsapp: 'Hola, quisiera solicitar una cita en el Centro Psicológico MEYBI.',
  /** Confirmado por Jairo (7 dic 2026). También recibe los avisos de nuevas solicitudes de cita. */
  correo: 'mey0509sa@gmail.com',
  redes: [{ nombre: 'TikTok', usuario: '@centro.psicomeybi', url: 'https://www.tiktok.com/@centro.psicomeybi' }],
};

export const sede = {
  direccion: 'Pasaje 12 347',
  distrito: 'San Juan de Lurigancho',
  ciudad: 'Lima',
  codigoPostal: '15419',
  pais: 'PE',
  referencia: null as Pendiente,
  mapa: 'https://maps.app.goo.gl/1SwaPVvdeSVn3bBz9',
  resenas: 'https://maps.app.goo.gl/xzxbdZBnjQVffUUq8',
  accesibilidadLocal: null as Pendiente,
  modalidades: ['Presencial', 'Virtual'],
};

/**
 * Horario. Días: 0 = domingo … 6 = sábado. Horas en formato 24 h, hora de Lima.
 * Fines de semana: mismo horario con S/ 5 adicionales por sesión. Jairo pidió mostrarlo
 * en la web (7 dic 2026), como única excepción a la regla de no publicar precios.
 */
export const horario: {
  zona: string;
  dias: { dias: number[]; etiqueta: string; abre: string; cierra: string; nota?: string }[];
  feriados: Pendiente;
} = {
  zona: 'America/Lima',
  dias: [
    { dias: [1, 2, 3, 4, 5], etiqueta: 'Lunes a viernes', abre: '09:00', cierra: '20:00' },
    { dias: [6, 0], etiqueta: 'Sábado y domingo', abre: '09:00', cierra: '20:00', nota: 'S/ 5 adicionales por sesión' },
  ],
  feriados: null as Pendiente,
};

/** Punto de color de las hojas del logo; solo decorativo, nunca lleva texto encima. */
export type Hoja = 'amarillo' | 'naranja' | 'verde' | 'azul' | 'rosa' | 'violeta';

export const servicios: {
  id: string;
  nombre: string;
  hoja: Hoja;
  descripcion: string;
  borrador?: boolean;
}[] = [
  {
    // Los identificadores (id) son estables: los reutilizará el módulo de citas.
    id: 'terapia-individual',
    nombre: 'Terapia individual',
    hoja: 'verde',
    descripcion: 'Un espacio propio, a tu ritmo, para entender lo que te pasa y practicar otras formas de responder.',
    borrador: true,
  },
  {
    id: 'terapia-conductual',
    nombre: 'Terapia conductual',
    hoja: 'azul',
    descripcion: 'Trabajo sobre hábitos y conductas concretas, con metas que la familia también puede acompañar.',
    borrador: true,
  },
  {
    id: 'terapia-emocional',
    nombre: 'Terapia emocional',
    hoja: 'rosa',
    descripcion: 'Para reconocer, nombrar y regular lo que se siente, en niños, adolescentes y adultos.',
    borrador: true,
  },
  {
    id: 'atencion-concentracion',
    nombre: 'Atención y concentración',
    hoja: 'amarillo',
    descripcion: 'Estrategias para sostener la atención en el estudio y en el día a día.',
    borrador: true,
  },
  {
    id: 'terapia-pareja',
    nombre: 'Terapia de pareja',
    hoja: 'naranja',
    descripcion: 'Un lugar neutral para conversar lo difícil y acordar cómo seguir.',
    borrador: true,
  },
  {
    id: 'terapia-familiar',
    nombre: 'Terapia familiar',
    hoja: 'violeta',
    descripcion: 'Sesiones con la familia para mejorar la comunicación y la convivencia.',
    borrador: true,
  },
];

export const publico = {
  resumen: 'Niños desde los 3 años, adolescentes, adultos, parejas y familias.',
  entradas: [
    { titulo: 'Para mi hijo o hija', texto: 'Atendemos desde los 3 años, con orientación a la familia en cada sesión.' },
    { titulo: 'Para mí', texto: 'Terapia individual para adolescentes y adultos, presencial o en línea.' },
    { titulo: 'En pareja o en familia', texto: 'Sesiones conjuntas para conversar con ayuda profesional.' },
  ],
};

export const sesion = {
  duracionPaciente: 45,
  /** Incentivo confirmado por Jairo: el resto de la hora se dedica a orientar a la familia. */
  asesoriaFamiliar: 'Sesiones de 45 minutos con el paciente. El resto de la hora lo dedicamos a orientar a la familia, sin costo adicional.',
};

export const equipo: {
  id: string;
  nombre: string;
  especialidad: string | null;
  bio: string | null;
  foto: string | null;
}[] = [
  { id: 'meylin-salas', nombre: 'Meylin Nikcoll Salas Ayquipa', especialidad: null, bio: null, foto: null },
  { id: 'nelson-juape', nombre: 'Nelson Brian Juape Cueto', especialidad: null, bio: null, foto: null },
];

export const primeraConsulta = {
  pasos: [
    { titulo: 'Solicita tu cita', texto: 'Llena el formulario en línea o escríbenos por WhatsApp al 912 509 024. Te contamos opciones y horarios.' },
    { titulo: 'Agenda tu horario', texto: 'Elegimos juntos el día, la hora y si prefieres venir a la sede o conectarte en línea.' },
    { titulo: 'Primera sesión', texto: 'Presencial en San Juan de Lurigancho o virtual. Conversamos sobre lo que te trae y qué esperas.' },
    { titulo: 'Plan con la familia', texto: 'Cada sesión deja un tiempo para orientar a la familia y acordar los siguientes pasos.' },
  ],
  borrador: true,
};

export const preguntas: { pregunta: string; respuesta: string }[] = [
  { pregunta: '¿Desde qué edad atienden?', respuesta: 'Desde los 3 años en adelante, hasta adultos.' },
  { pregunta: '¿Atienden en línea?', respuesta: 'Sí. Puedes elegir sesiones presenciales en nuestra sede o virtuales.' },
  { pregunta: '¿Cuánto dura una sesión?', respuesta: '45 minutos con el paciente. El resto de la hora se dedica a orientar a la familia, sin costo adicional.' },
  { pregunta: '¿Cómo pido una cita?', respuesta: 'Llena el formulario de “Solicitar cita” y te escribimos para acordar el horario. También puedes escribirnos por WhatsApp o llamarnos al 912 509 024.' },
  { pregunta: '¿Atienden fines de semana?', respuesta: 'Sí, sábados y domingos de 9:00 a 20:00. Las sesiones de fin de semana tienen S/ 5 adicionales.' },
];

export const crisis = {
  /** Línea pública del MINSA. Confirmar con MEYBI que quiere mostrarla. */
  texto: 'Si tú o alguien cercano está en peligro, llama a la Línea 113, opción 5 (salud mental, MINSA, gratuita) o acude a emergencias.',
  telefono: '113',
};

export const testimonios = {
  /**
   * Idea de Jairo (etapa futura): formulario para dejar un comentario que llegue por
   * correo al administrador, quien autoriza su publicación. Requiere backend.
   * Mientras tanto, la sección invita a dejar reseña en Google.
   */
  activos: false,
  lista: [] as { texto: string; autor: string }[],
};

export const fotos = {
  sede: null as Pendiente,
  consultorios: null as Pendiente,
};

/** Parámetros de origen para los QR (sin cookies): ?origen=recepcion | tarjetas | volantes */
export const origenesQr = ['recepcion', 'tarjetas', 'volantes'] as const;
