import Link from 'next/link'
import { Barra, Dato } from '@/components/barra'
import { NuevaTarjeta } from '@/components/tarjetas'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { ESTADOS_CUENTA } from '@/modules/cuentas/esquema'
import { listarTarjetas } from '@/modules/tarjetas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Tarjetas de crédito' }

export default async function Tarjetas() {
  const { usuario, hoy } = await contexto(), lista = await conUsuario(usuario.id, listarTarjetas)
  return <div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Tarjetas de crédito</h1><NuevaTarjeta hoy={hoy} /></div>
    {lista.length ? <ul className="grid gap-5 lg:grid-cols-2">{lista.map((t) => { const m = (v: string) => formatoDinero(v, t.currency), debe = Number(t.porPagar) > 0; return <li key={t.id}><Link href={`/tarjetas/${t.id}`} className="panel block h-full p-5 hover:border-control">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-lg font-bold break-words">{t.name}</h2><p className="text-sm text-tenue">{[t.institution, t.status !== 'active' && ESTADOS_CUENTA[t.status]].filter(Boolean).join(', ')}</p></div><div className="shrink-0 text-right"><p className="text-sm text-tenue">Balance utilizado</p><p className="text-xl font-bold tabular-nums">{m(t.usado)}</p></div></div>
      <div className="mt-4 mb-1.5 flex justify-between gap-3 text-sm"><span className="text-tenue">{t.uso}% del límite</span><span className="text-tenue tabular-nums">{m(t.limite)}</span></div><Barra valor={t.uso} etiqueta={`Uso del límite de ${t.name}`} tono="limite" />
      <dl className="mt-4 grid grid-cols-2 gap-4"><Dato t="Crédito disponible">{m(t.disponible)}</Dato>{debe ? <Dato t={t.vence < hoy ? `Venció el ${formatoFecha(t.vence)}` : `A pagar antes del ${formatoFecha(t.vence)}`}><span className={t.vence < hoy ? 'text-gasto-texto' : 'text-pendiente-texto'}>{m(t.porPagar)}</span></Dato> : <Dato t="Próximo corte">{formatoFecha(t.proximoCorte)}</Dato>}</dl></Link></li> })}</ul>
      : <p className="panel p-6 text-tenue">Registra tu primera tarjeta para seguir su deuda, el corte y la fecha límite. Los consumos cuentan como gasto al hacerlos; pagar la tarjeta no los cuenta otra vez.</p>}</div>
}
