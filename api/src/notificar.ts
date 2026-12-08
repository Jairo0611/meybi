import type { Entorno } from './entorno';

export interface Aviso {
  codigo: string;
  servicio: string;
  modalidad: string;
  nombre: string;
  telefono: string;
  esProduccion: boolean;
}

/**
 * Avisa al administrador de una solicitud nueva por los canales configurados (gratuitos):
 * - Correo con Resend (RESEND_API_KEY + AVISO_CORREO).
 * - Telegram (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID).
 * Si ninguno está configurado, no hace nada. Un fallo aquí nunca rompe la solicitud.
 * Por defecto el aviso NO incluye nombre ni teléfono (AVISO_CON_CONTACTO = "si" para incluirlos).
 */
export async function avisarAdministrador(env: Entorno, aviso: Aviso, fetcher: typeof fetch = fetch): Promise<void> {
  const conContacto = env.AVISO_CON_CONTACTO === 'si';
  const etiqueta = aviso.esProduccion ? '' : '[PRUEBA] ';
  const lineas = [
    `${etiqueta}Nueva solicitud de cita ${aviso.codigo}`,
    `Servicio: ${aviso.servicio}`,
    `Modalidad: ${aviso.modalidad}`,
    ...(conContacto ? [`Nombre: ${aviso.nombre}`, `Teléfono: ${aviso.telefono}`] : []),
    '',
    conContacto ? 'Contáctala pronto.' : 'Los datos de contacto están en la base de datos (tabla solicitud_cita).',
  ];
  const textoAviso = lineas.join('\n');
  const tareas: Promise<unknown>[] = [];

  if (env.RESEND_API_KEY && env.AVISO_CORREO) {
    tareas.push(
      fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'MEYBI web <onboarding@resend.dev>',
          to: [env.AVISO_CORREO],
          subject: `${etiqueta}Nueva solicitud de cita ${aviso.codigo}`,
          text: textoAviso,
        }),
      }),
    );
  }
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    tareas.push(
      fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: textoAviso }),
      }),
    );
  }

  const resultados = await Promise.allSettled(tareas);
  for (const r of resultados) {
    const fallo = r.status === 'rejected' ? String(r.reason) : (r.value as Response).ok ? null : `HTTP ${(r.value as Response).status}`;
    // Sin datos personales en los registros.
    if (fallo) console.warn(`Aviso de ${aviso.codigo} no enviado: ${fallo}`);
  }
}
