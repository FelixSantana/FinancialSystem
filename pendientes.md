# Pendientes

## Enviar correos

El registro está abierto y es directo. Hasta terminar esto, nadie comprueba que el correo sea de quien se registra, y una contraseña olvidada no se puede recuperar.

- [ ] Tener un dominio propio, por ejemplo comprado en Vercel o en cualquier registrador.
- [ ] Crear una cuenta en [Resend](https://resend.com/signup), añadir el dominio en [resend.com/domains](https://resend.com/domains) y copiar los registros DNS que pide hasta que salga verificado.
- [ ] Crear una clave en [resend.com/api-keys](https://resend.com/api-keys): nombre `finanzas-pro`, permiso **Sending access**. Se muestra una sola vez.
- [ ] Añadir en las [variables de Vercel](https://vercel.com/synaptic-tech/finanzas-pro/settings/environment-variables), solo para **Production**. No escribir la clave en este archivo, en el código ni en un chat.
  - `RESEND_API_KEY`: la clave
  - `EMAIL_FROM`: `Finanzas Pro <no-responder@TU-DOMINIO>`
- [ ] Volver a publicar y probar un registro y una recuperación de contraseña.

**No añadir `RESEND_API_KEY` sin el dominio verificado mientras el registro esté abierto:** se exigiría confirmar un correo que no llegaría, y nadie más que el dueño de la cuenta de Resend podría entrar. Al activarlo, las cuentas creadas antes también tendrán que confirmar su correo la próxima vez que entren.

## Antes de anunciarlo a desconocidos

- [ ] Definir `LEGAL_NAME` y `LEGAL_EMAIL` en Vercel para publicar los términos y la privacidad. Los textos ya están escritos en `src/app/(legal)`.
- [ ] Hacer que un abogado revise esos textos.
- [ ] Revisar los planes: la base gratuita admite 1 GB entre todos (cada cuenta puede usar hasta 50 MB en comprobantes) y Resend limita los correos por día. El plan gratuito de Vercel es solo para uso personal, no comercial.
