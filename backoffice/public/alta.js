import { api, avisar, ocupado } from './comun.js';

const form = document.getElementById('formulario');
const mensaje = document.getElementById('mensaje');

api('/api/alta-inicial').then((r) => {
  if (!r.disponible) {
    form.hidden = true;
    avisar(mensaje, 'La cuenta inicial ya existe o falta el código de alta en Cloudflare. Ingresa con tu correo y contraseña.', 'aviso');
    mensaje.append(' ', Object.assign(document.createElement('a'), { href: '/ingresar', textContent: 'Ir a ingresar' }));
  }
}).catch((e) => avisar(mensaje, e.message));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  avisar(mensaje, '');
  await ocupado(form.querySelector('button'), async () => {
    try {
      await api('/api/alta-inicial', { metodo: 'POST', cuerpo: {
        codigo: form.codigo.value, nombre: form.nombre.value, correo: form.correo.value, clave: form.clave.value,
      } });
      location.href = '/';
    } catch (error) {
      avisar(mensaje, error.message);
    }
  });
});
