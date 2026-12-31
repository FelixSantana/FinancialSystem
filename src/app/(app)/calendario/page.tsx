import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Info, Repeat } from 'lucide-react'
import Link from 'next/link'
import { claveEvento, DetalleEvento, enlaceEvento, estadoEvento } from '@/components/compromisos'
import { Registrar } from '@/components/registrar'
import { formatoDinero } from '@/lib/dinero'
import { esFecha, finDeMes, formatoFecha, inicioDeMes, sumarDias, sumarMeses } from '@/lib/fechas'
import { eventos, type Evento } from '@/modules/calendario/servicio'
import { horizonte } from '@/modules/programaciones/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Calendario financiero' }

const VISTAS = { mes: 'Mes', semana: 'Semana', dia: 'Día' } as const
type Vista = keyof typeof VISTAS
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
const lunes = (f: string) => sumarDias(f, -((new Date(f + 'T00:00:00Z').getUTCDay() + 6) % 7))
const texto = (f: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-DO', { ...o, timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'))
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

// El color nunca va solo: el icono indica la dirección y el borde discontinuo, lo programado.
const color = (m: Evento) => m.status === 'pending' ? 'border-transparent bg-pendiente-suave text-pendiente-texto' : m.kind === 'income' ? 'border-ingreso text-ingreso-texto' : m.kind === 'expense' ? 'border-gasto text-gasto-texto' : 'border-azul text-enlace'
const punto = (m: Evento) => m.status === 'pending' ? 'bg-[#f2a600]' : m.kind === 'income' ? 'bg-ingreso' : m.kind === 'expense' ? 'bg-gasto' : 'bg-azul'
const Icono = ({ m }: { m: Evento }) => { const I = m.kind === 'income' ? ArrowDownLeft : m.kind === 'expense' ? ArrowUpRight : Info; return <I size={14} aria-hidden className="shrink-0" /> }
const Ficha = ({ m, hoy }: { m: Evento; hoy: string }) => <Link href={enlaceEvento(m)} title={`${m.description}, ${m.signedAmount && `${formatoDinero(m.signedAmount, m.currency)}, `}${estadoEvento(m, hoy)}`} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-sm hover:underline ${m.status === 'scheduled' ? 'border-dashed' : ''} ${color(m)}`}><Icono m={m} /><span className="truncate">{m.description}</span><span className="sr-only">, {estadoEvento(m, hoy)}</span></Link>

export default async function Calendario({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy } = await contexto(), sp = await searchParams
  const fecha = typeof sp.fecha === 'string' && esFecha(sp.fecha) && sp.fecha > '2000-01-01' && sp.fecha < '2100-01-01' ? sp.fecha : hoy, vista: Vista = typeof sp.vista === 'string' && sp.vista in VISTAS ? (sp.vista as Vista) : 'mes'
  const desde = vista === 'mes' ? lunes(inicioDeMes(fecha)) : vista === 'semana' ? lunes(fecha) : fecha, hasta = vista === 'mes' ? sumarDias(lunes(finDeMes(fecha)), 6) : vista === 'semana' ? sumarDias(desde, 6) : fecha
  const lista = await conUsuario(usuario.id, (tx) => eventos(tx, desde, hasta)), porDia = new Map<string, Evento[]>()
  for (const e of lista) porDia.set(e.occurredOn, [...(porDia.get(e.occurredOn) ?? []), e])
  const dias: string[] = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d)
  const url = (f: string, v: Vista = vista) => `/calendario?vista=${v}&fecha=${f}`, mover = (n: number) => url(vista === 'mes' ? sumarMeses(inicioDeMes(fecha), n) : sumarDias(fecha, n * (vista === 'semana' ? 7 : 1)))
  const titulo = vista === 'mes' ? mayuscula(texto(fecha, { month: 'long', year: 'numeric' })) : vista === 'semana' ? `Del ${formatoFecha(desde)} al ${formatoFecha(hasta)}` : mayuscula(texto(fecha, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
  const delDia = porDia.get(fecha) ?? [], limite = horizonte(hoy), flecha = 'grid size-11 place-items-center rounded-lg border border-control hover:bg-suave'
  const nombreDia = (d: string) => `${mayuscula(texto(d, { weekday: 'long', day: 'numeric', month: 'long' }))}${d === hoy ? ', hoy' : ''}: ${porDia.get(d)?.length ?? 0} movimientos`
  const panel = <section aria-label="Movimientos del día" className="panel p-5"><h2 className="text-lg font-bold">{mayuscula(texto(fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    {delDia.length ? <ul className="divide-y divide-borde">{delDia.map((m) => <li key={claveEvento(m)}><DetalleEvento m={m} hoy={hoy} /></li>)}</ul> : <p className="mt-2 text-tenue">No hay nada en este día.</p>}
    <div className="mt-4 flex flex-wrap gap-3"><Registrar key={fecha} catalogo={catalogo} hoy={hoy} fecha={fecha} />{fecha >= hoy && <Link href={`/programaciones/nueva?fecha=${fecha}`} className="boton-2"><Repeat size={18} aria-hidden />Programar desde este día</Link>}</div></section>
  return (
    <div className="grid gap-5"><h1 className="text-2xl font-bold">Calendario financiero</h1>
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><Link href={mover(-1)} aria-label="Anterior" className={flecha}><ChevronLeft size={20} aria-hidden /></Link><Link href={mover(1)} aria-label="Siguiente" className={flecha}><ChevronRight size={20} aria-hidden /></Link><Link href={url(hoy)} className="boton-2">Hoy</Link><p aria-live="polite" className="ml-1 text-lg font-semibold">{titulo}</p></div>
        <nav aria-label="Vista" className="flex gap-1 rounded-lg bg-suave p-1">{(Object.keys(VISTAS) as Vista[]).map((v) => <Link key={v} href={url(fecha, v)} aria-current={v === vista ? 'true' : undefined} className={`grid h-11 place-items-center rounded-md px-4 font-semibold ${v === vista ? 'bg-superficie shadow-sm' : 'text-tenue'}`}>{VISTAS[v]}</Link>)}</nav></div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-tenue">{[['Ingresos', 'bg-ingreso'], ['Gastos', 'bg-gasto'], ['Pendientes', 'bg-[#f2a600]'], ['Informativos', 'bg-azul']].map(([t, c]) => <li key={t} className="flex items-center gap-2"><span className={`size-3 rounded-sm ${c}`} />{t}</li>)}<li className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm border border-dashed border-control" />Programados</li></ul>
      {hasta > limite && <p className="rounded-lg bg-suave px-4 py-3">Las programaciones están calculadas hasta el {formatoFecha(limite)}. Después de esa fecha todavía no aparecen.</p>}
      {vista === 'dia' ? <div className="max-w-2xl">{panel}</div> : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label={titulo} className="panel overflow-hidden">
          <div aria-hidden className={`grid-cols-7 border-b border-borde text-center text-sm font-medium text-tenue ${vista === 'semana' ? 'hidden md:grid' : 'grid'}`}>{DIAS.map((d) => <span key={d} className="py-2">{d}</span>)}</div>
          <ol className={vista === 'semana' ? 'divide-y divide-borde md:grid md:grid-cols-7 md:divide-x md:divide-y-0' : 'grid grid-cols-7'}>{dias.map((d, i) => { const l = porDia.get(d) ?? [], fuera = vista === 'mes' && d.slice(0, 7) !== fecha.slice(0, 7), max = vista === 'semana' ? l.length : 3
            return <li key={d} className={`relative min-w-0 ${d === fecha ? 'bg-suave' : ''} ${vista === 'mes' ? `min-h-16 p-1 md:min-h-28 ${i % 7 ? 'border-l' : ''} ${i > 6 ? 'border-t' : ''} border-borde` : 'p-2 md:min-h-72'}`}>
              <Link href={url(d)} scroll={false} aria-label={nombreDia(d)} aria-current={d === fecha ? 'date' : undefined} className={`flex items-center gap-2 rounded-md ${vista === 'mes' ? 'after:absolute after:inset-0 md:after:hidden' : ''}`}><span className={`grid size-8 place-items-center rounded-full text-sm tabular-nums ${d === hoy ? 'bg-azul font-bold text-white' : fuera ? 'text-tenue' : 'font-medium'}`}>{Number(d.slice(8))}</span>{vista === 'semana' && <span className="font-medium md:hidden">{mayuscula(texto(d, { weekday: 'long' }))}</span>}</Link>
              {vista === 'mes' && <span aria-hidden className="flex flex-wrap gap-0.5 px-1 md:hidden">{l.slice(0, 4).map((m, j) => <span key={j} className={`size-2 rounded-full ${punto(m)}`} />)}</span>}
              <ul className={`mt-1 grid gap-1 ${vista === 'mes' ? 'max-md:hidden' : ''}`}>{l.slice(0, max).map((m) => <li key={claveEvento(m)} className="min-w-0"><Ficha m={m} hoy={hoy} /></li>)}{l.length > max && <li><Link href={url(d)} scroll={false} className="px-1.5 text-sm font-semibold text-enlace hover:underline">{l.length - max} más</Link></li>}</ul></li> })}</ol></section>
        {panel}</div>}
    </div>
  )
}
