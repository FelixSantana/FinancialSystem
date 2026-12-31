'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { finDeMes } from '@/lib/fechas'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionCrearProgramacion, accionEditarProgramacion } from '@/modules/programaciones/acciones'
import { FRECUENCIAS, UNIDADES, type Frecuencia, type Unidad } from '@/modules/programaciones/recurrencia'
import { CasillasAviso } from './casillas-aviso'
import { Campo, ErrorGeneral, useEnvio } from './formulario'

export type InicialProgramacion = {
  id?: string; kind: 'income' | 'expense'; description: string; amount: string; isVariableAmount: boolean; isUncertain: boolean; accountId: string; categoryId: string | null; frequency: Frecuencia; intervalCount: number; intervalUnit: Unidad
  startsOn: string; ultimoDia: boolean; endsOn: string | null; createsPending: boolean; reminderDays: number[] | null
}

export function FormularioProgramacion({ inicial: i, catalogo, pendientes = 0, avisosGenerales }: { inicial: InicialProgramacion; catalogo: Catalogo; pendientes?: number; avisosGenerales: number[] }) {
  const router = useRouter(), editando = !!i.id
  const [kind, setKind] = useState(i.kind), [frecuencia, setFrecuencia] = useState(i.frequency), [unidad, setUnidad] = useState(i.intervalUnit), [inicio, setInicio] = useState(i.startsOn), [cuenta, setCuenta] = useState(i.accountId), [propios, setPropios] = useState(i.reminderDays !== null)
  const { enviar, enviando, estado } = useEnvio(editando ? accionEditarProgramacion : accionCrearProgramacion, (r) => { if (!editando) router.push(`/programaciones/${r.id}`) })
  const u = frecuencia === 'custom' ? unidad : FRECUENCIAS[frecuencia].u, porMes = u === 'month' || u === 'year'
  const preguntaUltimo = porMes && inicio !== '' && inicio === finDeMes(inicio) && !inicio.endsWith('31')
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
      {editando ? <><input type="hidden" name="id" value={i.id} /><input type="hidden" name="kind" value={kind} /></> : <Campo nombre="kind" etiqueta="Tipo" estado={estado}>{(p) => <select {...p} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="expense">Gasto</option><option value="income">Ingreso</option></select>}</Campo>}
      <Campo nombre="description" etiqueta="Descripción" estado={estado}>{(p) => <input {...p} maxLength={160} autoComplete="off" placeholder={kind === 'expense' ? 'Ej. Internet' : 'Ej. Salario'} defaultValue={i.description} />}</Campo>
      <div><Campo nombre="amount" etiqueta={`Importe (${catalogo.cuentas.find((c) => c.id === cuenta)?.currency ?? 'DOP'})`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={i.amount} className="campo text-xl font-semibold tabular-nums" />}</Campo>
        <label className="flex min-h-11 items-center gap-2"><input id="isVariableAmount" name="isVariableAmount" type="checkbox" defaultChecked={i.isVariableAmount} className="size-5 accent-azul" />Cambia cada vez; este es un estimado</label>
        {kind === 'income' && <label className="flex min-h-11 items-center gap-2"><input id="isUncertain" name="isUncertain" type="checkbox" defaultChecked={i.isUncertain} className="size-5 accent-azul" />No es seguro que llegue</label>}</div>
      <Campo nombre="categoryId" etiqueta="Categoría" estado={estado}>{(p) => <select {...p} key={kind} defaultValue={kind === i.kind ? i.categoryId ?? '' : ''}><option value="">Elige una</option>{catalogo.categorias.filter((c) => c.kind === kind && (!c.archivada || c.id === i.categoryId)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
      <Campo nombre="accountId" etiqueta="Cuenta" estado={estado}>{(p) => <select {...p} value={cuenta} onChange={(e) => setCuenta(e.target.value)}>{catalogo.cuentas.filter((c) => (!c.isLiability || (c.type === 'credit_card' && kind === 'expense')) && (c.status === 'active' || c.id === i.accountId)).map((c) => <option key={c.id} value={c.id}>{c.name}{c.status !== 'active' && ' (no activa)'}</option>)}</select>}</Campo>
      <div><Campo nombre="frequency" etiqueta="Frecuencia" estado={estado}>{(p) => <select {...p} value={frecuencia} onChange={(e) => setFrecuencia(e.target.value as Frecuencia)}>{Object.entries(FRECUENCIAS).map(([k, f]) => <option key={k} value={k}>{f.texto}</option>)}</select>}</Campo>
        {frecuencia === 'custom' && <div className="mt-3 grid grid-cols-2 gap-3"><Campo nombre="intervalCount" etiqueta="Cada" estado={estado}>{(p) => <input {...p} type="number" min={1} max={366} defaultValue={i.intervalCount} />}</Campo><Campo nombre="intervalUnit" etiqueta="Unidad" estado={estado}>{(p) => <select {...p} value={unidad} onChange={(e) => setUnidad(e.target.value as Unidad)}>{Object.entries(UNIDADES).map(([k, t]) => <option key={k} value={k}>{t[1]}</option>)}</select>}</Campo></div>}</div>
      <div><Campo nombre="startsOn" etiqueta={editando ? 'Próxima fecha' : 'Primera fecha'} estado={estado} ayuda={porMes && Number(inicio.slice(8)) > 28 && !preguntaUltimo ? 'En los meses más cortos se usará el último día.' : editando ? undefined : 'Si es anterior a hoy, solo marca el ritmo: no crea pagos viejos.'}>{(p) => <input {...p} type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />}</Campo>
        {preguntaUltimo && <label className="flex min-h-11 items-center gap-2"><input id="ultimoDia" name="ultimoDia" type="checkbox" defaultChecked={i.ultimoDia} className="size-5 accent-azul" />Siempre el último día del mes</label>}</div>
      <Campo nombre="endsOn" etiqueta="Fecha final (opcional)" estado={estado}>{(p) => <input {...p} type="date" defaultValue={i.endsOn ?? ''} />}</Campo>
      <Campo nombre="createsPending" etiqueta="Cuando se acerque la fecha" estado={estado} ayuda="En los dos casos, el saldo solo cambia cuando tú confirmas." className="sm:col-span-2">{(p) => <select {...p} defaultValue={i.createsPending ? 'si' : 'no'}><option value="si">Crear un movimiento pendiente 7 días antes</option><option value="no">No crear nada hasta que yo lo confirme</option></select>}</Campo>
      <div className="sm:col-span-2"><label className="flex min-h-11 items-center gap-2"><input id="avisosPropios" name="avisosPropios" type="checkbox" checked={propios} onChange={(e) => setPropios(e.target.checked)} className="size-5 accent-azul" />Usar recordatorios propios en vez de los generales</label>{propios && <CasillasAviso leyenda="Recordatorios" elegidos={i.reminderDays ?? avisosGenerales} />}</div>
      {editando && (pendientes > 0 ? <fieldset className="rounded-lg bg-suave p-4 sm:col-span-2" aria-describedby="alcance-nota"><legend className="float-left mb-1 w-full font-semibold">¿A qué se aplica el cambio?</legend>
        {[['proximas', 'Solo a las próximas', 'Lo que ya está pendiente se queda como está.'], ['pendientes', `También a ${pendientes === 1 ? 'la que está pendiente' : `las ${pendientes} pendientes`}`, 'Cambian su importe, descripción, cuenta y categoría, no su fecha.']].map(([v, t, n]) => <label key={v} className="clear-both flex min-h-11 items-start gap-3 py-1.5"><input name="alcance" type="radio" value={v} className="mt-1 size-5 shrink-0 accent-azul" /><span>{t}<span className="block text-sm text-tenue">{n}</span></span></label>)}
        <p id="alcance-nota" role="alert" className="text-sm text-gasto-texto empty:hidden">{estado.campos?.alcance?.[0]}</p></fieldset> : <input type="hidden" name="alcance" value="proximas" />)}
      <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Programar'}</button></div>
    </form>
  )
}
