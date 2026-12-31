import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { Logo } from '@/components/logo'
import { responsable, VIGENCIA } from '@/server/legal'

export default async function Legal({ children }: { children: React.ReactNode }) {
  await connection()
  if (!responsable()) notFound()
  return <div className="min-h-dvh"><header className="bg-marino text-white"><div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-6 py-4"><Link href="/"><Logo /></Link>
    <nav aria-label="Textos legales" className="flex gap-5"><Link href="/terminos" className="underline underline-offset-4">Términos</Link><Link href="/privacidad" className="underline underline-offset-4">Privacidad</Link></nav></div></header>
    <main className="mx-auto max-w-3xl px-6 py-10 leading-relaxed [&_a]:break-words [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">{children}<p className="border-t border-borde pt-4 text-sm text-tenue">Vigente desde el {VIGENCIA}.</p></main></div>
}
