'use client'
import { Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionCrearPresupuesto, accionEditarPresupuesto, accionEliminarPresupuesto, accionPausarPresupuesto } from '@/modules/presupuestos/acciones'
import { PERIODOS_PRESUPUESTO, UMBRALES } from '@/modules/presupuestos/esquema'
import type { EstadoPresupuesto } from '@/modules/presupuestos/servicio'
import { Dialogo } from './dialogo'
import { BotonAccion, Campo, ErrorGeneral, useEnvio } from './formulario'

function Formulario({ b, catalogo, alGuardar }: { b?: EstadoPresupuesto; catalogo: Catalogo; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(b ? accionEditarPresupuesto : accionCrearPresupuesto, alGuardar), [periodo, setPeriodo] = useState<string>(b?.period ?? 'monthly')
  const monedas = [...new Set(['DOP', ...catalogo.cuentas.map((c) => c.currency)])]
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
    {b ? <><input type="hidden" name="id" value={b.id} /><input type="hidden" name="period" value={b.period} /></> : <><Campo nombre="categoryId" etiqueta="Categoría" estado={estado}>{(p) => <select {...p} defaultValue=""><option value="">Elige una</option>{catalogo.categorias.filter((c) => c.kind === 'expense' && !c.archivada).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
      <Campo nombre="period" etiqueta="Período" estado={estado}>{(p) => <select {...p} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>{Object.entries(PERIODOS_PRESUPUESTO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo></>}
    <Campo nombre="amount" etiqueta="Presupuesto" estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={b?.importe} className="campo text-xl font-semibold tabular-nums" />}</Campo>
    {!b && monedas.length > 1 && <Campo nombre="currency" etiqueta="Moneda" estado={estado}>{(p) => <select {...p}>{monedas.map((m) => <option key={m}>{m}</option>)}</select>}</Campo>}
    {periodo === 'custom' && <><Campo nombre="startsOn" etiqueta="Desde" estado={estado}>{(p) => <input {...p} type="date" defaultValue={b?.desde} />}</Campo><Campo nombre="endsOn" etiqueta="Hasta" estado={estado}>{(p) => <input {...p} type="date" defaultValue={b?.hasta} />}</Campo></>}
    <fieldset className="sm:col-span-2"><legend className="font-medium">Avisarme al usar</legend><div className="mt-1 flex flex-wrap gap-x-5">{UMBRALES.map((u) => <label key={u} className="flex min-h-11 items-center gap-2"><input name="alertThresholds" type="checkbox" value={u} defaultChecked={b ? b.umbrales.includes(u) : true} className="size-5 accent-azul" />{u}%</label>)}</div></fieldset>
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : b ? 'Guardar cambios' : 'Crear presupuesto'}</button></div></form>
}
export const NuevoPresupuesto = ({ catalogo }: { catalogo: Catalogo }) => <Dialogo boton={<><Plus size={20} aria-hidden />Nuevo presupuesto</>} titulo="Nuevo presupuesto" className="boton">{(cerrar) => <Formulario catalogo={catalogo} alGuardar={cerrar} />}</Dialogo>

const chico = 'inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold hover:bg-suave'
export const AccionesPresupuesto = ({ b, catalogo }: { b: EstadoPresupuesto; catalogo: Catalogo }) => <div className="-ml-2 mt-3 flex flex-wrap gap-1">
  <Dialogo className={`${chico} text-enlace`} boton={<><Pencil size={16} aria-hidden />Editar</>} titulo={`Presupuesto de ${b.categoria}`}>{(cerrar) => <Formulario b={b} catalogo={catalogo} alGuardar={cerrar} />}</Dialogo>
  <BotonAccion className={`${chico} text-tenue`} accion={accionPausarPresupuesto.bind(null, b.id, !b.activo)}>{b.activo ? <><Pause size={16} aria-hidden />Pausar</> : <><Play size={16} aria-hidden />Reanudar</>}</BotonAccion>
  <BotonAccion className={`${chico} text-gasto-texto`} accion={accionEliminarPresupuesto.bind(null, b.id)} pregunta={`¿Eliminar el presupuesto de ${b.categoria}?`} detalle="Tus gastos no cambian; solo deja de seguirse este límite." confirmar="Eliminar"><Trash2 size={16} aria-hidden />Eliminar</BotonAccion></div>
