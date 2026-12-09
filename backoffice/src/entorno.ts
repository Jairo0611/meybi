/** Variables y secretos del Worker del Backoffice. */
export interface Entorno {
  ASSETS: Fetcher;
  /** Límite de frecuencia por IP para el ingreso (binding de Cloudflare). */
  LIMITE_INGRESO?: RateLimit;

  // ---- Variables públicas (wrangler.jsonc → vars) ----
  /** "produccion" usa DATABASE_URL; cualquier otro valor usa DATABASE_URL_DEV. */
  ENTORNO: string;

  // ---- Secretos (Worker meybi-backoffice → Settings → Variables and Secrets) ----
  DATABASE_URL?: string;
  DATABASE_URL_DEV?: string;
  /** "Pimienta": secreto que se mezcla con cada contraseña antes del hash. Mínimo 32 caracteres. NO cambiarlo. */
  CLAVE_PIMIENTA?: string;
  /** Código de un solo uso para crear la primera cuenta de administración (solo sirve si no hay usuarios). */
  CODIGO_ALTA_INICIAL?: string;
  /** JSON completo de la cuenta de servicio de Firebase (para la caja). */
  FIREBASE_CUENTA_SERVICIO?: string;
  /** Proyecto de Firebase esperado (variable pública): evita conectar por error a otro proyecto. */
  FIREBASE_PROYECTO?: string;
  /** Sal para la huella anónima de la IP en los intentos de ingreso. */
  IP_SALT?: string;
}
