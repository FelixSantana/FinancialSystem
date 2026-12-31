# Pendientes

## Activar la recuperación de contraseña por correo

Hasta terminar esto, una contraseña olvidada no se puede restablecer desde la aplicación.

- [ ] Crear una cuenta en [Resend](https://resend.com/signup) con **el mismo correo con el que entras a Finanzas Pro** y confirmarla. Sin dominio propio, Resend no entrega a ningún otro.
- [ ] Crear una clave en [resend.com/api-keys](https://resend.com/api-keys): nombre `finanzas-pro`, permiso **Sending access**. Se muestra una sola vez.
- [ ] Guardarla en las [variables de Vercel](https://vercel.com/synaptic-tech/finanzas-pro/settings/environment-variables) como `RESEND_API_KEY`, solo para **Production**. No escribirla en este archivo, en el código ni en un chat.
- [ ] Volver a publicar la aplicación para que tome la clave.
- [ ] Comprobar que aparece "Olvidé mi contraseña" en la página de entrada, pedir un enlace y confirmar que llega.
