'use client'
import { Pencil, Plus, Receipt, Scale } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionAjustarSaldo } from '@/modules/cuentas/acciones'
import { ESTADOS_CUENTA, MONEDAS } from '@/modules/cuentas/esquema'
import { accionCrearTarjeta, accionEditarTarjeta, accionPagarTarjeta } from '@/modules/tarjetas/acciones'
import type { Tarjeta } from '@/modules/tarjetas/servicio'
import { Dialogo } from './dialogo'
import { Campo, ErrorGeneral, useEnvio } from './formulario'
import { FormularioMovimiento } from './formulario-movimiento'

function CamposTarjeta({ estado, t }: { estado: Parameters<typeof Campo>[0]['estado']; t?: Tarjeta }) {
  return <>
    <Campo nombre="name" etiqueta="Nombre" estado={estado}>{(p) => <input {...p} maxLength={80} placeholder="Ej. Visa Gold" defaultValue={t?.name} />}</Campo>
    <Campo nombre="institution" etiqueta="Banco emisor" estado={estado}>{(p) => <input {...p} maxLength={80} defaultValue={t?.institution ?? ''} />}</Campo>
    <Campo nombre="creditLimit" etiqueta="Límite de crédito" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="0.00" defaultValue={t?.limite} />}</Campo>
    <Campo nombre="annualRate" etiqueta="Tasa anual % (opcional)" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="Ej. 60" defaultValue={t?.tasa ?? ''} />}</Campo>
    <Campo nombre="closingDay" etiqueta="Día de corte" estado={estado} ayuda="En los meses cortos se usa el último día.">{(p) => <input {...p} type="number" min={1} max={31} defaultValue={t?.corteDia} />}</Campo>
    <Campo nombre="dueDay" etiqueta="Día límite de pago" estado={estado}>{(p) => <input {...p} type="number" min={1} max={31} defaultValue={t?.pagoDia} />}</Campo>
  </>
}

export function NuevaTarjeta({ hoy }: { hoy: string }) {
  const router = useRouter()
  return <Dialogo boton={<><Plus size={20} aria-hidden />Nueva tarjeta</>} titulo="Nueva tarjeta de crédito" className="boton">{() => <Nueva hoy={hoy} alGuardar={(id) => router.push(`/tarjetas/${id}`)} />}</Dialogo>
}
function Nueva({ hoy, alGuardar }: { hoy: string; alGuardar: (id: string) => void }) {
  const { enviar, enviando, estado } = useEnvio(accionCrearTarjeta, (r) => alGuardar(r.id!))
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><CamposTarjeta estado={estado} />
    <Campo nombre="currency" etiqueta="Moneda" estado={estado}>{(p) => <select {...p}>{Object.entries(MONEDAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
    <Campo nombre="owed" etiqueta="Lo que debes ahora" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="0.00" />}</Campo>
    <Campo nombre="openedOn" etiqueta="Fecha de esa deuda" estado={estado} className="sm:col-span-2" ayuda="Si ya te llegó el estado de cuenta, usa la fecha del último corte para que la deuda aparezca como pago por vencer.">{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar tarjeta'}</button></div></form>
}

export function AccionesTarjeta({ t, catalogo, hoy }: { t: Tarjeta; catalogo: Catalogo; hoy: string }) {
  return <>
    {t.status === 'active' && <><Dialogo boton={<><Plus size={18} aria-hidden />Registrar consumo</>} titulo={`Consumo con ${t.name}`} className="boton">{(cerrar) => <FormularioMovimiento clase="expense" catalogo={catalogo} hoy={hoy} cuentaInicial={t.id} alGuardar={cerrar} />}</Dialogo>
      <Dialogo boton={<><Receipt size={18} aria-hidden />Pagar tarjeta</>} titulo={`Pagar ${t.name}`}>{(cerrar) => <Pagar t={t} catalogo={catalogo} hoy={hoy} alGuardar={cerrar} />}</Dialogo>
      <Dialogo boton={<><Scale size={18} aria-hidden />Ajustar deuda</>} titulo="Ajustar deuda">{(cerrar) => <AjustarDeuda id={t.id} alGuardar={cerrar} />}</Dialogo></>}
    <Dialogo boton={<><Pencil size={18} aria-hidden />Editar datos</>} titulo="Editar tarjeta">{(cerrar) => <Editar t={t} alGuardar={cerrar} />}</Dialogo>
  </>
}
function Editar({ t, alGuardar }: { t: Tarjeta; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(accionEditarTarjeta, alGuardar)
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="id" value={t.id} /><CamposTarjeta estado={estado} t={t} />
    <Campo nombre="status" etiqueta="Estado" estado={estado} className="sm:col-span-2" ayuda="Para cerrarla, la deuda debe ser cero.">{(p) => <select {...p} defaultValue={t.status}>{Object.entries(ESTADOS_CUENTA).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select>}</Campo>
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>Guardar cambios</button></div></form>
}
function Pagar({ t, catalogo, hoy, alGuardar }: { t: Tarjeta; catalogo: Catalogo; hoy: string; alGuardar: () => void }) {
  const cuentas = catalogo.cuentas.filter((c) => !c.isLiability && c.status === 'active'), [de, setDe] = useState((cuentas.find((c) => c.currency === t.currency && c.type !== 'savings') ?? cuentas.find((c) => c.currency === t.currency) ?? cuentas[0])?.id ?? '')
  const { enviar, enviando, estado } = useEnvio(accionPagarTarjeta, alGuardar), moneda = cuentas.find((c) => c.id === de)?.currency ?? t.currency
  if (!cuentas.length) return <p className="text-tenue">Necesitas una cuenta activa de efectivo o banco para pagar.</p>
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="cardId" value={t.id} />
    <Campo nombre="fromAccountId" etiqueta="Pagar desde" estado={estado}>{(p) => <select {...p} value={de} onChange={(e) => setDe(e.target.value)}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
    <Campo nombre="occurredOn" etiqueta="Fecha del pago" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
    <Campo nombre="fromAmount" etiqueta={`Importe (${moneda})`} estado={estado}>{(p) => <input {...p} key={String(moneda === t.currency)} inputMode="decimal" autoComplete="off" defaultValue={moneda !== t.currency ? '' : Number(t.porPagar) > 0 ? t.porPagar : Number(t.usado) > 0 ? t.usado : ''} placeholder="0.00" className="campo text-xl font-semibold tabular-nums" />}</Campo>
    {moneda !== t.currency && <Campo nombre="toAmount" etiqueta={`Se abona a la tarjeta (${t.currency})`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" />}</Campo>}
    <Campo nombre="notes" etiqueta="Notas" estado={estado} className="sm:col-span-2">{(p) => <input {...p} maxLength={1000} />}</Campo>
    <div className="grid gap-3 sm:col-span-2"><p className="text-sm text-tenue">El pago baja la deuda y el saldo de la cuenta. No cuenta como gasto: los consumos ya se contaron.</p><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar pago'}</button></div></form>
}
export function AjustarDeuda({ id, alGuardar }: { id: string; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(accionAjustarSaldo, alGuardar)
  return <form onSubmit={enviar} noValidate className="grid gap-4"><input type="hidden" name="id" value={id} />
    <Campo nombre="real" etiqueta="Lo que debes en realidad" estado={estado} ayuda="Se registrará la diferencia como un ajuste documentado.">{(p) => <input {...p} inputMode="decimal" placeholder="0.00" />}</Campo>
    <Campo nombre="motivo" etiqueta="Motivo" estado={estado}>{(p) => <input {...p} maxLength={300} placeholder="Ej. Diferencia con el estado de cuenta" />}</Campo><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>Ajustar deuda</button></form>
}
