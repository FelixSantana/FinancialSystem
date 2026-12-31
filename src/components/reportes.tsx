import Link from 'next/link'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import type { Columna, Fila, Informe, Tipo } from '@/modules/reportes/tipos'

export const valor = (v: Fila[string] | undefined, tipo: Tipo, moneda: string) => (v === null || v === undefined || v === '' ? null : tipo === 'dinero' ? formatoDinero(String(v), moneda) : tipo === 'fecha' ? formatoFecha(String(v)) : tipo === 'porcentaje' ? `${v}%` : String(v))
export const Pestanas = ({ activa }: { activa: 'reportes' | 'proyeccion' }) => <nav aria-label="Reportes y proyección" className="flex gap-1 rounded-lg bg-suave p-1">{([['reportes', 'Reportes', '/reportes'], ['proyeccion', 'Proyección', '/reportes/proyeccion']] as const).map(([k, t, h]) => <Link key={k} href={h} aria-current={k === activa ? 'page' : undefined} className={`grid h-11 place-items-center rounded-md px-4 font-semibold ${k === activa ? 'bg-superficie shadow-sm' : 'text-tenue'}`}>{t}</Link>)}</nav>

export function TablaInforme({ i }: { i: Informe }) {
  const num = (c: Columna) => (c.tipo === 'texto' || c.tipo === 'fecha' ? 'text-left' : 'text-right whitespace-nowrap tabular-nums')
  const fila = (f: Fila, k: number | string, fuerte: boolean) => <tr key={k} className={`border-t border-borde ${fuerte ? 'font-bold' : ''}`}>{i.columnas.map((c, n) => { const v = valor(f[c.clave], c.tipo, i.moneda), p = `px-3 py-3 first:pl-5 last:pr-5 ${num(c)} ${c.tipo === 'fecha' ? 'whitespace-nowrap' : ''}`; return n ? <td key={c.clave} className={p}>{v ?? <span className="text-tenue" aria-label="Sin dato">-</span>}</td> : <th key={c.clave} scope="row" className={`${p} min-w-28 ${fuerte ? '' : 'font-medium'}`}>{f._enlace ? <Link href={String(f._enlace)} className="hover:underline">{v}</Link> : v}</th> })}</tr>
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Tabla: ${i.titulo}`}><table className="w-full"><thead><tr>{i.columnas.map((c) => <th key={c.clave} scope="col" className={`px-3 py-3 align-bottom text-sm font-medium text-tenue first:pl-5 last:pr-5 ${c.tipo === 'texto' || c.tipo === 'fecha' ? 'text-left' : 'text-right'}`}>{c.titulo}</th>)}</tr></thead><tbody>{i.filas.map((f, k) => fila(f, k, !!f._fuerte))}{i.total && fila(i.total, 'total', true)}</tbody></table></div>
}
