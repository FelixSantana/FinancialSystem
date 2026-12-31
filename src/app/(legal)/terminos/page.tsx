import Link from 'next/link'
import { notFound } from 'next/navigation'
import { correoActivo } from '@/server/correo'
import { responsable } from '@/server/legal'

export const metadata = { title: 'Términos de uso' }
export default async function Terminos() {
  const r = responsable()
  if (!r) notFound()
  return <><h1 className="text-3xl font-bold">Términos de uso</h1>
    <p>Estos términos son el acuerdo entre tú y {r.nombre}, responsable de Finanzas Pro. Al crear una cuenta los aceptas. Si no estás de acuerdo, no la crees.</p>
    <h2>Qué es Finanzas Pro</h2><p>Una herramienta para registrar y organizar tus finanzas personales. No es un banco, no guarda ni mueve dinero, no se conecta a tus cuentas bancarias y no da asesoría financiera, fiscal, contable ni legal.</p>
    <h2>Tu cuenta</h2><ul>
      <li>Debes tener al menos 18 años y usar un correo que sea tuyo.</li>
      <li>Eres responsable de tu contraseña y de lo que se haga con ella. No la compartas.</li>
      {!correoActivo() && <li><strong>Por ahora no se puede recuperar una contraseña olvidada.</strong> Guárdala en un lugar seguro: si la pierdes, podrías perder el acceso a tu información.</li>}
      <li>Puedes eliminar tu cuenta cuando quieras, en Configuración. No se puede deshacer.</li>
    </ul>
    <h2>Tu información</h2><p>Lo que registras es tuyo. Nos permites guardarlo y procesarlo solo para que la aplicación funcione, como explica la <Link className="enlace" href="/privacidad">Política de privacidad</Link>.</p>
    <p>Los resultados dependen de lo que tú registres. Las proyecciones, los intereses y las fechas de pago son estimaciones: antes de decidir o pagar, compruébalos con tu banco o acreedor.</p>
    <h2>Uso permitido</h2><p>Usa la aplicación para tus propias finanzas. No está permitido:</p><ul>
      <li>intentar entrar en cuentas ajenas o saltarse las medidas de seguridad;</li><li>registrar a otra persona o usar su correo sin su permiso;</li><li>subir archivos ilegales o dañinos;</li><li>crear cuentas en masa o sobrecargar el servicio.</li></ul>
    <p>Podemos suspender o cerrar una cuenta que incumpla estas reglas. Salvo que haya un riesgo de seguridad o lo impida la ley, te daremos antes la oportunidad de descargar tu información.</p>
    <h2>Disponibilidad</h2><p>El servicio se ofrece como está. Puede tener errores, interrumpirse o cambiar. Descarga copias de seguridad con regularidad, en Configuración. Si algún día cerramos el servicio, avisaremos con tiempo razonable para que descargues tu información.</p>
    <h2>Responsabilidad</h2><p>En la medida en que la ley lo permita, no respondemos por pérdidas derivadas de datos mal registrados, pagos olvidados, decisiones tomadas con las estimaciones de la aplicación, interrupciones del servicio o pérdida de tu contraseña. Nada de esto limita los derechos que la ley no permite limitar.</p>
    <h2>Cambios</h2><p>Si cambiamos estos términos, publicaremos aquí la versión nueva con su fecha. Si el cambio es importante, lo anunciaremos dentro de la aplicación antes de aplicarlo. Si no lo aceptas, puedes eliminar tu cuenta.</p>
    <h2>Ley aplicable</h2><p>Estos términos se rigen por las leyes de la República Dominicana.</p>
    <h2>Contacto</h2><p>Escribe a <a className="enlace" href={`mailto:${r.correo}`}>{r.correo}</a>.</p>
  </>
}
