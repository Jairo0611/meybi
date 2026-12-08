# Datos pendientes de MEYBI

Todos se completan en `web/src/content/meybi.ts`. En la web aparecen como recuadros **"Pendiente"**.

## Se ven hoy en la web
- Biografía corta (60 a 80 palabras) y foto de **Meylin Nikcoll Salas Ayquipa**.
- Biografía corta y foto de **Nelson Brian Juape Cueto**.
- Especialidad o enfoque de cada profesional (hoy dice "Psicología").
- Referencia para llegar a la sede (por ejemplo, "a una cuadra de…").
- Texto de privacidad revisado por MEYBI.

## Redactados como borrador (revisar y aprobar)
- Frase principal "Crecer empieza por dentro." y párrafo de presentación.
- Descripciones de una línea de cada servicio.
- Los 4 pasos de "Cómo empezamos".
- Mostrar la Línea 113, opción 5 (MINSA) en el pie como ayuda en crisis.

## Mejoran la web, sin bloquearla
- Fotos reales de la fachada, recepción y consultorios (sin pacientes).
- Logo en vector (SVG). Hoy se usa el PNG con el fondo blanco quitado.
- Dominio propio (por ejemplo meybi.pe). Mientras tanto: `meybi.jairobruce-06.workers.dev`.
- Accesibilidad del local (piso, rampa, estacionamiento).
- Feriados.

## Decisiones tomadas
- Sábado y domingo: mismo horario (9:00 a 20:00) con S/ 5 adicionales; se muestra en la web (Jairo, 7 dic 2026).
- Correo de contacto: mey0509sa@gmail.com (también recibe los avisos de nuevas citas).
- No se publican precios ni números de colegiatura (indicación de Jairo, 7 dic 2026).
- Testimonios: por ahora se enlazan las reseñas de Google. El formulario que envía el comentario por
  correo al administrador para aprobarlo queda para una etapa con backend.

## Formulario de citas (etapa 2)
- Confirmar las horas de cada franja (hoy: mañana 9–13, tarde 13–17, noche 17–20).
- Crear cuentas y cargar secretos: ver [citas-puesta-en-marcha.md](citas-puesta-en-marcha.md).

## Backoffice (etapa 3)
- Crear el Worker `meybi-backoffice`, cargar sus secretos y crear las cuentas: ver
  [backoffice-puesta-en-marcha.md](backoffice-puesta-en-marcha.md).
- Decidir cómo se integra el módulo de caja (hoy en Firebase) como segundo módulo.
