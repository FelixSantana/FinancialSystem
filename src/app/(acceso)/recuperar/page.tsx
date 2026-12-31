import { connection } from 'next/server'
import Link from 'next/link'
import { PedirEnlace } from '@/components/recuperar'
import { correoActivo } from '@/server/correo'
export const metadata = { title: 'Recuperar contraseña' }
export default async function Recuperar() {
  await connection()
  return <><h1 className="text-3xl font-bold">Recupera tu contraseña</h1>{correoActivo() ? <PedirEnlace /> : <><p className="mt-4 text-tenue">Esta instalación no tiene configurado el envío de correos, así que no puede mandarte un enlace.</p><Link href="/entrar" className="enlace mt-4 inline-block">Volver a entrar</Link></>}</>
}
