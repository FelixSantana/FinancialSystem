'use client'
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatoDinero } from '@/lib/dinero'
import { fechaCorta, formatoFecha } from '@/lib/fechas'
import type { Fila, Informe } from '@/modules/reportes/tipos'

const eje = (v: number) => { const a = Math.abs(v), f = (n: number, s: string) => `${Number((v / n).toFixed(1))}${s}`; return a >= 1e6 ? f(1e6, 'M') : a >= 1e3 ? f(1e3, 'k') : String(Math.round(v)) }
const texto = { fill: 'var(--color-tenue)', fontSize: 13 }
type Serie = { clave: string; nombre: string; color: string; punteada?: boolean }
const Leyenda = ({ series, linea }: { series: Serie[]; linea: boolean }) => series.length > 1 && <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-tenue">{series.map((s) => <li key={s.clave} className="flex items-center gap-2">{linea ? <span className={`w-5 border-t-2 ${s.punteada ? 'border-dashed' : ''}`} style={{ borderColor: s.color }} /> : <span className="size-3 rounded-sm" style={{ background: s.color }} />}{s.nombre}</li>)}</ul>
const Globo = ({ titulo, filas }: { titulo: string; filas: [string, string][] }) => <div className="panel p-3 text-sm shadow-md"><b>{titulo}</b><dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums">{filas.map(([t, v]) => <div key={t} className="contents"><dt className="text-tenue">{t}</dt><dd className="text-right">{v}</dd></div>)}</dl></div>

/** Dibuja un informe según su forma. La tabla con los valores exactos está siempre debajo. */
export function GraficoInforme({ grafico: g, filas, moneda }: { grafico: NonNullable<Informe['grafico']>; filas: Fila[]; moneda: string }) {
  if (g.forma === 'barras') {
    // Las filas destacadas son resúmenes: mezclarlas con las categorías aplastaría la escala.
    const utiles = filas.filter((f) => !f._fuerte && g.series.some((s) => Number(f[s.clave]) > 0)), vistas = utiles.slice(0, 10), tope = Math.max(...vistas.flatMap((f) => g.series.map((s) => Number(f[s.clave] ?? 0))))
    if (!vistas.length) return null
    return <><Leyenda series={g.series} linea={false} /><ul className="grid gap-3">{vistas.map((f, i) => <li key={i} className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]"><span className="break-words text-sm sm:text-right">{String(f[g.x])}</span><span className="grid gap-0.5">{g.series.map((s) => <span key={s.clave} className="flex items-center gap-2"><span className="h-3.5 rounded-r" style={{ background: s.color, width: `calc((100% - 9rem) * ${Math.max(Number(f[s.clave] ?? 0) / tope, 0.004)})` }} /><span className="whitespace-nowrap text-sm tabular-nums">{formatoDinero(String(f[s.clave] ?? 0), moneda)}</span></span>)}</span></li>)}</ul>{utiles.length > 10 && <p className="mt-3 text-sm text-tenue">Las 10 mayores. El resto está en la tabla.</p>}</>
  }
  const datos = filas.map((f) => ({ ...f, etiqueta: String(f[g.x]), ...Object.fromEntries(g.series.map((s) => ['n_' + s.clave, Number(f[s.clave])])) }))
  return <><Leyenda series={g.series} linea={g.forma === 'linea'} /><div className="h-72" role="img" aria-label={`Gráfico de ${g.series.map((s) => s.nombre).join(', ')}. Los valores están en la tabla que sigue.`}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={datos} barGap={2} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
    <CartesianGrid vertical={false} stroke="var(--color-borde)" /><XAxis dataKey="etiqueta" tickLine={false} axisLine={false} minTickGap={22} tick={texto} /><YAxis tickFormatter={eje} width={52} tickLine={false} axisLine={false} tick={texto} />
    <Tooltip cursor={g.forma === 'linea' ? { stroke: 'var(--color-control)' } : { fill: 'var(--color-suave)' }} content={({ active, payload }) => { const f = payload?.[0]?.payload as (Fila & { etiqueta: string }) | undefined; return active && f ? <Globo titulo={f.etiqueta} filas={g.series.map((s) => [s.nombre, formatoDinero(String(f[s.clave]), moneda)])} /> : null }} />
    <ReferenceLine y={0} stroke="var(--color-control)" />
    {g.series.map((s) => g.forma === 'linea' ? <Line key={s.clave} dataKey={'n_' + s.clave} type="linear" stroke={s.color} strokeWidth={2} dot={datos.length <= 14 ? { r: 4, fill: s.color, stroke: 'var(--color-superficie)', strokeWidth: 2 } : false} isAnimationActive={false} /> : <Bar key={s.clave} dataKey={'n_' + s.clave} fill={s.color} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
  </ComposedChart></ResponsiveContainer></div></>
}

export type PuntoSaldo = { fecha: string; real: string | null; proyectado: string | null }
/** Línea continua: lo que pasó. Línea punteada: lo que se espera. */
export function GraficoProyeccion({ puntos, hoy, moneda }: { puntos: PuntoSaldo[]; hoy: string; moneda: string }) {
  const datos = puntos.map((p) => ({ ...p, r: p.real === null ? null : Number(p.real), p: p.proyectado === null ? null : Number(p.proyectado), falta: p.proyectado !== null && Number(p.proyectado) < 0 ? Number(p.proyectado) : null })), largo = puntos.length > 150
  return <><Leyenda linea series={[{ clave: 'r', nombre: 'Saldo real', color: 'var(--color-tinta)' }, { clave: 'p', nombre: 'Saldo proyectado', color: 'var(--color-serie-1)', punteada: true }]} />
    <div className="h-80" role="img" aria-label="Saldo real hasta hoy en línea continua y saldo proyectado en línea punteada. Los compromisos que lo mueven están en la tabla que sigue."><ResponsiveContainer width="100%" height="100%"><ComposedChart data={datos} margin={{ top: 22, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
      <CartesianGrid vertical={false} stroke="var(--color-borde)" /><XAxis dataKey="fecha" {...(largo && { ticks: puntos.map((p) => p.fecha).filter((f) => f.endsWith('-01')) })} tickFormatter={(v: string) => (largo ? `${fechaCorta(v).split(' ')[1]} ${v.slice(2, 4)}` : fechaCorta(v))} tickLine={false} axisLine={false} minTickGap={36} tick={texto} /><YAxis tickFormatter={eje} width={52} tickLine={false} axisLine={false} tick={texto} />
      <Tooltip cursor={{ stroke: 'var(--color-control)' }} content={({ active, payload }) => { const p = payload?.[0]?.payload as PuntoSaldo | undefined; return active && p ? <Globo titulo={formatoFecha(p.fecha)} filas={p.real !== null ? [['Saldo real', formatoDinero(p.real, moneda)]] : [['Saldo proyectado', formatoDinero(p.proyectado ?? '0', moneda)]]} /> : null }} />
      <ReferenceLine y={0} stroke="var(--color-control)" /><ReferenceLine x={hoy} stroke="var(--color-control)" label={{ value: 'Hoy', position: 'top', fill: 'var(--color-tenue)', fontSize: 13 }} />
      <Area dataKey="falta" type="stepAfter" stroke="none" fill="var(--color-gasto)" fillOpacity={0.25} isAnimationActive={false} />
      <Line dataKey="r" type="stepAfter" stroke="var(--color-tinta)" strokeWidth={2} dot={false} isAnimationActive={false} /><Line dataKey="p" type="stepAfter" stroke="var(--color-serie-1)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
    </ComposedChart></ResponsiveContainer></div></>
}
