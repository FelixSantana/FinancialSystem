'use client'
import { Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatoDinero } from '@/lib/dinero'
import type { GastoCategoria, Punto } from '@/modules/resumen/servicio'

// Los importes se convierten a número solo para dibujar; los textos usan el valor exacto de la base.
type P = Punto & { etiqueta: string }
const COLOR = { i: 'var(--color-ingreso)', g: 'var(--color-gasto)', n: 'var(--color-serie-1)' }

export function GraficoFlujo({ puntos, moneda }: { puntos: P[]; moneda: string }) {
  const datos = puntos.map((p) => ({ ...p, i: Number(p.ingresos), g: -Number(p.gastos), n: Number(p.neto) }))
  const eje = (v: number) => (Math.abs(v) >= 1e6 ? `${v / 1e6}M` : Math.abs(v) >= 1e3 ? `${v / 1e3}k` : String(v))
  return <>
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-tenue">{([['Ingresos', COLOR.i, 'size-3 rounded-sm'], ['Gastos', COLOR.g, 'size-3 rounded-sm'], ['Balance neto', COLOR.n, 'h-0.5 w-4']] as const).map(([t, c, f]) => <li key={t} className="flex items-center gap-2"><span className={f} style={{ background: c }} />{t}</li>)}</ul>
    <div className="h-72" role="img" aria-label="Ingresos hacia arriba, gastos hacia abajo y balance neto como línea. Los valores están en la tabla que sigue.">
      <ResponsiveContainer width="100%" height="100%"><ComposedChart data={datos} stackOffset="sign" margin={{ top: 6, right: 6, left: 0, bottom: 0 }} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke="var(--color-borde)" /><XAxis dataKey="etiqueta" tickLine={false} axisLine={false} minTickGap={22} tick={{ fill: 'var(--color-tenue)', fontSize: 13 }} /><YAxis tickFormatter={eje} width={48} tickLine={false} axisLine={false} tick={{ fill: 'var(--color-tenue)', fontSize: 13 }} />
        <Tooltip cursor={{ fill: 'var(--color-suave)' }} content={({ active, payload }) => { const p = payload?.[0]?.payload as P | undefined; return active && p ? <div className="panel p-3 text-sm shadow-md"><b>{p.etiqueta}</b><dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums">{([['Ingresos', p.ingresos], ['Gastos', p.gastos], ['Neto', p.neto]] as const).map(([t, v]) => <div key={t} className="contents"><dt className="text-tenue">{t}</dt><dd className="text-right">{formatoDinero(v, moneda)}</dd></div>)}</dl></div> : null }} />
        <ReferenceLine y={0} stroke="var(--color-control)" /><Bar dataKey="i" stackId="f" fill={COLOR.i} maxBarSize={26} radius={[4, 4, 0, 0]} isAnimationActive={false} /><Bar dataKey="g" stackId="f" fill={COLOR.g} maxBarSize={26} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Line dataKey="n" type="linear" stroke={COLOR.n} strokeWidth={2} dot={datos.length <= 14 ? { r: 4, fill: COLOR.n, stroke: 'var(--color-superficie)', strokeWidth: 2 } : false} isAnimationActive={false} />
      </ComposedChart></ResponsiveContainer></div>
    <details className="mt-2"><summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-semibold text-enlace">Ver como tabla</summary><div className="max-h-72 overflow-auto" tabIndex={0} role="region" aria-label="Datos del gráfico"><table className="w-full text-right text-sm tabular-nums"><thead><tr>{['Período', 'Ingresos', 'Gastos', 'Neto'].map((t) => <th key={t} scope="col" className="p-2 font-medium text-tenue first:text-left">{t}</th>)}</tr></thead><tbody>{puntos.map((p) => <tr key={p.inicio} className="border-t border-borde"><th scope="row" className="p-2 text-left font-normal">{p.etiqueta}</th>{[p.ingresos, p.gastos, p.neto].map((v, i) => <td key={i} className="p-2">{formatoDinero(v, moneda)}</td>)}</tr>)}</tbody></table></div></details>
  </>
}

export function GraficoCategorias({ datos, total, moneda }: { datos: GastoCategoria[]; total: string; moneda: string }) {
  const color = (i: number) => `var(--color-serie-${i + 1})`
  return <><div className="relative mx-auto size-48" aria-hidden><ResponsiveContainer width="100%" height="100%"><PieChart accessibilityLayer={false}><Pie data={datos.map((d) => ({ nombre: d.nombre, v: Number(d.total) }))} dataKey="v" nameKey="nombre" innerRadius="68%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--color-superficie)" strokeWidth={2} isAnimationActive={false}>{datos.map((d, i) => <Cell key={d.nombre} fill={color(i)} />)}</Pie></PieChart></ResponsiveContainer><div className="absolute inset-0 grid place-content-center text-center"><span className="text-sm text-tenue">Total</span><b className="text-sm tabular-nums">{formatoDinero(total, moneda)}</b></div></div>
    <ul className="mt-5 grid gap-2">{datos.map((d, i) => <li key={d.nombre} className="grid grid-cols-[12px_minmax(0,1fr)_auto_44px] items-center gap-2 text-sm"><span className="size-3 rounded-sm" style={{ background: color(i) }} /><span className="break-words">{d.nombre}</span><span className="tabular-nums">{formatoDinero(d.total, moneda)}</span><span className="text-right tabular-nums text-tenue">{d.porcentaje}%</span></li>)}</ul></>
}
