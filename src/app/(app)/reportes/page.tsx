import Form from 'next/form'
import Link from 'next/link'
import { Descargas } from '@/components/descargas'
import { GraficoInforme } from '@/components/graficos-reportes'
import { Pestanas, TablaInforme, valor } from '@/components/reportes'
import { generarInforme } from '@/modules/reportes/servicio'
import { comoUrl, leerConsulta, PERIODOS_REPORTE, REPORTES, sinPeriodo, type Reporte } from '@/modules/reportes/tipos'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Reportes' }

export default async function Reportes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, perfil, hoy } = await contexto(), monedas = [...new Set(catalogo.cuentas.map((c) => c.currency))]
  const cabeza = <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Reportes</h1><Pestanas activa="reportes" /></div>
  if (!monedas.length) return <div className="grid gap-6">{cabeza}<p className="panel p-6 text-tenue">Los reportes se hacen con tus movimientos. Empieza por <Link href="/cuentas" className="enlace">registrar una cuenta</Link>.</p></div>
  const c = leerConsulta(await searchParams, hoy, monedas, perfil.baseCurrency), i = await conUsuario(usuario.id, (tx) => generarInforme(tx, c, hoy, perfil.baseCurrency)), url = (x: Partial<typeof c>) => `/reportes?${comoUrl({ ...c, ...x })}`
  // Cambiar de reporte conserva el período; los comparativos eligen sus propios meses o años.
  const lista = (Object.keys(REPORTES) as Reporte[]).map((k) => <li key={k}><Link href={sinPeriodo(k) ? `/reportes?r=${k}&moneda=${c.moneda}` : `/reportes?${comoUrl({ ...c, r: k })}`} aria-current={k === c.r ? 'page' : undefined} className={`flex min-h-11 items-center rounded-lg px-3 font-medium ${k === c.r ? 'bg-azul text-white' : 'hover:bg-suave'}`}>{REPORTES[k]}</Link></li>)
  const hayGrafico = i.grafico && i.filas.some((f) => !(i.grafico!.forma === 'barras' && f._fuerte) && i.grafico!.series.some((s) => Number(f[s.clave]) !== 0))
  return <div className="grid gap-6">{cabeza}
    <div className="grid items-start gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <nav aria-label="Reportes disponibles"><ul className="panel hidden gap-1 p-2 lg:grid">{lista}</ul><details key={c.r} className="panel lg:hidden"><summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">Cambiar de reporte</summary><ul className="grid gap-1 border-t border-borde p-2 sm:grid-cols-2">{lista}</ul></details></nav>
      <div className="grid min-w-0 gap-6">
        <section aria-label="Período" className="panel grid gap-3 p-4">
          {monedas.length > 1 && <nav aria-label="Moneda" className="flex gap-1">{monedas.map((m) => <Link key={m} href={url({ moneda: m })} aria-current={m === c.moneda ? 'true' : undefined} className={`grid h-11 place-items-center rounded-lg px-4 font-semibold ${m === c.moneda ? 'bg-azul text-white' : 'text-tenue hover:bg-suave'}`}>{m}</Link>)}</nav>}
          {sinPeriodo(c.r) ? <Form key={comoUrl(c)} action="/reportes" className="flex flex-wrap items-end gap-3 text-sm font-medium"><input type="hidden" name="r" value={c.r} /><input type="hidden" name="moneda" value={c.moneda} />{([['a', 'Comparar', c.a], ['b', 'Con', c.b]] as const).map(([n, t, v]) => <label key={n}>{t}{c.r === 'meses' ? <input id={n} name={n} type="month" required max={hoy.slice(0, 7)} defaultValue={v} className="campo" /> : <select id={n} name={n} defaultValue={v} className="campo">{Array.from({ length: 10 }, (_, k) => String(Number(hoy.slice(0, 4)) - k)).map((y) => <option key={y}>{y}</option>)}</select>}</label>)}<button className="boton">Aplicar</button></Form>
            : <><nav aria-label="Períodos" className="flex flex-wrap gap-1">{Object.entries(PERIODOS_REPORTE).filter(([k]) => k !== 'propio').map(([k, t]) => <Link key={k} scroll={false} href={url({ periodo: k as typeof c.periodo })} aria-current={k === c.periodo ? 'true' : undefined} className={`grid h-11 place-items-center rounded-lg px-3 font-semibold ${k === c.periodo ? 'bg-azul text-white' : 'text-tenue hover:bg-suave'}`}>{t}</Link>)}</nav>
              <Form key={comoUrl(c)} action="/reportes" scroll={false} className="flex flex-wrap items-end gap-3 text-sm font-medium"><input type="hidden" name="r" value={c.r} /><input type="hidden" name="moneda" value={c.moneda} /><label>Desde<input id="desde" name="desde" type="date" required max={hoy} defaultValue={c.desde} className="campo" /></label><label>Hasta<input id="hasta" name="hasta" type="date" required max={hoy} defaultValue={c.hasta} className="campo" /></label><button className="boton-2">Aplicar fechas</button></Form></>}
        </section>
        <section className="panel min-w-0"><div className="flex flex-wrap items-start justify-between gap-4 p-5"><div className="max-w-xl"><h2 className="text-xl font-bold">{i.titulo}</h2><p className="text-tenue">{i.alcance}</p>{i.ayuda && <p className="mt-1 text-tenue">{i.ayuda}</p>}</div><Descargas url={comoUrl(c)} /></div>
          {i.filas.length ? <><dl className="flex flex-wrap gap-x-10 gap-y-3 px-5 pb-5">{i.resumen.map((x) => <div key={x.t}><dt className="text-sm text-tenue">{x.t}</dt><dd className="text-xl font-bold tabular-nums">{valor(x.v, x.tipo, i.moneda)}</dd></div>)}</dl>
            {i.notas.map((n) => <p key={n} className="px-5 pb-4 text-tenue">{n}</p>)}
            {hayGrafico && <div className="border-t border-borde p-5"><GraficoInforme grafico={i.grafico!} filas={i.filas} moneda={i.moneda} /></div>}
            <TablaInforme i={i} /></> : <p className="border-t border-borde p-6 text-tenue">No hay datos para este reporte en {c.moneda}. Prueba con otro período.</p>}
        </section>
      </div></div></div>
}
