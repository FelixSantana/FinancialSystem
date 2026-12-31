import Link from 'next/link'
import { formatoDinero } from '@/lib/dinero'
import { finDeMes, formatoFecha, hoyEn } from '@/lib/fechas'
import { listarCuentas } from '@/modules/cuentas/servicio'
import { resumenFinanciero } from '@/modules/resumen/servicio'
import { exigirUsuario } from '@/server/auth'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Inicio' }

export default async function Inicio() {
  const usuario = await exigirUsuario()
  const corte = finDeMes(hoyEn())
  const { resumen, cuentas } = await conUsuario(usuario.id, async (tx) => ({ resumen: await resumenFinanciero(tx, corte), cuentas: await listarCuentas(tx) }))

  if (!cuentas.length) return (
    <section className="panel max-w-xl p-7"><h1 className="text-2xl font-bold">Empieza por tu primera cuenta</h1><p className="mt-2 text-tenue">Registra tu efectivo o un banco con el saldo que tiene hoy. A partir de ahí se calcula todo lo demás.</p><Link href="/cuentas" className="boton mt-6">Registrar una cuenta</Link></section>
  )
  return (
    <div className="grid gap-7">
      <h1 className="text-2xl font-bold">Tu dinero hoy</h1>
      {resumen.map((r) => (
        <section key={r.currency} aria-label={`Resumen en ${r.currency}`} className="panel grid overflow-hidden lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="bg-marino p-6 text-white"><h2 className="font-medium">Disponible</h2><p className="mt-1 text-3xl font-bold tabular-nums xl:text-4xl">{formatoDinero(r.available, r.currency)}</p><p className="mt-3 text-sm text-[#c9d6ee]">Lo que queda después de apartar metas y pagos pendientes hasta el {formatoFecha(corte)}.</p></div>
          <dl className="grid gap-x-8 gap-y-4 p-6 sm:grid-cols-2">
            {([['Saldo en cuentas', r.book], ['Comprometido', r.committed], ['Apartado en metas', r.reserved], ['Proyectado a fin de mes', r.projected]] as const).map(([t, v]) => <div key={t}><dt className="text-tenue">{t}</dt><dd className="text-xl font-semibold tabular-nums">{formatoDinero(v, r.currency)}</dd></div>)}
          </dl>
        </section>
      ))}
      <section className="panel p-6"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">Cuentas</h2><Link href="/cuentas" className="font-semibold text-azul underline-offset-4 hover:underline">Administrar</Link></div>
        <ul className="mt-3 divide-y divide-borde">{cuentas.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-x-4 py-3"><span className="min-w-0 break-words">{c.name}</span><b className="tabular-nums">{formatoDinero(c.currentBalance, c.currency)}</b></li>)}</ul></section>
    </div>
  )
}
