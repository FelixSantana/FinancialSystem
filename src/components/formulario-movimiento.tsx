'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionCrearMovimiento, accionEditarMovimiento, accionTransferir } from '@/modules/movimientos/acciones'
import { TIPOS_CARGO, TIPOS_GASTO } from '@/modules/movimientos/esquema'
import { Campo, ErrorGeneral, useEnvio } from './formulario'

type Clase = 'income' | 'expense'
export type Inicial = { id?: string; description: string; amount: string; occurredOn: string; accountId: string; categoryId: string | null; subcategoryId: string | null; paymentMethodId: string | null; status: 'pending' | 'completed' | 'cancelled'; expenseType: string | null; chargeType?: string | null; incomeSource: string | null; isUncertain?: boolean; notes: string | null }
const ULTIMA = 'finanzas:ultima-cuenta'

export function FormularioMovimiento({ clase, catalogo, hoy, fecha: fechaInicial = hoy, inicial, cuentaInicial, alGuardar }: { cuentaInicial?: string; fecha?: string; clase: Clase; catalogo: Catalogo; hoy: string; inicial?: Inicial; alGuardar?: () => void }) {
  const router = useRouter(), gasto = clase === 'expense', editando = !!inicial?.id
  const cuentas = catalogo.cuentas.filter((c) => (c.status === 'active' && c.type !== 'loan') || c.id === inicial?.accountId)
  const [fecha, setFecha] = useState(inicial?.occurredOn ?? fechaInicial), [estadoMov, setEstadoMov] = useState(inicial?.status ?? (fechaInicial > hoy ? 'pending' : 'completed'))
  const [cuenta, setCuenta] = useState(inicial?.accountId ?? cuentaInicial ?? (cuentas.find((c) => !c.isLiability) ?? cuentas[0])?.id ?? ''), [categoria, setCategoria] = useState(inicial?.categoryId ?? '')
  // Solo es una comodidad de este navegador: preselecciona la cuenta usada la última vez.
  useEffect(() => { if (inicial || cuentaInicial) return; try { const u = localStorage.getItem(ULTIMA); if (u && cuentas.some((c) => c.id === u)) setCuenta(u) } catch {} }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const { enviar, enviando, estado } = useEnvio(editando ? accionEditarMovimiento : accionCrearMovimiento, (r) => {
    try { localStorage.setItem(ULTIMA, cuenta) } catch {}
    if (alGuardar) alGuardar(); else router.push(`/movimientos/${inicial?.id ?? r.id}`)
  })
  const esTarjeta = catalogo.cuentas.find((c) => c.id === cuenta)?.type === 'credit_card', opcion = (c: (typeof cuentas)[number]) => <option key={c.id} value={c.id}>{c.name}</option>
  const futuro = fecha > hoy, subs = catalogo.subcategorias.filter((s) => s.categoryId === categoria && (!s.archivada || s.id === inicial?.subcategoryId))
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="kind" value={clase} />{inicial?.id && <input type="hidden" name="id" value={inicial.id} />}
      <Campo nombre="amount" etiqueta={`Importe (${catalogo.cuentas.find((c) => c.id === cuenta)?.currency ?? 'DOP'})`} estado={estado}>{(p) => <input {...p} autoFocus={!editando} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={inicial?.amount} className="campo text-xl font-semibold tabular-nums" />}</Campo>
      <Campo nombre="description" etiqueta="Descripción" estado={estado}>{(p) => <input {...p} maxLength={160} autoComplete="off" placeholder={gasto ? 'Ej. Supermercado' : 'Ej. Salario'} defaultValue={inicial?.description} />}</Campo>
      <Campo nombre="categoryId" etiqueta="Categoría" estado={estado}>{(p) => <select {...p} value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Elige una</option>{catalogo.categorias.filter((c) => c.kind === clase && (!c.archivada || c.id === inicial?.categoryId)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
      <Campo nombre="accountId" etiqueta={gasto ? 'Cuenta de origen' : 'Cuenta de destino'} estado={estado}>{(p) => <select {...p} value={cuenta} onChange={(e) => setCuenta(e.target.value)}>{cuentas.filter((c) => !c.isLiability).map(opcion)}{cuentas.some((c) => c.isLiability) && <optgroup label={gasto ? 'Tarjetas de crédito' : 'Reembolso a tarjeta'}>{cuentas.filter((c) => c.isLiability).map(opcion)}</optgroup>}</select>}</Campo>
      {gasto && esTarjeta && <Campo nombre="chargeType" etiqueta="Tipo de cargo" estado={estado} ayuda="Sube la deuda de la tarjeta; no descuenta de tu banco.">{(p) => <select {...p} defaultValue={inicial?.chargeType ?? 'purchase'}>{Object.entries(TIPOS_CARGO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>}
      <Campo nombre="occurredOn" etiqueta="Fecha" estado={estado}>{(p) => <input {...p} type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); if (e.target.value > hoy && estadoMov === 'completed') setEstadoMov('pending') }} />}</Campo>
      <Campo nombre="status" etiqueta="Estado" estado={estado} ayuda={estadoMov === 'pending' ? 'No cambia el saldo hasta que lo confirmes.' : undefined}>{(p) => <select {...p} value={estadoMov} onChange={(e) => setEstadoMov(e.target.value as typeof estadoMov)}><option value="completed" disabled={futuro}>{gasto ? esTarjeta ? 'Cargado' : 'Pagado' : 'Recibido'}</option><option value="pending">Pendiente</option><option value="cancelled">Cancelado</option></select>}</Campo>
      {!gasto && estadoMov === 'pending' && <label className="flex min-h-11 items-center gap-2 sm:col-span-2"><input name="isUncertain" type="checkbox" defaultChecked={inicial?.isUncertain} className="size-5 accent-azul" />No es seguro que llegue</label>}
      <details open={!!inicial} className="sm:col-span-2"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-enlace">Más detalles</summary>
        <div className="grid gap-4 pt-2 sm:grid-cols-2">
          {gasto ? <Campo nombre="expenseType" etiqueta="Tipo de gasto" estado={estado}>{(p) => <select {...p} defaultValue={inicial?.expenseType ?? 'variable'}>{Object.entries(TIPOS_GASTO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
            : <Campo nombre="incomeSource" etiqueta="Fuente del ingreso" estado={estado}>{(p) => <input {...p} maxLength={120} placeholder="Ej. Empresa o cliente" defaultValue={inicial?.incomeSource ?? ''} />}</Campo>}
          <Campo nombre="paymentMethodId" etiqueta={gasto ? 'Método de pago' : 'Método de recepción'} estado={estado}>{(p) => <select {...p} defaultValue={inicial?.paymentMethodId ?? ''}><option value="">Sin especificar</option>{catalogo.metodos.filter((m) => !m.archivada || m.id === inicial?.paymentMethodId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Campo>
          {subs.length > 0 && <Campo nombre="subcategoryId" etiqueta="Subcategoría" estado={estado}>{(p) => <select {...p} key={categoria} defaultValue={categoria === inicial?.categoryId ? inicial.subcategoryId ?? '' : ''}><option value="">Ninguna</option>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Campo>}
          <Campo nombre="notes" etiqueta="Notas" estado={estado} className="sm:col-span-2">{(p) => <textarea {...p} rows={2} maxLength={1000} defaultValue={inicial?.notes ?? ''} className="campo h-auto py-2 font-normal" />}</Campo>
        </div>
      </details>
      <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : editando ? 'Guardar cambios' : gasto ? 'Guardar gasto' : 'Guardar ingreso'}</button></div>
    </form>
  )
}

export function FormularioTransferencia({ catalogo, hoy, fecha = hoy, alGuardar }: { fecha?: string; catalogo: Catalogo; hoy: string; alGuardar: () => void }) {
  const cuentas = catalogo.cuentas.filter((c) => c.status === 'active' && !c.isLiability)
  const [de, setDe] = useState(cuentas[0]?.id ?? ''), [a, setA] = useState(cuentas[1]?.id ?? '')
  const { enviar, enviando, estado } = useEnvio(accionTransferir, alGuardar)
  const mDe = cuentas.find((c) => c.id === de)?.currency, mA = cuentas.find((c) => c.id === a)?.currency
  if (cuentas.length < 2) return <p className="text-tenue">Para transferir necesitas al menos dos cuentas activas.</p>
  const opciones = cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
      <Campo nombre="fromAccountId" etiqueta="Sale de" estado={estado}>{(p) => <select {...p} value={de} onChange={(e) => setDe(e.target.value)}>{opciones}</select>}</Campo>
      <Campo nombre="toAccountId" etiqueta="Entra en" estado={estado}>{(p) => <select {...p} value={a} onChange={(e) => setA(e.target.value)}>{opciones}</select>}</Campo>
      <Campo nombre="fromAmount" etiqueta={`Importe (${mDe})`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" className="campo text-xl font-semibold tabular-nums" />}</Campo>
      {mDe !== mA && <Campo nombre="toAmount" etiqueta={`Llega (${mA})`} estado={estado} ayuda="Lo que realmente recibe la cuenta de destino.">{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" className="campo text-xl font-semibold tabular-nums" />}</Campo>}
      <Campo nombre="occurredOn" etiqueta="Fecha" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={fecha > hoy ? hoy : fecha} />}</Campo>
      <Campo nombre="notes" etiqueta="Notas" estado={estado} className="sm:col-span-2">{(p) => <input {...p} maxLength={1000} />}</Campo>
      <div className="grid gap-3 sm:col-span-2"><p className="text-sm text-tenue">Una transferencia entre tus cuentas no cuenta como ingreso ni como gasto.</p><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Transferir'}</button></div>
    </form>
  )
}
