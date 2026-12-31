'use client'
import { Pencil, Plus, Receipt, Scale } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { formatoFecha } from '@/lib/fechas'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { MONEDAS } from '@/modules/cuentas/esquema'
import { accionCrearDeuda, accionEditarDeuda, accionPagarDeuda } from '@/modules/deudas/acciones'
import { FRECUENCIAS_PAGO } from '@/modules/deudas/esquema'
import type { Deuda } from '@/modules/deudas/servicio'
import { Dialogo } from './dialogo'
import { Campo, ErrorGeneral, useEnvio } from './formulario'
import { AjustarDeuda } from './tarjetas'

const dinero = (c: Catalogo, moneda: string, extra?: string | null) => c.cuentas.filter((x) => !x.isLiability && x.currency === moneda && (x.status === 'active' || x.id === extra))
type E = Parameters<typeof Campo>[0]['estado']

function Condiciones({ estado, d, catalogo, moneda }: { estado: E; d?: Deuda; catalogo: Catalogo; moneda: string }) {
  return <>
    <Campo nombre="installmentAmount" etiqueta="Cuota" estado={estado} ayuda="Déjala vacía si se paga de una sola vez.">{(p) => <input {...p} inputMode="decimal" placeholder="0.00" defaultValue={d?.cuota ?? ''} />}</Campo>
    <Campo nombre="paymentFrequency" etiqueta="Frecuencia de pago" estado={estado}>{(p) => <select {...p} defaultValue={d?.frecuencia ?? 'monthly'}>{Object.entries(FRECUENCIAS_PAGO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
    <Campo nombre="nextPaymentOn" etiqueta="Próxima cuota" estado={estado}>{(p) => <input {...p} type="date" defaultValue={d?.proxima ?? ''} />}</Campo>
    <Campo nombre="dueOn" etiqueta="Vencimiento final (opcional)" estado={estado}>{(p) => <input {...p} type="date" defaultValue={d?.vence ?? ''} />}</Campo>
    <Campo nombre="annualRate" etiqueta="Tasa anual % (opcional)" estado={estado} ayuda="Sirve para estimar el interés de cada cuota.">{(p) => <input {...p} inputMode="decimal" placeholder="Ej. 18" defaultValue={d?.tasa ?? ''} />}</Campo>
    <Campo nombre="payFromAccountId" etiqueta="Cuenta con la que pagas" estado={estado}>{(p) => <select {...p} key={moneda} defaultValue={d?.cuenta ?? ''}><option value="">Sin definir</option>{dinero(catalogo, moneda, d?.cuenta).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
  </>
}
const Basicos = ({ estado, d }: { estado: E; d?: Deuda }) => <>
  <Campo nombre="name" etiqueta="Nombre" estado={estado}>{(p) => <input {...p} maxLength={80} placeholder="Ej. Préstamo del carro" defaultValue={d?.name} />}</Campo>
  <Campo nombre="creditor" etiqueta="Acreedor" estado={estado}>{(p) => <input {...p} maxLength={80} placeholder="Banco o persona" defaultValue={d?.creditor} />}</Campo>
  <Campo nombre="originalAmount" etiqueta="Monto original" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="0.00" defaultValue={d?.original} />}</Campo></>

export function NuevaDeuda({ catalogo, hoy }: { catalogo: Catalogo; hoy: string }) {
  const router = useRouter()
  return <Dialogo boton={<><Plus size={20} aria-hidden />Nueva deuda</>} titulo="Nueva deuda" className="boton">{() => <Nueva catalogo={catalogo} hoy={hoy} alGuardar={(id) => router.push(`/deudas/${id}`)} />}</Dialogo>
}
function Nueva({ catalogo, hoy, alGuardar }: { catalogo: Catalogo; hoy: string; alGuardar: (id: string) => void }) {
  const { enviar, enviando, estado } = useEnvio(accionCrearDeuda, (r) => alGuardar(r.id!)), [moneda, setMoneda] = useState('DOP')
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><p className="text-tenue sm:col-span-2">Las tarjetas no van aquí: su deuda ya se cuenta en Tarjetas de crédito.</p><Basicos estado={estado} />
    <Campo nombre="owed" etiqueta="Lo que debes ahora" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="0.00" />}</Campo>
    <Campo nombre="currency" etiqueta="Moneda" estado={estado}>{(p) => <select {...p} value={moneda} onChange={(e) => setMoneda(e.target.value)}>{Object.entries(MONEDAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
    <Campo nombre="startsOn" etiqueta="Fecha inicial" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
    <Condiciones estado={estado} catalogo={catalogo} moneda={moneda} />
    <Campo nombre="depositTo" etiqueta="¿El dinero acaba de entrar a una cuenta?" estado={estado} className="sm:col-span-2" ayuda="Si eliges una, su saldo sube en lo que debes ahora, con la fecha inicial. No cuenta como ingreso.">{(p) => <select {...p} key={moneda} defaultValue=""><option value="">No, ya la tenía de antes</option>{dinero(catalogo, moneda).map((c) => <option key={c.id} value={c.id}>Sí, a {c.name}</option>)}</select>}</Campo>
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar deuda'}</button></div></form>
}

export function AccionesDeuda({ d, catalogo, hoy }: { d: Deuda; catalogo: Catalogo; hoy: string }) {
  return <>{d.status === 'active' && <Dialogo boton={<><Receipt size={18} aria-hidden />Registrar pago</>} titulo={`Pagar ${d.name}`} className="boton">{(cerrar) => <Pagar d={d} catalogo={catalogo} hoy={hoy} alGuardar={cerrar} />}</Dialogo>}
    <Dialogo boton={<><Scale size={18} aria-hidden />Ajustar pendiente</>} titulo="Ajustar balance pendiente">{(cerrar) => <AjustarDeuda id={d.id} alGuardar={cerrar} />}</Dialogo>
    <Dialogo boton={<><Pencil size={18} aria-hidden />Editar datos</>} titulo="Editar deuda">{(cerrar) => <Editar d={d} catalogo={catalogo} alGuardar={cerrar} />}</Dialogo></>
}
function Editar({ d, catalogo, alGuardar }: { d: Deuda; catalogo: Catalogo; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(accionEditarDeuda, alGuardar)
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="id" value={d.id} /><Basicos estado={estado} d={d} /><Condiciones estado={estado} d={d} catalogo={catalogo} moneda={d.currency} />
    <div className="grid gap-3 sm:col-span-2"><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>Guardar cambios</button></div></form>
}
function Pagar({ d, catalogo, hoy, alGuardar }: { d: Deuda; catalogo: Catalogo; hoy: string; alGuardar: () => void }) {
  const { enviar, enviando, estado } = useEnvio(accionPagarDeuda, alGuardar), cuentas = dinero(catalogo, d.currency), [extra, setExtra] = useState(false), cats = catalogo.categorias.filter((c) => c.kind === 'expense' && !c.archivada)
  if (!cuentas.length) return <p className="text-tenue">Necesitas una cuenta activa en {d.currency} para pagar.</p>
  return <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="debtId" value={d.id} />
    {d.cuota && <fieldset className="sm:col-span-2"><legend className="font-medium">¿Qué estás pagando?</legend><div className="mt-1 flex flex-wrap gap-x-6"><label className="flex min-h-11 items-center gap-2"><input type="radio" name="tipoPago" checked={!extra} onChange={() => setExtra(false)} className="size-5 accent-azul" />La cuota del {formatoFecha(d.proximoPago ?? d.proxima!)}</label><label className="flex min-h-11 items-center gap-2"><input type="radio" name="tipoPago" checked={extra} onChange={() => setExtra(true)} className="size-5 accent-azul" />Un abono extraordinario</label></div></fieldset>}
    {extra && <input type="hidden" name="isExtra" value="on" />}
    <Campo nombre="total" etiqueta={`Total pagado (${d.currency})`} estado={estado}>{(p) => <input {...p} key={String(extra)} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={extra ? '' : d.proximaCuota ?? d.pendiente} className="campo text-xl font-semibold tabular-nums" />}</Campo>
    <Campo nombre="interest" etiqueta="De eso, interés y cargos" estado={estado} ayuda={d.tasa && !extra ? 'Estimado con la tasa. Corrígelo según tu recibo.' : undefined}>{(p) => <input {...p} key={String(extra)} inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={extra ? '0.00' : d.proximoInteres ?? '0.00'} />}</Campo>
    <Campo nombre="accountId" etiqueta="Pagar desde" estado={estado}>{(p) => <select {...p} defaultValue={cuentas.some((c) => c.id === d.cuenta) ? d.cuenta! : (cuentas.find((c) => c.type !== 'savings') ?? cuentas[0]!).id}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
    <Campo nombre="paidOn" etiqueta="Fecha del pago" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
    <Campo nombre="categoryId" etiqueta="Categoría del interés" estado={estado}>{(p) => <select {...p} defaultValue={(cats.find((c) => c.name === 'Deudas') ?? cats[0])?.id ?? ''}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Campo>
    <Campo nombre="notes" etiqueta="Notas" estado={estado}>{(p) => <input {...p} maxLength={1000} />}</Campo>
    <div className="grid gap-3 sm:col-span-2"><p className="text-sm text-tenue">El capital baja la deuda y no cuenta como gasto. Solo el interés es gasto.</p><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar pago'}</button></div></form>
}
