import type { Metadata } from 'next'
import Link from 'next/link'
import { NuevaClave } from '@/components/recuperar'
// El enlace lleva una clave de un solo uso: no debe viajar en la cabecera Referer.
export const metadata: Metadata = { title: 'Elegir contraseña', referrer: 'no-referrer' }
export default async function Restablecer({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams
  return <><h1 className="text-3xl font-bold">Elige otra contraseña</h1>{typeof token === 'string' && token ? <NuevaClave token={token} /> : <p className="mt-4">Al enlace le falta una parte. <Link href="/recuperar" className="enlace">Pide otro</Link>.</p>}</>
}
