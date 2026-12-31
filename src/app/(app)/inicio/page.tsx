import Decimal from 'decimal.js'
import { TriangleAlert, ArrowDownLeft, ArrowUpRight, CreditCard, PiggyBank, Scale, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import Form from 'next/form'
import Link from 'next/link'
import { CargarDemo } from '@/components/configuracion'
import { GraficoCategorias, GraficoFlujo } from '@/components/graficos'
import { Barra } from '@/components/barra'
import { claveEvento, FilaCompromiso } from '@/components/compromisos'
import { Tabla } from '@/components/movimientos'
import { formatoDinero } from '@/lib/dinero'
import { esFecha, fechaCorta, finDeMes, formatoFecha, mesCorto, sumarDias } from '@/lib/fechas'
import { proximoFaltante } from '@/modules/proyeccion/servicio'
import { leerFiltros } from '@/modules/movimientos/esquema'
import { proximosCompromisos } from '@/modules/calendario/servicio'
import { listarMetas } from '@/modules/metas/servicio'
import { listarMovimientos } from '@/modules/movimientos/servicio'
import { flujo, gastosPorCategoria, granoDe, indicadores, PERIODOS, rangoDe, resumenFinanciero, type Indicador, type Periodo } from '@/modules/resumen/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Inicio' }

function Variacion({ i, contra, bajarEsBueno, prefijo = '' }: { i: Indicador; contra: string; bajarEsBueno?: boolean; prefijo?: string }) {
  if (i.variacion === null) return <p className="text-sm text-tenue">{prefijo}Sin datos anteriores para comparar</p>
  const v = i.variacion, Icono = v < 0 ? TrendingDown : TrendingUp
  return <p className="text-sm text-tenue">{prefijo}{v === 0 ? 'Igual' : <b className={`whitespace-nowrap font-semibold ${(v > 0) !== !!bajarEsBueno ? 'text-ingreso-texto' : 'text-gasto-texto'}`}><Icono size={16} aria-hidden className="mr-1 inline align-[-3px]" />{v > 0 ? '+' : ''}{v}%</b>} {contra}</p>
}

export default async function Inicio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy, perfil } = await contexto(), sp = await searchParams
  const uno = (k: string) => { const v = sp[k]; return typeof v === 'string' ? v : '' }
  if (!catalogo.cuentas.length) return (
    <section className="panel max-w-xl p-7"><h1 className="text-2xl font-bold">Empieza por tu primera cuenta</h1><p className="mt-2 text-tenue">Registra tu efectivo o un banco con el saldo que tiene hoy. A partir de ahí se calcula todo lo demás.</p><div className="mt-6 flex flex-wrap gap-3"><Link href="/cuentas" className="boton">Registrar una cuenta</Link><CargarDemo /></div></section>
  )
  const monedas = [...new Set(catalogo.cuentas.map((c) => c.currency))], moneda = monedas.includes(uno('moneda')) ? uno('moneda') : monedas.includes(perfil.baseCurrency) ? perfil.baseCurrency : monedas[0]!
  const d = uno('desde'), h = uno('hasta')
  // Tope de cinco años para que el gráfico siga siendo legible.
  const propio = esFecha(d) && esFecha(h) && d <= h && d >= sumarDias(h, -1827) ? { desde: d, hasta: h } : null
  const periodo: Periodo = Object.hasOwn(PERIODOS, uno('periodo')) ? (uno('periodo') as Periodo) : '30d', rango = propio ?? rangoDe(periodo, hoy), corte = finDeMes(hoy)
  const r = await conUsuario(usuario.id, async (tx) => ({
    k: await indicadores(tx, moneda, hoy), resumen: (await resumenFinanciero(tx, corte)).find((x) => x.currency === moneda),
    puntos: await flujo(tx, moneda, rango.desde, rango.hasta), cats: await gastosPorCategoria(tx, moneda, rango.desde, rango.hasta),
    metas: (await listarMetas(tx)).filter((g) => g.currency === moneda && (g.status === 'active' || g.status === 'achieved')).slice(0, 4),
    falta: await proximoFaltante(tx, moneda), proximos: await proximosCompromisos(tx, moneda, sumarDias(hoy, 30)), ultimos: (await listarMovimientos(tx, { ...leerFiltros({}), hasta: hoy }, 6)).filas,
  }))
  const grano = granoDe(rango.desde, rango.hasta), puntos = r.puntos.map((p) => ({ ...p, etiqueta: grano === 'month' ? mesCorto(p.inicio) : grano === 'week' ? `Sem. ${fechaCorta(p.inicio)}` : fechaCorta(p.inicio) }))
  const suma = (l: { total: string }[]) => l.reduce((a, x) => a.plus(x.total), new Decimal(0)).toFixed(2), total = suma(r.cats)
  const resto = r.cats.slice(5), cats = resto.length > 1 ? [...r.cats.slice(0, 5), { id: null, nombre: `Otras ${resto.length} categorías`, total: suma(resto), porcentaje: new Decimal(suma(resto)).times(100).div(total).toFixed(1) }] : r.cats
  const { periodo: p } = r.k, mismos = `que del ${fechaCorta(p.antesDesde)} al ${fechaCorta(p.antesHasta)}`, cierre = 'que al cierre del mes pasado', dinero = (v: string) => formatoDinero(v, moneda)
  const url = (c: Record<string, string>) => `/inicio?${new URLSearchParams({ ...(moneda !== perfil.baseCurrency && { moneda }), ...c })}`
  const tarjetas = [
    { t: 'Ingresos del mes', v: r.k.ingresos.valor, Icono: ArrowDownLeft, c: 'text-ingreso-texto', n: <Variacion i={r.k.ingresos} contra={mismos} /> },
    { t: 'Gastos del mes', v: r.k.gastos.valor, Icono: ArrowUpRight, c: 'text-gasto-texto', n: <Variacion i={r.k.gastos} contra={mismos} bajarEsBueno /> },
    { t: 'Balance neto del mes', v: r.k.neto.valor, Icono: Scale, c: 'text-enlace', n: <Variacion i={r.k.neto} contra={mismos} /> },
    { t: 'Disponible ahora', v: r.resumen?.available ?? '0', Icono: Wallet, c: 'text-enlace', n: <><p className="text-sm text-tenue">{dinero(r.k.saldo.valor)} en cuentas, menos {dinero(new Decimal(r.resumen?.committed ?? 0).plus(r.resumen?.reserved ?? 0).toFixed(2))} entre pagos de este mes y metas</p><Variacion i={r.k.saldo} contra={cierre} prefijo="Saldo en cuentas: " /></> },
    { t: 'Total ahorrado', v: r.k.ahorro.valor, Icono: PiggyBank, c: 'text-ingreso-texto', n: <><p className="text-sm text-tenue">En tus cuentas de ahorro</p><Variacion i={r.k.ahorro} contra={cierre} /></> },
    { t: 'Deudas pendientes', v: r.k.deuda.valor, Icono: CreditCard, c: 'text-gasto-texto', n: <Variacion i={r.k.deuda} contra={cierre} bajarEsBueno /> },
  ]
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Hola, {perfil.displayName.split(' ')[0]}</h1>{monedas.length > 1 && <nav aria-label="Moneda" className="flex gap-1 rounded-lg bg-suave p-1">{monedas.map((m) => <Link key={m} href={`/inicio?moneda=${m}`} aria-current={m === moneda ? 'true' : undefined} className={`grid h-11 place-items-center rounded-md px-4 font-semibold ${m === moneda ? 'bg-superficie shadow-sm' : 'text-tenue'}`}>{m}</Link>)}</nav>}</div>
      {r.falta && <p className="flex items-start gap-3 rounded-xl bg-pendiente-suave p-4 text-pendiente-texto"><TriangleAlert size={22} aria-hidden className="mt-0.5 shrink-0" /><span><b>Podría faltarte dinero el {formatoFecha(r.falta.fecha)}.</b> Con lo registrado, tus cuentas quedarían en {dinero(r.falta.saldo)}. <Link href={`/reportes/proyeccion?horizonte=30d&inciertos=no&moneda=${moneda}`} className="font-semibold underline underline-offset-4">Ver la proyección</Link></span></p>}
      <section aria-label="Resumen" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{tarjetas.map(({ t, v, Icono, c, n }) => <div key={t} className="panel p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-medium text-tenue">{t}</h2><span className={`grid size-10 place-items-center rounded-lg bg-suave ${c}`}><Icono size={20} aria-hidden /></span></div><p className="mb-1.5 mt-1 text-2xl font-bold tabular-nums">{dinero(v)}</p>{n}</div>)}</section>
      <section className="panel flex flex-wrap items-end justify-between gap-4 p-4"><nav aria-label="Período de los gráficos" className="flex flex-wrap gap-1">{Object.entries(PERIODOS).map(([k, t]) => { const a = !propio && k === periodo; return <Link key={k} scroll={false} href={url({ periodo: k })} aria-current={a ? 'true' : undefined} className={`grid h-11 place-items-center rounded-lg px-3.5 font-semibold ${a ? 'bg-azul text-white' : 'hover:bg-suave'}`}>{t}</Link> })}</nav>
        <Form action="/inicio" scroll={false} className="flex flex-wrap items-end gap-2 text-sm font-medium">{moneda !== perfil.baseCurrency && <input type="hidden" name="moneda" value={moneda} />}<label>Desde<input key={rango.desde} id="desde" name="desde" type="date" required defaultValue={rango.desde} className="campo mt-0.5" /></label><label>Hasta<input key={rango.hasta} id="hasta" name="hasta" type="date" required defaultValue={rango.hasta} className="campo mt-0.5" /></label><button className="boton-2">Ver período</button></Form></section>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><div className="grid min-w-0 gap-6"><section className="panel p-5"><h2 className="text-lg font-bold">Ingresos y gastos</h2><p className="mb-3 text-tenue">Del {formatoFecha(rango.desde)} al {formatoFecha(rango.hasta)}</p><GraficoFlujo puntos={puntos} moneda={moneda} /></section>
          <section className="panel p-5"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">Próximos compromisos</h2><Link href="/calendario" className="enlace">Ver calendario</Link></div><p className="text-tenue">Pendientes hasta el {formatoFecha(sumarDias(hoy, 30))}</p>{r.proximos.length ? <ul className="mt-2 divide-y divide-borde">{r.proximos.map((m) => <li key={claveEvento(m)}><FilaCompromiso m={m} hoy={hoy} /></li>)}</ul> : <p className="mt-4 text-tenue">No tienes cobros ni pagos pendientes.</p>}</section></div>
        <div className="grid min-w-0 gap-6"><section className="panel p-5"><h2 className="mb-4 text-lg font-bold">Gastos por categoría</h2>{cats.length ? <GraficoCategorias datos={cats} total={total} moneda={moneda} /> : <p className="text-tenue">No hay gastos pagados en este período.</p>}</section>
          <section className="panel p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Metas de ahorro</h2><Link href="/metas" className="enlace">Ver metas</Link></div>{r.metas.length ? <ul className="mt-3 grid gap-4">{r.metas.map((g) => <li key={g.id}><Link href={`/metas/${g.id}`} className="mb-1.5 flex justify-between gap-3 hover:underline"><span className="min-w-0 font-medium break-words">{g.name}</span><span className="tabular-nums">{g.avance}%</span></Link><Barra valor={g.avance} etiqueta={`Avance de ${g.name}`} tono="ingreso" /><p className="mt-1 text-sm tabular-nums text-tenue">{dinero(g.ahorrado)} de {dinero(g.objetivo)}</p></li>)}</ul> : <p className="mt-3 text-tenue">Todavía no tienes metas.</p>}</section></div></div>
      <section className="panel"><div className="flex items-center justify-between p-5 pb-2"><h2 className="text-lg font-bold">Últimos movimientos</h2><Link href="/movimientos" className="enlace">Ver todos</Link></div><Tabla filas={r.ultimos} hoy={hoy} confirmar={false} /></section>
    </div>
  )
}
