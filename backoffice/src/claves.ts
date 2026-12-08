/**
 * Contraseñas y tokens con WebCrypto (disponible en Workers, sin dependencias).
 *
 * - Contraseñas: PBKDF2-SHA256, 100 000 iteraciones (máximo que admite Workers), sal aleatoria de 16 bytes
 *   por usuario y "pimienta" (secreto del Worker) mezclada con HMAC. Formato guardado:
 *   pbkdf2-sha256$100000$<sal>$<hash>
 * - Tokens de sesión y de enlaces: 32 bytes aleatorios; en la base solo se guarda su SHA-256.
 */

export const ITERACIONES = 100_000;
const enc = new TextEncoder();

const aBase64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const deBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aHex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const aBase64Url = (b: Uint8Array) => aBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function conPimienta(clave: string, pimienta: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', enc.encode(pimienta), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(clave.normalize('NFKC'))));
}

async function derivar(clave: string, sal: Uint8Array, iteraciones: number, pimienta: string): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', await conPimienta(clave, pimienta), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, base, 256);
  return new Uint8Array(bits);
}

export async function hashClave(clave: string, pimienta: string): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const h = await derivar(clave, sal, ITERACIONES, pimienta);
  return `pbkdf2-sha256$${ITERACIONES}$${aBase64(sal)}$${aBase64(h)}`;
}

/** Comparación en tiempo constante. */
function iguales(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** Hash ficticio para que un correo inexistente tarde lo mismo que uno real. */
const FICTICIO = `pbkdf2-sha256$${ITERACIONES}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function verificarClave(clave: string, guardado: string | null, pimienta: string): Promise<boolean> {
  const [alg, it, sal, hash] = (guardado ?? FICTICIO).split('$');
  if (alg !== 'pbkdf2-sha256' || !sal || !hash) return false;
  const iteraciones = Number(it);
  if (!Number.isInteger(iteraciones) || iteraciones < 10_000 || iteraciones > ITERACIONES) return false;
  const calculado = await derivar(clave, deBase64(sal), iteraciones, pimienta);
  return iguales(calculado, deBase64(hash)) && guardado !== null;
}

export function tokenAleatorio(): string {
  return aBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Hex(texto: string): Promise<string> {
  return aHex(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
}

export async function huellaIp(ip: string | null, sal: string | undefined): Promise<string | null> {
  if (!ip || !sal) return null;
  return sha256Hex(`${sal}:${ip}`);
}

/** Contraseñas demasiado comunes o relacionadas con el centro. */
const PROHIBIDAS = ['meybi', 'psicolog', 'contrasena', 'contraseña', 'password', '123456', 'qwerty', 'abc123', 'recepcion', 'admin'];

/** Devuelve un mensaje si la contraseña es débil, o null si sirve. */
export function problemaConClave(clave: string, correo: string): string | null {
  if (clave.length < 12) return 'Usa al menos 12 caracteres. Una frase de varias palabras es fácil de recordar y segura.';
  if (clave.length > 128) return 'Usa como máximo 128 caracteres.';
  const baja = clave.toLowerCase();
  const usuario = correo.split('@')[0].toLowerCase();
  if (usuario.length >= 4 && baja.includes(usuario)) return 'No uses tu correo dentro de la contraseña.';
  if (PROHIBIDAS.some((p) => baja.includes(p))) return 'Esa contraseña es muy fácil de adivinar. Prueba otra frase.';
  if (new Set(baja).size < 5) return 'Usa más variedad de letras o números.';
  return null;
}
