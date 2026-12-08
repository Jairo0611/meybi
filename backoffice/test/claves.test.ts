import { describe, expect, it } from 'vitest';
import { hashClave, problemaConClave, verificarClave, tokenAleatorio } from '../src/claves';

const PIMIENTA = 'p'.repeat(40);

describe('contraseñas', () => {
  it('verifica la correcta y rechaza otras', async () => {
    const h = await hashClave('una frase bastante larga', PIMIENTA);
    expect(h).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(await verificarClave('una frase bastante larga', h, PIMIENTA)).toBe(true);
    expect(await verificarClave('una frase bastante largo', h, PIMIENTA)).toBe(false);
    // Con otra pimienta (por ejemplo, alguien que solo robó la base) no sirve.
    expect(await verificarClave('una frase bastante larga', h, 'x'.repeat(40))).toBe(false);
  });

  it('dos hashes de la misma contraseña son distintos (sal propia)', async () => {
    expect(await hashClave('otra frase larga 2026', PIMIENTA)).not.toBe(await hashClave('otra frase larga 2026', PIMIENTA));
  });

  it('sin hash guardado nunca verifica', async () => {
    expect(await verificarClave('lo que sea', null, PIMIENTA)).toBe(false);
  });

  it('rechaza contraseñas débiles', () => {
    expect(problemaConClave('corta', 'ana@x.pe')).toMatch(/12/);
    expect(problemaConClave('meybi2026segura', 'ana@x.pe')).toBeTruthy();
    expect(problemaConClave('rosarioperez12345', 'rosarioperez@x.pe')).toMatch(/correo/);
    expect(problemaConClave('aaaaaaaaaaaaaa', 'ana@x.pe')).toBeTruthy();
    expect(problemaConClave('cafe con pan en la mañana', 'ana@x.pe')).toBeNull();
  });

  it('tokens de 43 caracteres url-safe', () => {
    const t = tokenAleatorio();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenAleatorio()).not.toBe(t);
  });
});
