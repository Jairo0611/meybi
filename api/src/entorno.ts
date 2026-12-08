/** Variables y secretos del Worker. Los secretos se cargan con `wrangler secret put` o en el panel de Cloudflare. */
export interface Entorno {
  ASSETS: Fetcher;
  /** Límite de frecuencia por IP (binding de Cloudflare). Opcional: si no existe, se usa solo el límite en base de datos. */
  LIMITE_SOLICITUDES?: RateLimit;

  // ---- Variables públicas (wrangler.jsonc → vars) ----
  /** Hosts de producción separados por coma. Cualquier otro host (vistas previas, local) usa la base de desarrollo. */
  HOSTS_PRODUCCION: string;
  /** Orígenes extra permitidos para CORS (por ejemplo http://localhost:4321 en local). Separados por coma. */
  ORIGENES_EXTRA?: string;
  /** Clave pública de Turnstile para producción. */
  TURNSTILE_SITE_KEY?: string;
  /** Máximo de solicitudes por IP en 24 h (por defecto 5). */
  LIMITE_DIARIO_IP?: string;
  /** "si" para incluir nombre y teléfono en el aviso al administrador. Por defecto solo código, servicio y modalidad. */
  AVISO_CON_CONTACTO?: string;

  // ---- Secretos ----
  DATABASE_URL?: string;
  DATABASE_URL_DEV?: string;
  TURNSTILE_SECRET?: string;
  /** Sal para la huella anónima de la IP. */
  IP_SALT?: string;
  RESEND_API_KEY?: string;
  AVISO_CORREO?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}
