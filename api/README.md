# api/ (reservado · etapas 2 y 4)

Backend futuro, único dueño de la base de datos PostgreSQL:

- `POST /solicitudes-cita`: recibe solicitudes del módulo self-service (datos mínimos, sin datos clínicos).
- Inicio de pago Izipay: el token de sesión se genera **solo en el servidor**.
- `POST /izipay/ipn`: recibe la notificación firmada de Izipay; un pago solo pasa a `pagado` con IPN verificado o consulta a la API de Izipay, nunca por lo que diga el navegador.

Los identificadores de servicio (`id` en `web/src/content/meybi.ts`) son estables y se reutilizarán aquí.
No implementar hasta que Jairo autorice la etapa 2.
