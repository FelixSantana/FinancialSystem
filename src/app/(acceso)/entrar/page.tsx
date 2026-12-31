import { connection } from 'next/server'
import { FormularioAcceso } from '@/components/formulario-acceso'
import { correoActivo } from '@/server/correo'
export const metadata = { title: 'Entrar' }
export default async function Entrar({ searchParams }: { searchParams: Promise<{ confirmado?: string; eliminada?: string; error?: string }> }) {
  await connection()
  const { confirmado, eliminada, error } = await searchParams
  const aviso = error ? 'El enlace venció o no es válido. Entra con tu contraseña y podrás pedir otro.' : confirmado ? 'Correo confirmado. Ya puedes entrar.' : eliminada ? 'Tu cuenta y todos tus datos se eliminaron.' : undefined
  return <><h1 className="text-3xl font-bold">Entra a tus finanzas</h1><FormularioAcceso modo="entrar" recuperar={correoActivo()} aviso={aviso} /></>
}
