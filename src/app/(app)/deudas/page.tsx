import Decimal from 'decimal.js'
import Link from 'next/link'
import { Barra, Dato } from '@/components/barra'
import { NuevaDeuda } from '@/components/deudas'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { listarDeudas, type Deuda } from '@/modules/deudas/servicio'
import { listarTarjetas } from '@/modules/tarjetas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Deudas' }

export default async function Deudas() {
  const { usuario, catalogo, hoy } = await contexto(), { deudas, tarjetas } = await conUsuario(usuario.id, async (tx) => ({ deudas: await listarDeudas(tx), tarjetas: (await listarTarjetas(tx)).filter((t) => Number(t.usado) > 0) }))
  const vivas = deudas.filter((d) => d.status === 'active'), pagadas = deudas.filter((d) => d.status !== 'active'), monedas = [...new Set([...deudas, ...tarjetas].map((x) => x.currency))].sort()
  const suma = (l: string[]) => l.reduce((a, x) => a.plus(x), new Decimal(0)).toFixed(2)
  const lista = (l: Deuda[]) => <ul className="panel divide-y divide-borde">{l.map((d) => { const m = (v: string) => formatoDinero(v, d.currency); return <li key={d.id}><Link href={`/deudas/${d.id}`} className="block p-5 hover:bg-suave"><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4"><span className="font-semibold break-words">{d.name}</span><span className="text-right font-bold tabular-nums">{m(d.pendiente)}</span><span className="text-sm text-tenue">{d.creditor}</span>
    <span className="text-right text-sm">{d.status === 'paid' ? <span className="text-ingreso-texto">Pagada</span> : d.proximoPago ? <span className={d.proximoPago < hoy ? 'text-gasto-texto' : 'text-tenue'}>{d.proximoPago < hoy ? 'Atrasada desde el' : d.cuota ? 'Próxima cuota' : 'Vence el'} {formatoFecha(d.proximoPago)}{d.cuota && `, ${m(d.proximaCuota!)}`}</span> : <span className="text-tenue">Sin próxima fecha</span>}</span></div><div className="mt-3"><Barra valor={d.avance} etiqueta={`Avance de pago de ${d.name}`} tono="ingreso" /></div><p className="mt-1.5 text-sm text-tenue">{d.avance}% pagado de {m(d.original)}</p></Link></li> })}</ul>
  return <div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Deudas</h1><NuevaDeuda catalogo={catalogo} hoy={hoy} /></div>
    {monedas.map((c) => { const p = suma(deudas.filter((d) => d.currency === c).map((d) => d.pendiente)), t = suma(tarjetas.filter((x) => x.currency === c).map((x) => x.usado)), m = (v: string) => formatoDinero(v, c); return <section key={c} aria-label={`Resumen en ${c}`} className="panel p-5"><dl className="grid grid-cols-2 gap-5 lg:grid-cols-4"><Dato t="Total adeudado" fuerte>{m(suma([p, t]))}</Dato><Dato t="En préstamos" fuerte>{m(p)}</Dato><Dato t="En tarjetas" fuerte>{m(t)}</Dato><Dato t="Pagado a préstamos" fuerte>{m(suma(deudas.filter((d) => d.currency === c).flatMap((d) => [d.capitalPagado, d.interesPagado])))}</Dato></dl></section> })}
    <section><h2 className="mb-3 text-lg font-bold">Préstamos y otras deudas</h2>{vivas.length ? lista(vivas) : <p className="panel p-6 text-tenue">No tienes préstamos activos. Al registrar uno, sus cuotas aparecen solas en el calendario y en los avisos: no hace falta programarlas aparte.</p>}</section>
    {tarjetas.length > 0 && <section><h2 className="mb-3 text-lg font-bold">Tarjetas con balance</h2><ul className="panel divide-y divide-borde">{tarjetas.map((t) => <li key={t.id}><Link href={`/tarjetas/${t.id}`} className="flex flex-wrap items-center justify-between gap-x-4 p-5 hover:bg-suave"><span className="font-semibold break-words">{t.name}</span><span className="font-bold tabular-nums">{formatoDinero(t.usado, t.currency)}</span></Link></li>)}</ul></section>}
    {pagadas.length > 0 && <section><h2 className="mb-3 text-lg font-bold">Pagadas</h2>{lista(pagadas)}</section>}</div>
}
