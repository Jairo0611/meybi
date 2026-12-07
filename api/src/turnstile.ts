/** Claves de prueba oficiales de Cloudflare: siempre aprueban. Solo se usan fuera de producción. */
export const TURNSTILE_PRUEBA = {
  siteKey: '1x00000000000000000000AA',
  secret: '1x0000000000000000000000000000000AA',
};

const URL_VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Verifica el token de Turnstile en el servidor. Nunca se confía en lo que diga el navegador. */
export async function verificarTurnstile(
  token: string,
  secret: string,
  ip: string | null,
  hostEsperado: string | null,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const cuerpo = new FormData();
  cuerpo.append('secret', secret);
  cuerpo.append('response', token);
  if (ip) cuerpo.append('remoteip', ip);
  try {
    const r = await fetcher(URL_VERIFICAR, { method: 'POST', body: cuerpo });
    if (!r.ok) return false;
    const datos = (await r.json()) as { success?: boolean; hostname?: string };
    if (!datos.success) return false;
    // Con claves reales, el token debe venir del mismo sitio. Las de prueba devuelven "example.com".
    if (hostEsperado && secret !== TURNSTILE_PRUEBA.secret && datos.hostname && datos.hostname !== hostEsperado) return false;
    return true;
  } catch {
    return false;
  }
}
