import { api, avisar, ocupado } from './comun.js';

// El token llega después del # para que nunca viaje en la dirección al servidor ni quede en registros.
const token = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
const form = document.getElementById('formulario');
const mensaje = document.getElementById('mensaje');
const saludo = document.getElementById('saludo');

api('/api/enlace/consultar', { metodo: 'POST', cuerpo: { token } })
  .then((r) => {
    saludo.textContent = `Hola, ${r.nombre}. Vas a crear la contraseña de ${r.correo}.`;
    form.correo.value = r.correo;
    form.hidden = false;
    form.clave.focus();
  })
  .catch((e) => { saludo.textContent = ''; avisar(mensaje, e.message); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  avisar(mensaje, '');
  if (form.clave.value !== form.repetir.value) return avisar(mensaje, 'Las dos contraseñas no coinciden.');
  await ocupado(form.querySelector('button'), async () => {
    try {
      await api('/api/enlace/usar', { metodo: 'POST', cuerpo: { token, clave: form.clave.value } });
      form.hidden = true;
      saludo.textContent = '';
      avisar(mensaje, 'Listo. Ya puedes ingresar con tu correo y tu contraseña nueva.', 'exito');
      mensaje.append(' ', Object.assign(document.createElement('a'), { href: '/ingresar', textContent: 'Ir a ingresar' }));
    } catch (error) {
      avisar(mensaje, error.message);
    }
  });
});
