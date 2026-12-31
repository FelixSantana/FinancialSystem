import { notFound } from 'next/navigation'
import { correoActivo } from '@/server/correo'
import { responsable } from '@/server/legal'

export const metadata = { title: 'Política de privacidad' }
// Describe lo que el código hace hoy. Si cambia lo que se guarda o quién lo procesa, cambia también este texto.
export default async function Privacidad() {
  const r = responsable()
  if (!r) notFound()
  const correo = <a className="enlace" href={`mailto:${r.correo}`}>{r.correo}</a>
  return <><h1 className="text-3xl font-bold">Política de privacidad</h1>
    <p>Finanzas Pro guarda la información que registras para que lleves tus finanzas. No la vendemos, no mostramos publicidad y no usamos herramientas de seguimiento.</p>
    <h2>Quién es responsable</h2><p>{r.nombre} es responsable de tus datos. Para cualquier pregunta o solicitud, escribe a {correo}.</p>
    <h2>Qué guardamos</h2><ul>
      <li><strong>Tu cuenta:</strong> nombre, correo y contraseña. La contraseña se guarda transformada, de manera que nadie puede leerla.</li>
      <li><strong>Tus finanzas:</strong> lo que registras tú, como cuentas, saldos, movimientos, tarjetas, deudas, presupuestos, metas, programaciones y los comprobantes que adjuntas.</li>
      <li><strong>Tus preferencias:</strong> moneda, zona horaria, tema y avisos.</li>
      <li><strong>Seguridad:</strong> la dirección de internet y el navegador desde los que entras, un registro de los cambios hechos en tu cuenta y el conteo de intentos de acceso.</li>
    </ul>
    <p>No nos conectamos a tu banco. No escribas claves bancarias, códigos de seguridad ni números completos de tarjeta: la aplicación no los necesita.</p>
    <h2>Para qué la usamos</h2><p>Para mostrarte tus cuentas, calcular tus reportes y avisos, y proteger tu acceso. No la usamos para nada más. La base para hacerlo es tu consentimiento al crear la cuenta, y puedes retirarlo eliminándola.</p>
    <h2>Quién puede verla</h2><ul>
      <li><strong>Otros usuarios:</strong> no. Cada cuenta está separada de las demás.</li>
      <li><strong>Quien administra la aplicación:</strong> tiene acceso técnico a la base de datos y podría ver lo que contiene. Solo lo hará para resolver un problema, atender una solicitud tuya o cumplir una obligación legal.</li>
      <li><strong>Los proveedores que la hacen funcionar:</strong> Vercel, que aloja la aplicación, y Neon, que aloja la base de datos{correoActivo() && ', y Resend, que envía los correos'}. Procesan la información por encargo nuestro y según sus propias condiciones.</li>
      <li><strong>Las autoridades:</strong> solo cuando la ley nos obligue.</li>
    </ul>
    <h2>Dónde se guarda</h2><p>En servidores en Estados Unidos. Al crear tu cuenta aceptas que tu información se guarde allí.</p>
    <h2>Cómo la protegemos</h2><p>La conexión está cifrada, la base de datos impide que una cuenta lea lo de otra y reemplazar tus datos o eliminar la cuenta exige tu contraseña. Ningún sistema es infalible: si ocurre un incidente que afecte tus datos, te lo comunicaremos en cuanto lo sepamos.</p>
    <p>La copia de seguridad que descargas no está cifrada. Desde que la descargas, protegerla depende de ti.</p>
    <h2>Cuánto tiempo la conservamos</h2><p>Mientras tengas tu cuenta. Al eliminarla, en Configuración, tu información se borra enseguida de la aplicación. Puede permanecer un tiempo limitado en las copias de recuperación y en los registros técnicos de los proveedores, hasta que vencen.</p>
    <h2>Cookies</h2><p>Usamos solo las necesarias para mantener tu sesión abierta. No hay cookies de publicidad ni de análisis.</p>
    <h2>Tus derechos</h2><p>Puedes consultar, corregir, descargar y eliminar tu información desde la propia aplicación. También puedes ejercer tus derechos de acceso, rectificación, cancelación y oposición, reconocidos en la Ley 172-13 de la República Dominicana, escribiendo a {correo}. Para protegerte, comprobaremos que la cuenta es tuya antes de atender la solicitud.</p>
    <h2>Menores de edad</h2><p>Finanzas Pro es para mayores de 18 años.</p>
    <h2>Cambios</h2><p>Si cambiamos esta política, publicaremos aquí la versión nueva con su fecha. Si el cambio es importante, lo anunciaremos dentro de la aplicación antes de aplicarlo.</p>
  </>
}
