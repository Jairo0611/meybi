import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { crearSolicitud, generarCodigo, huellaIp, type FilaSolicitud, type Repositorio } from '../src/solicitudes';
import { normalizarTelefono } from '../src/esquema';
import { opcionesServicio } from '../../web/src/content/citas';

const valida = {
  nombre: 'María Pérez',
  telefono: '912 345 678',
  correo: '',
  contactoPreferido: 'whatsapp',
  paraQuien: 'hijo-hija',
  edad: '7',
  servicio: 'terapia-conductual',
  modalidad: 'presencial',
  dias: ['lunes-viernes'],
  franjas: ['tarde'],
  origen: 'recepcion',
  consentimiento: true,
  turnstileToken: 'token',
  sitioWeb: '',
};

function repoFalso(over: Partial<Repositorio> = {}) {
  const filas: FilaSolicitud[] = [];
  const repo: Repositorio = {
    contarPorIp: async () => 0,
    buscarPendientePorTelefono: async () => null,
    insertar: async (f) => (filas.push(f), true),
    ...over,
  };
  return { repo, filas };
}

const ctx = (repo: Repositorio, bot = true) => ({ repo, verificarBot: async () => bot, ipHash: 'abc', limiteDiarioIp: 5 });

describe('crearSolicitud', () => {
  it('guarda una solicitud válida con datos normalizados', async () => {
    const { repo, filas } = repoFalso();
    const r = await crearSolicitud(valida, ctx(repo));
    expect(r.estado).toBe(201);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ telefono: '+51912345678', correo: null, edad: 7, paraQuien: 'hijo-hija', origen: 'recepcion' });
    expect(r.cuerpo).toMatchObject({ ok: true, codigo: filas[0].codigo });
  });

  it('rechaza sin consentimiento y explica en español', async () => {
    const { repo, filas } = repoFalso();
    const r = await crearSolicitud({ ...valida, consentimiento: false }, ctx(repo));
    expect(r.estado).toBe(422);
    expect(filas).toHaveLength(0);
    if (!r.cuerpo.ok) expect(r.cuerpo.campos?.consentimiento).toMatch(/autorización/);
  });

  it('rechaza campos no previstos (no se aceptan datos clínicos)', async () => {
    const { repo } = repoFalso();
    const r = await crearSolicitud({ ...valida, motivo: 'ansiedad' }, ctx(repo));
    expect(r.estado).toBe(422);
  });

  it('valida opciones fuera de catálogo', async () => {
    const { repo } = repoFalso();
    const r = await crearSolicitud({ ...valida, servicio: 'hipnosis', franjas: ['madrugada'] }, ctx(repo));
    expect(r.estado).toBe(422);
    if (!r.cuerpo.ok) {
      expect(r.cuerpo.campos?.servicio).toBe('Elige un servicio.');
      expect(r.cuerpo.campos?.franjas).toBeDefined();
    }
  });

  it('exige correo si se elige contacto por correo', async () => {
    const { repo } = repoFalso();
    const r = await crearSolicitud({ ...valida, contactoPreferido: 'correo' }, ctx(repo));
    expect(r.estado).toBe(422);
    if (!r.cuerpo.ok) expect(r.cuerpo.campos?.correo).toMatch(/correo/);
  });

  it('acepta edad vacía y rechaza menores de 3 años', async () => {
    const { repo, filas } = repoFalso();
    expect((await crearSolicitud({ ...valida, edad: '' }, ctx(repo))).estado).toBe(201);
    expect(filas[0].edad).toBeNull();
    const r = await crearSolicitud({ ...valida, edad: 2 }, ctx(repo));
    expect(r.estado).toBe(422);
  });

  it('frena bots: Turnstile fallido no guarda', async () => {
    const { repo, filas } = repoFalso();
    const r = await crearSolicitud(valida, ctx(repo, false));
    expect(r.estado).toBe(403);
    expect(filas).toHaveLength(0);
  });

  it('frena bots: el campo trampa responde ok pero no guarda', async () => {
    const verificar = vi.fn(async () => true);
    const { repo, filas } = repoFalso();
    const r = await crearSolicitud({ ...valida, sitioWeb: 'http://spam' }, { ...ctx(repo), verificarBot: verificar });
    expect(r.estado).toBe(201);
    expect(filas).toHaveLength(0);
    expect(verificar).not.toHaveBeenCalled();
  });

  it('aplica el límite diario por IP', async () => {
    const { repo } = repoFalso({ contarPorIp: async () => 5 });
    expect((await crearSolicitud(valida, ctx(repo))).estado).toBe(429);
  });

  it('no duplica si el mismo teléfono ya tiene una solicitud nueva', async () => {
    const { repo, filas } = repoFalso({ buscarPendientePorTelefono: async () => 'ABC234' });
    const r = await crearSolicitud(valida, ctx(repo));
    expect(r).toMatchObject({ estado: 200, cuerpo: { ok: true, codigo: 'ABC234' } });
    expect(filas).toHaveLength(0);
  });

  it('reintenta si el código ya existía', async () => {
    let n = 0;
    const { repo } = repoFalso({ insertar: async () => ++n > 2 });
    expect((await crearSolicitud(valida, ctx(repo))).estado).toBe(201);
    expect(n).toBe(3);
  });
});

describe('utilidades', () => {
  it('normaliza teléfonos peruanos e internacionales', () => {
    expect(normalizarTelefono('912509024')).toBe('+51912509024');
    expect(normalizarTelefono('+51 912 509 024')).toBe('+51912509024');
    expect(normalizarTelefono('51-912-509-024')).toBe('+51912509024');
    expect(normalizarTelefono('+34 600 123 456')).toBe('+34600123456');
    expect(normalizarTelefono('12345')).toBeNull();
    expect(normalizarTelefono('012345678')).toBeNull();
  });

  it('genera códigos de 6 caracteres sin letras confusas', () => {
    for (let i = 0; i < 200; i++) expect(generarCodigo()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('la huella de IP no contiene la IP y depende de la sal', async () => {
    const a = await huellaIp('200.1.2.3', 'sal1');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(await huellaIp('200.1.2.3', 'sal2'));
    expect(await huellaIp('200.1.2.3', undefined)).toBeNull();
  });

  it('los servicios del formulario existen en la migración de la base de datos', () => {
    const sql = readFileSync(new URL('../../db/migraciones/0001_solicitudes_cita.sql', import.meta.url), 'utf8');
    for (const s of opcionesServicio) expect(sql).toContain(`'${s.id}'`);
  });
});
