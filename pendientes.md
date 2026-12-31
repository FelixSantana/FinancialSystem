# Pendientes

## Abrir el registro a cualquier persona

El código ya está listo y probado; se enciende con `OPEN_REGISTRATION`. Falta poder enviar correos a cualquiera, para confirmar que cada dirección es de quien se registra. Mientras tanto solo se registran los correos de `ALLOWED_EMAILS`.

- [ ] Tener un dominio propio, por ejemplo comprado en Vercel o en cualquier registrador.
- [ ] Crear una cuenta en [Resend](https://resend.com/signup), añadir el dominio en [resend.com/domains](https://resend.com/domains) y copiar los registros DNS que pide hasta que salga verificado.
- [ ] Crear una clave en [resend.com/api-keys](https://resend.com/api-keys): nombre `finanzas-pro`, permiso **Sending access**. Se muestra una sola vez.
- [ ] En las [variables de Vercel](https://vercel.com/synaptic-tech/finanzas-pro/settings/environment-variables), solo para **Production**. No escribir la clave en este archivo, en el código ni en un chat.
  - `RESEND_API_KEY`: la clave
  - `EMAIL_FROM`: `Finanzas Pro <no-responder@TU-DOMINIO>`
  - `OPEN_REGISTRATION`: `true`
- [ ] Volver a publicar y probar un registro con otro correo.

Al encenderlo, las cuentas creadas antes también tendrán que confirmar su correo la próxima vez que entren.

Esto activa además la recuperación de contraseña. Para activar solo eso, sin dominio, basta `RESEND_API_KEY` con una cuenta de Resend creada con el mismo correo con el que entras a Finanzas Pro.

## Antes de anunciarlo a desconocidos

- [ ] Permitir que cada persona elimine su cuenta y todos sus datos.
- [ ] Publicar términos de uso y política de privacidad.
- [ ] Revisar los planes: la base gratuita admite 1 GB entre todos (cada cuenta puede usar hasta 50 MB en comprobantes) y Resend limita los correos por día. El plan gratuito de Vercel es solo para uso personal, no comercial.
