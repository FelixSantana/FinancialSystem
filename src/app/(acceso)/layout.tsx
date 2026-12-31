import { redirect } from 'next/navigation'
import { Logo } from '@/components/logo'
import { sesion } from '@/server/auth'

export default async function Acceso({ children }: { children: React.ReactNode }) {
  if (await sesion()) redirect('/inicio')
  return (
    <div className="grid min-h-dvh md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col justify-between gap-8 bg-marino p-6 text-white md:p-12"><Logo />
        <p className="hidden max-w-sm text-3xl font-semibold leading-tight text-balance md:block">Lo que tienes, lo que debes y lo que viene, sin mezclarlo.</p><span className="hidden md:block" /></div>
      <main className="mx-auto w-full max-w-md self-center px-6 py-12">{children}</main>
    </div>
  )
}
