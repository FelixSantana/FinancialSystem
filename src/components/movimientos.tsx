import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Scale } from 'lucide-react'
import Form from 'next/form'
import Link from 'next/link'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { CLASES, nombreEstado, ORDENES, type Filtros } from '@/modules/movimientos/esquema'
import type { Fila, listarMovimientos } from '@/modules/movimientos/servicio'
import { Confirmar } from './confirmar'
import { Descargas } from './descargas'

const ICONOS = { income: ArrowDownLeft, expense: ArrowUpRight, transfer_in: ArrowLeftRight, transfer_out: ArrowLeftRight, adjustment: Scale, opening: Scale }

export function Etiqueta({ m, hoy }: { m: Pick<Fila, 'kind' | 'status' | 'occurredOn'> & { pasivo?: boolean }; hoy: string }) {
  const atrasado = m.status === 'pending' && m.occurredOn < hoy
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-sm font-medium ${m.status === 'pending' ? 'bg-pendiente-suave text-pendiente-texto' : 'bg-suave text-tenue'}`}>{atrasado ? 'Atrasado' : nombreEstado(m.kind, m.status, m.pasivo)}</span>
}
export const Importe = ({ m }: { m: Pick<Fila, 'kind' | 'status' | 'signedAmount' | 'currency'> }) => {
  const texto = formatoDinero(m.signedAmount, m.currency)
  return <span className={`whitespace-nowrap font-semibold tabular-nums ${m.status === 'cancelled' ? 'text-tenue line-through' : m.kind === 'income' ? 'text-ingreso-texto' : m.kind === 'expense' ? 'text-gasto-texto' : ''}`}>{texto.startsWith('-') ? texto : `+${texto}`}</span>
}

export function Tabla({ filas, hoy, confirmar = true }: { filas: Fila[]; hoy: string; confirmar?: boolean }) {
  return <div className="@container"><table className="w-full text-left"><thead className="hidden border-b border-borde text-sm text-tenue @3xl:table-header-group"><tr>{['Descripción', 'Categoría', 'Fecha', 'Cuenta', 'Estado'].map((c) => <th key={c} scope="col" className="px-3 py-3 font-medium first:pl-5">{c}</th>)}<th scope="col" className="px-3 py-3 pr-5 text-right font-medium">Importe</th></tr></thead>
    <tbody>{filas.map((m) => { const Icono = ICONOS[m.kind]; return (
      <tr key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-borde px-4 py-3 last:border-0 @3xl:table-row @3xl:p-0">
        <th scope="row" className="order-1 font-medium @3xl:max-w-72 @3xl:py-2 @3xl:pl-5 @3xl:pr-3"><Link href={`/movimientos/${m.id}`} className="flex min-h-9 items-center gap-3 hover:underline"><span className="hidden size-9 shrink-0 place-items-center rounded-lg bg-suave text-tenue sm:grid"><Icono size={18} aria-hidden /></span><span className="min-w-0"><span className="block break-words">{m.description}</span>{m.kind !== 'income' && m.kind !== 'expense' && <span className="block text-sm font-normal text-tenue">{CLASES[m.kind]}</span>}</span></Link></th>
        <td className="order-3 text-sm text-tenue @3xl:px-3 @3xl:py-2 @3xl:text-base @3xl:text-tinta">{m.categoria ?? <span className="hidden @3xl:inline">Sin categoría</span>}<span className="@3xl:hidden">{m.categoria ? ', ' : ''}{formatoFecha(m.occurredOn)}, {m.cuenta}</span></td>
        <td className="hidden tabular-nums @3xl:table-cell @3xl:px-3 @3xl:py-2">{formatoFecha(m.occurredOn)}</td><td className="hidden @3xl:table-cell @3xl:px-3 @3xl:py-2">{m.cuenta}</td>
        <td className="order-4 justify-self-end @3xl:px-3 @3xl:py-2"><span className="flex flex-wrap items-center justify-end gap-2 @3xl:justify-start"><Etiqueta m={m} hoy={hoy} />{confirmar && m.status === 'pending' && <Confirmar movimiento={m.id} ingreso={m.kind === 'income'} importe={m.variable ? m.amount : null} hoy={hoy} />}</span></td>
        <td className="order-2 self-center text-right @3xl:py-2 @3xl:pl-3 @3xl:pr-5"><Importe m={m} /></td>
      </tr>) })}</tbody></table></div>
}

const enlace = (ruta: string, f: Filtros, cambios: Partial<Record<keyof Filtros, unknown>>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...f, ...cambios })) if (v && !(k === 'orden' && v === 'reciente') && !(k === 'pagina' && v === 1)) p.set(k, String(v))
  return p.size ? `${ruta}?${p}` : ruta
}

export function Listado({ ruta, fijo, tarjeta, f, datos, catalogo, hoy }: { ruta: string; fijo?: 'income' | 'expense' | 'cuenta'; tarjeta?: boolean; f: Filtros; datos: Awaited<ReturnType<typeof listarMovimientos>>; catalogo: Catalogo; hoy: string }) {
  const avanzados = [f.estado, fijo !== 'cuenta' && f.cuenta, f.categoria, f.desde, f.hasta, f.min, f.max, !fijo && f.clase].filter(Boolean).length
  const clase = fijo === 'income' || fijo === 'expense' ? fijo : null, activo = avanzados > 0 || !!f.q
  const cats = (k: 'income' | 'expense') => catalogo.categorias.filter((c) => c.kind === k).map((c) => <option key={c.id} value={c.id}>{c.name}{c.archivada ? ' (eliminada)' : ''}</option>)
  return (
    <section className="panel">
      <Form key={JSON.stringify(f)} action={ruta} className="grid gap-3 border-b border-borde p-4">
        <div className="flex flex-wrap gap-3"><label className="min-w-48 flex-1 text-sm font-medium">Buscar<input id="q" name="q" type="search" defaultValue={f.q} className="campo" /></label>
          <label className="w-44 text-sm font-medium">Ordenar<select id="orden" name="orden" defaultValue={f.orden} className="campo">{Object.entries(ORDENES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label><button className="boton self-end">Aplicar</button></div>
        <details open={avanzados > 0}><summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-enlace">Filtros{avanzados > 0 && ` (${avanzados})`}</summary>
          <div className="grid gap-3 text-sm font-medium [grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))]">
            {fijo !== 'income' && fijo !== 'expense' && <label>Tipo<select id="clase" name="clase" defaultValue={f.clase ?? ''} className="campo"><option value="">Todos</option><option value="income">Ingresos</option><option value="expense">Gastos</option><option value="transfer">Transferencias</option><option value="adjustment">Ajustes y saldos iniciales</option></select></label>}
            <label>Estado<select id="estado" name="estado" defaultValue={f.estado ?? ''} className="campo"><option value="">Todos</option><option value="pending">Pendiente</option><option value="completed">{clase === 'income' ? 'Recibido' : clase === 'expense' ? 'Pagado' : 'Realizado'}</option><option value="cancelled">Cancelado</option></select></label>
            {fijo !== 'cuenta' && <label>Cuenta<select id="cuenta" name="cuenta" defaultValue={f.cuenta ?? ''} className="campo"><option value="">Todas</option>{catalogo.cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            <label>Categoría<select id="categoria" name="categoria" defaultValue={f.categoria ?? ''} className="campo"><option value="">Todas</option>{clase ? cats(clase) : <><optgroup label="Gastos">{cats('expense')}</optgroup><optgroup label="Ingresos">{cats('income')}</optgroup></>}</select></label>
            <label>Desde<input id="desde" name="desde" type="date" defaultValue={f.desde} className="campo" /></label><label>Hasta<input id="hasta" name="hasta" type="date" defaultValue={f.hasta} className="campo" /></label>
            <label>Importe mínimo<input id="min" name="min" inputMode="decimal" defaultValue={f.min} className="campo" /></label><label>Importe máximo<input id="max" name="max" inputMode="decimal" defaultValue={f.max} className="campo" /></label>
          </div></details>
      </Form>
      {datos.total ? <>
        <div className="grid gap-1 border-b border-borde px-5 py-3 text-tenue">{datos.totales.map((t) => <p key={t.currency} className="flex flex-wrap gap-x-6 gap-y-1"><span>{t.n} {t.n === 1 ? 'movimiento' : 'movimientos'}{datos.totales.length > 1 && ` en ${t.currency}`}</span>
          {clase !== 'expense' && <span>{tarjeta ? 'Reembolsos' : 'Recibido'} <b className="font-semibold tabular-nums text-tinta">{formatoDinero(t.ingresos, t.currency)}</b></span>}{clase !== 'income' && <span>{tarjeta ? 'Consumos y cargos' : 'Pagado'} <b className="font-semibold tabular-nums text-tinta">{formatoDinero(t.gastos, t.currency)}</b></span>}{tarjeta && <span>Pagos <b className="font-semibold tabular-nums text-tinta">{formatoDinero(t.abonos, t.currency)}</b></span>}<span>Pendiente <b className="font-semibold tabular-nums text-tinta">{formatoDinero(t.pendiente, t.currency)}</b></span></p>)}</div>
        <div className="border-b border-borde px-5 py-3"><Descargas url={enlace('', f, { pagina: 1, tipo: 'movimientos' } as never)} /></div>
        <Tabla filas={datos.filas} hoy={hoy} />
        {datos.paginas > 1 && <nav aria-label="Páginas" className="flex items-center justify-between gap-3 border-t border-borde p-4">{datos.pagina > 1 ? <Link className="boton-2" href={enlace(ruta, f, { pagina: datos.pagina - 1 })}>Anterior</Link> : <span />}<span className="text-tenue">Página {datos.pagina} de {datos.paginas}</span>{datos.pagina < datos.paginas ? <Link className="boton-2" href={enlace(ruta, f, { pagina: datos.pagina + 1 })}>Siguiente</Link> : <span />}</nav>}
      </> : <div className="p-8"><p className="font-semibold">{activo ? 'Ningún movimiento coincide con estos filtros.' : 'Todavía no hay nada registrado aquí.'}</p><p className="mt-1 text-tenue">{activo ? <Link href={ruta} className="enlace">Quitar filtros</Link> : 'Usa el botón Registrar para agregar el primero.'}</p></div>}
    </section>
  )
}
