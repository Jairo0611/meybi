import { api, avisar, ocupado } from './comun.js';

const form = document.getElementById('formulario');
const mensaje = document.getElementById('mensaje');

api('/api/alta-inicial').then((r) => { document.getElementById('alta').hidden = !r.disponible; }).catch(() => {});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  avisar(mensaje, '');
  const boton = form.querySelector('button');
  await ocupado(boton, async () => {
    try {
      await api('/api/ingreso', { metodo: 'POST', cuerpo: { correo: form.correo.value, clave: form.clave.value } });
      location.href = '/';
    } catch (error) {
      form.clave.value = '';
      avisar(mensaje, error.message);
      form.clave.focus();
    }
  });
});
