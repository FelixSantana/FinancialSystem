'use client'
import { ArrowDownToLine, Pencil, Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionCrearMeta, accionEditarMeta, accionMover } from '@/modules/metas/acciones'
import { PRIORIDADES } from '@/modules/metas/esquema'
import type { Meta } from '@/modules/metas/servicio'
import { Dialogo } from './dialogo'
import { Campo, ErrorGeneral, useEnvio } from './formulario'

const conDinero = (c: Catalogo, extra?: string) => c.cuentas.filter((x) => !x.isLiability && (x.status === 'active' || x.id === extra))

function Formulario({ m, catalogo, alGuardar }: { m?: Meta; catalogo: Catalogo; alGuardar: (id?: string) => void }) {
  const { enviar, enviando, estado } = useEnvio(m ? accionEditarMeta : accionCrearMeta, (r) => alGuardar(r.id)), cuentas = conDinero(catalogo, m?.accountId)
  if (!cuentas.length) return <p className="text-tenue">Primero registra la cuenta donde guardarás el dinero, en Cuentas.</p>
  const ahorro = cuentas.find((c) => c.type === 'savings') ?? cuentas[0]!
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">{m && <input type="hidden" name="id" value={m.id} />}
    <Campo nombre="name" etiqueta="Nombre" estado={estado}>{(p) => <input {...p} maxLength={80} placeholder="Ej. Fondo de emergencia" defaultValue={m?.name} />}</Campo>
    <Campo nombre="targetAmount" etiqueta="Cantidad objetivo" estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={m?.objetivo} />}</Campo>
    <Campo nombre="targetOn" etiqueta="Fecha objetivo (opcional)" estado={estado}>{(p) => <input {...p} type="date" defaultValue={m?.fecha ?? ''} />}</Campo>
    <Campo nombre="priority" etiqueta="Prioridad" estado={estado}>{(p) => <select {...p} defaultValue={m?.priority ?? 2}>{Object.entries(PRIORIDADES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
    <Campo nombre="accountId" etiqueta="Cuenta donde guardas el dinero" estado={estado}>{(p) => <select {...p} defaultValue={m?.accountId ?? ahorro.id}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
    {m && <Campo nombre="status" etiqueta="Estado" estado={estado} ayuda="Cancelarla libera lo apartado; el dinero sigue en tu cuenta.">{(p) => <select {...p} defaultValue={m.status === 'achieved' ? 'active' : m.status}><option value="active">{m.status === 'achieved' ? 'Cumplida' : 'Activa'}</option><option value="paused">En pausa</option><option value="cancelled">Cancelada</option></select>}</Campo>}
    <Campo nombre="description" etiqueta="Descripción" estado={estado} className="sm:col-span-2">{(p) => <input {...p} maxLength={300} defaultValue={m?.description ?? ''} />}</Campo>
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : m ? 'Guardar cambios' : 'Crear meta'}</button></div></form>
}
export function NuevaMeta({ catalogo }: { catalogo: Catalogo }) {
  const router = useRouter()
  return <Dialogo boton={<><Plus size={20} aria-hidden />Nueva meta</>} titulo="Nueva meta de ahorro" className="boton">{() => <Formulario catalogo={catalogo} alGuardar={(id) => router.push(`/metas/${id}`)} />}</Dialogo>
}
export const AccionesMeta = ({ m, catalogo, hoy }: { m: Meta; catalogo: Catalogo; hoy: string }) => <>
  {m.status !== 'cancelled' && <Dialogo boton={<><Plus size={18} aria-hidden />Aportar</>} titulo={`Aportar a ${m.name}`} className="boton">{(cerrar) => <Mover m={m} tipo="aportar" catalogo={catalogo} hoy={hoy} alGuardar={cerrar} />}</Dialogo>}
  {m.status !== 'cancelled' && Number(m.ahorrado) > 0 && <Dialogo boton={<><ArrowDownToLine size={18} aria-hidden />Retirar</>} titulo={`Retirar de ${m.name}`}>{(cerrar) => <Mover m={m} tipo="retirar" catalogo={catalogo} hoy={hoy} alGuardar={cerrar} />}</Dialogo>}
  <Dialogo boton={<><Pencil size={18} aria-hidden />Editar meta</>} titulo="Editar meta">{(cerrar) => <Formulario m={m} catalogo={catalogo} alGuardar={() => cerrar()} />}</Dialogo></>

function Mover({ m, tipo, catalogo, hoy, alGuardar }: { m: Meta; tipo: 'aportar' | 'retirar'; catalogo: Catalogo; hoy: string; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(accionMover, alGuardar), cuentas = conDinero(catalogo), aporta = tipo === 'aportar', otras = cuentas.filter((c) => c.id !== m.accountId)
  const [cuenta, setCuenta] = useState(aporta ? otras.find((c) => c.currency === m.currency)?.id ?? m.accountId : m.accountId), misma = cuenta === m.accountId, moneda = cuentas.find((c) => c.id === cuenta)?.currency ?? m.currency
  const sale = aporta ? moneda : m.currency, llega = aporta ? m.currency : moneda
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="goalId" value={m.id} /><input type="hidden" name="tipo" value={tipo} />
    <Campo nombre="otherAccountId" etiqueta={aporta ? '¿De dónde sale?' : '¿A dónde va?'} estado={estado} className="sm:col-span-2" ayuda={misma ? (aporta ? 'El dinero no se mueve: solo se aparta para esta meta.' : 'El dinero no se mueve: deja de estar apartado.') : `Se registrará una transferencia ${aporta ? 'a' : 'desde'} ${m.cuenta}.`}>{(p) => <select {...p} value={cuenta} onChange={(e) => setCuenta(e.target.value)}><option value={m.accountId}>{aporta ? 'Ya está en' : 'Se queda en'} {m.cuenta}</option>{otras.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
    <Campo nombre="amount" etiqueta={`Importe (${sale})`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={aporta ? m.porMes ?? '' : ''} className="campo text-xl font-semibold tabular-nums" />}</Campo>
    {sale !== llega && <Campo nombre="toAmount" etiqueta={`Llega (${llega})`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" />}</Campo>}
    <Campo nombre="occurredOn" etiqueta="Fecha" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
    <Campo nombre="notes" etiqueta="Notas" estado={estado} className="sm:col-span-2">{(p) => <input {...p} maxLength={300} />}</Campo>
    <div className="grid gap-3 sm:col-span-2"><p className="text-sm text-tenue">No cuenta como ingreso ni como gasto.</p><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : aporta ? 'Registrar aporte' : 'Registrar retiro'}</button></div></form>
}
