/**
 * Cliente mínimo de Firestore por REST, para usar desde el Worker con una cuenta de servicio de Google.
 *
 * El navegador NUNCA habla con Firebase: el Worker firma un JWT con la clave privada de la cuenta de
 * servicio (WebCrypto, RS256), lo cambia por un token de acceso de Google y llama a la API REST.
 * Las cuentas de servicio no pasan por las reglas de seguridad, así que las reglas de Firestore pueden
 * cerrarse por completo para los navegadores sin afectar al Backoffice.
 */

export interface CuentaServicio {
  project_id: string;
  client_email: string;
  private_key: string;
  private_key_id?: string;
}

/** Valores tal como los guarda Firestore. */
type Valor =
  | { stringValue: string }
  | { doubleValue: number }
  | { integerValue: string }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { mapValue: { fields?: Record<string, Valor> } }
  | { arrayValue: { values?: Valor[] } };

export type Documento = Record<string, unknown> & { id: string };

export interface ClienteFirestore {
  consultarIgual(coleccion: string, campo: string, valor: string): Promise<Documento[]>;
  leer(coleccion: string, id: string): Promise<Documento | null>;
  crear(coleccion: string, datos: Record<string, unknown>): Promise<string>;
  borrar(coleccion: string, id: string): Promise<void>;
  listarTodo(coleccion: string): Promise<Documento[]>;
}

export function leerCuentaServicio(json: string | undefined): CuentaServicio | null {
  if (!json) return null;
  try {
    const c = JSON.parse(json) as Partial<CuentaServicio> & { type?: string };
    if (c.type && c.type !== 'service_account') return null;
    if (!c.project_id || !c.client_email || !c.private_key?.includes('PRIVATE KEY')) return null;
    return c as CuentaServicio;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Conversión de valores

export function aValor(v: unknown): Valor {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'bigint') return { integerValue: v.toString() };
  // Los números van como double, igual que los montos con decimales de la caja original.
  if (typeof v === 'number') return { doubleValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } };
  if (typeof v === 'object' && v && 'entero' in v) return { integerValue: String((v as { entero: number }).entero) };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } };
  throw new Error('Tipo no admitido');
}

/** Marca un número para guardarlo como entero de Firestore (integerValue). */
export const entero = (n: number) => ({ entero: Math.trunc(n) });

export function deValor(v: Valor): unknown {
  if ('stringValue' in v) return v.stringValue;
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(deValor);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, deValor(x)]));
  return null;
}

function aDocumento(d: { name: string; fields?: Record<string, Valor> }): Documento {
  const id = decodeURIComponent(d.name.split('/').pop() ?? '');
  return { ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, deValor(v)])), id };
}

// ---------------------------------------------------------------- Token de acceso de Google

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b;
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function importarClavePrivada(pem: string): Promise<CryptoKey> {
  const cuerpo = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(cuerpo), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

/** JWT firmado para el flujo "JWT bearer" de Google (cuentas de servicio). */
export async function firmarJwtGoogle(cuenta: CuentaServicio, ahoraSeg: number, alcance: string): Promise<string> {
  const cabecera = { alg: 'RS256', typ: 'JWT', ...(cuenta.private_key_id ? { kid: cuenta.private_key_id } : {}) };
  const carga = { iss: cuenta.client_email, scope: alcance, aud: 'https://oauth2.googleapis.com/token', iat: ahoraSeg, exp: ahoraSeg + 3600 };
  const sinFirma = `${b64url(JSON.stringify(cabecera))}.${b64url(JSON.stringify(carga))}`;
  const clave = await importarClavePrivada(cuenta.private_key);
  const firma = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', clave, new TextEncoder().encode(sinFirma)));
  return `${sinFirma}.${b64url(firma)}`;
}

const ALCANCE = 'https://www.googleapis.com/auth/datastore';
let tokenEnCache: { correo: string; token: string; vence: number } | null = null;

async function tokenDeAcceso(cuenta: CuentaServicio, fetcher: typeof fetch): Promise<string> {
  const ahora = Date.now();
  if (tokenEnCache && tokenEnCache.correo === cuenta.client_email && tokenEnCache.vence > ahora + 60_000) return tokenEnCache.token;
  const assertion = await firmarJwtGoogle(cuenta, Math.floor(ahora / 1000), ALCANCE);
  const r = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new ErrorFirestore(`Google rechazó la cuenta de servicio (HTTP ${r.status}).`, r.status);
  const d = (await r.json()) as { access_token: string; expires_in: number };
  tokenEnCache = { correo: cuenta.client_email, token: d.access_token, vence: ahora + d.expires_in * 1000 };
  return d.access_token;
}

export class ErrorFirestore extends Error {
  constructor(mensaje: string, readonly estado: number) { super(mensaje); }
}

// ---------------------------------------------------------------- Cliente REST

export function clienteFirestore(cuenta: CuentaServicio, fetcher: typeof fetch = fetch): ClienteFirestore {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cuenta.project_id)}/databases/(default)/documents`;
  const ruta = (coleccion: string, id?: string) => `${base}/${encodeURIComponent(coleccion)}${id ? `/${encodeURIComponent(id)}` : ''}`;

  async function pedir(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await tokenDeAcceso(cuenta, fetcher);
    const r = await fetcher(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    if (!r.ok && r.status !== 404) {
      throw new ErrorFirestore(`Firestore respondió HTTP ${r.status}.`, r.status);
    }
    return r;
  }

  return {
    async consultarIgual(coleccion, campo, valor) {
      const r = await pedir(`${base}:runQuery`, {
        method: 'POST',
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: coleccion }],
            where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: { stringValue: valor } } },
          },
        }),
      });
      const filas = (await r.json()) as { document?: { name: string; fields?: Record<string, Valor> } }[];
      return filas.filter((f) => f.document).map((f) => aDocumento(f.document!));
    },

    async leer(coleccion, id) {
      const r = await pedir(ruta(coleccion, id));
      if (r.status === 404) return null;
      return aDocumento((await r.json()) as { name: string; fields?: Record<string, Valor> });
    },

    async crear(coleccion, datos) {
      const r = await pedir(ruta(coleccion), {
        method: 'POST',
        body: JSON.stringify({ fields: Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, aValor(v)])) }),
      });
      if (r.status === 404) throw new ErrorFirestore('No se encontró la base de Firestore.', 404);
      const d = (await r.json()) as { name: string };
      return decodeURIComponent(d.name.split('/').pop() ?? '');
    },

    async borrar(coleccion, id) {
      // currentDocument.exists=true: si ya no existe, Firestore responde error en lugar de "borrar" nada.
      const r = await pedir(`${ruta(coleccion, id)}?currentDocument.exists=true`, { method: 'DELETE' });
      if (r.status === 404) throw new ErrorFirestore('Ese movimiento ya no existe.', 404);
    },

    async listarTodo(coleccion) {
      const salida: Documento[] = [];
      let pagina = '';
      for (let i = 0; i < 200; i++) {
        const r = await pedir(`${ruta(coleccion)}?pageSize=300${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`);
        const d = (await r.json()) as { documents?: { name: string; fields?: Record<string, Valor> }[]; nextPageToken?: string };
        salida.push(...(d.documents ?? []).map(aDocumento));
        if (!d.nextPageToken) break;
        pagina = d.nextPageToken;
      }
      return salida;
    },
  };
}
