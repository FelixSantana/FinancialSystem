import Decimal from 'decimal.js'
import Link from 'next/link'
import { Barra, Dato } from '@/components/barra'
import { AccionesPresupuesto, NuevoPresupuesto } from '@/components/presupuestos'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { PERIODOS_PRESUPUESTO } from '@/modules/presupuestos/esquema'
import { listarPresupuestos } from '@/modules/presupuestos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Presupuestos' }

export default async function Presupuestos() {
  const { usuario, catalogo, hoy } = await contexto(), lista = await conUsuario(usuario.id, listarPresupuestos)
  // El total solo suma los mensuales: mezclar períodos distintos no diría nada útil.
  const mes = lista.filter((b) => b.activo && b.period === 'monthly'), suma = (l: string[]) => l.reduce((a, x) => a.plus(x), new Decimal(0))
  return <div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Presupuestos</h1><NuevoPresupuesto catalogo={catalogo} /></div>
    {[...new Set(mes.map((b) => b.currency))].map((c) => { const l = mes.filter((b) => b.currency === c), total = suma(l.map((b) => b.importe)), gastado = suma(l.map((b) => b.gastado)), uso = gastado.times(100).div(total).toFixed(1), m = (v: Decimal) => formatoDinero(v.toFixed(2), c)
      return <section key={c} className="panel p-5"><h2 className="font-medium text-tenue">Presupuestos de este mes{c !== 'DOP' && ` en ${c}`}</h2><dl className="mt-3 mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4"><Dato t="Establecido" fuerte>{m(total)}</Dato><Dato t="Gastado" fuerte>{m(gastado)}</Dato><Dato t={total.lt(gastado) ? 'Excedido' : 'Restante'} fuerte>{m(total.minus(gastado).abs())}</Dato><Dato t="Utilizado" fuerte>{uso}%</Dato></dl><Barra valor={uso} etiqueta="Uso total del mes" tono="limite" /></section> })}
    {lista.length ? <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{lista.map((b) => { const m = (v: string) => formatoDinero(v, b.currency), pasado = b.restante.startsWith('-'); return <li key={b.id} className="panel p-5">
      <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 text-lg font-bold break-words"><Link href={`/gastos?categoria=${b.categoryId}&desde=${b.desde}&hasta=${b.hasta}`} className="hover:underline">{b.categoria}</Link></h2><span className="text-xl font-bold tabular-nums">{b.uso}%</span></div>
      <p className="mb-3 text-sm text-tenue">{b.period === 'custom' ? `Del ${formatoFecha(b.desde)} al ${formatoFecha(b.hasta)}` : PERIODOS_PRESUPUESTO[b.period]}{!b.activo ? ', en pausa' : !b.vigente ? (b.desde > hoy ? ', aún no empieza' : ', terminado') : ''}</p><Barra valor={b.uso} etiqueta={`Uso del presupuesto de ${b.categoria}`} tono="limite" />
      <dl className="mt-4 grid grid-cols-2 gap-3"><Dato t="Gastado">{m(b.gastado)}</Dato><Dato t="Presupuesto">{m(b.importe)}</Dato><Dato t={pasado ? 'Te pasaste por' : 'Restante'}><span className={pasado ? 'text-gasto-texto' : ''}>{m(b.restante.replace('-', ''))}</span></Dato>{Number(b.porPagar) > 0 && <Dato t="Pendiente de pagar">{m(b.porPagar)}</Dato>}</dl><AccionesPresupuesto b={b} catalogo={catalogo} /></li> })}</ul>
      : <p className="panel p-6 text-tenue">Pon un límite a una categoría y verás cuánto llevas gastado y cuánto te queda. Recibirás un aviso al acercarte.</p>}</div>
}
