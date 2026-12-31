'use client'
import { accionAjustarSaldo, accionCrearCuenta, accionEditarCuenta } from '@/modules/cuentas/acciones'
import { ESTADOS_CUENTA, MONEDAS, TIPOS_CUENTA } from '@/modules/cuentas/esquema'
import { Campo, ErrorGeneral, useEnvio } from './formulario'

const Sobregiro = ({ activo }: { activo?: boolean }) => <label className="flex min-h-11 items-center gap-3"><input id="allowNegative" name="allowNegative" type="checkbox" defaultChecked={activo} className="size-5 accent-azul" />Permitir saldo negativo (sobregiro)</label>

export function NuevaCuenta({ hoy }: { hoy: string }) {
  const { enviar, enviando, estado } = useEnvio(accionCrearCuenta, (_, f) => f.reset())
  return (
    <form onSubmit={enviar} noValidate className="panel grid gap-4 p-6"><h2 className="text-lg font-bold">Nueva cuenta</h2>
      <Campo nombre="name" etiqueta="Nombre" estado={estado}>{(p) => <input {...p} maxLength={80} placeholder="Ej. Banco principal" />}</Campo>
      <Campo nombre="type" etiqueta="Tipo" estado={estado}>{(p) => <select {...p}>{Object.entries(TIPOS_CUENTA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
      <Campo nombre="institution" etiqueta="Institución (opcional)" estado={estado}>{(p) => <input {...p} maxLength={80} />}</Campo>
      <Campo nombre="currency" etiqueta="Moneda" estado={estado}>{(p) => <select {...p}>{Object.entries(MONEDAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
      <Campo nombre="openingBalance" etiqueta="Saldo inicial" estado={estado}>{(p) => <input {...p} inputMode="decimal" placeholder="0.00" />}</Campo>
      <Campo nombre="openedOn" etiqueta="Fecha del saldo inicial" estado={estado} ayuda="No podrás registrar pagos ni cobros anteriores a este día.">{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
      <Sobregiro /><ErrorGeneral estado={estado} /><button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar cuenta'}</button></form>
  )
}

export function EditarCuenta({ c }: { c: { id: string; name: string; institution: string | null; description: string | null; status: 'active' | 'inactive' | 'closed'; allowNegative: boolean } }) {
  const { enviar, enviando, estado } = useEnvio(accionEditarCuenta)
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4"><input type="hidden" name="id" value={c.id} />
      <Campo nombre="name" etiqueta="Nombre" estado={estado}>{(p) => <input {...p} maxLength={80} defaultValue={c.name} />}</Campo><Campo nombre="institution" etiqueta="Institución" estado={estado}>{(p) => <input {...p} maxLength={80} defaultValue={c.institution ?? ''} />}</Campo>
      <Campo nombre="description" etiqueta="Descripción" estado={estado}>{(p) => <input {...p} maxLength={300} defaultValue={c.description ?? ''} />}</Campo>
      <Campo nombre="status" etiqueta="Estado" estado={estado} ayuda="Inactiva conserva el saldo pero no admite movimientos. Para cerrarla, el saldo debe ser cero.">{(p) => <select {...p} defaultValue={c.status}>{Object.entries(ESTADOS_CUENTA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
      <Sobregiro activo={c.allowNegative} /><ErrorGeneral estado={estado} /><button className="boton-2" disabled={enviando}>Guardar cambios</button></form>
  )
}

export function AjustarSaldo({ id }: { id: string }) {
  const { enviar, enviando, estado } = useEnvio(accionAjustarSaldo, (_, f) => f.reset())
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4"><input type="hidden" name="id" value={id} />
      <Campo nombre="real" etiqueta="Saldo real" estado={estado} ayuda="Se registrará la diferencia como un ajuste.">{(p) => <input {...p} inputMode="decimal" placeholder="0.00" required />}</Campo>
      <Campo nombre="motivo" etiqueta="Motivo" estado={estado}>{(p) => <input {...p} maxLength={300} placeholder="Ej. Diferencia con el estado de cuenta" />}</Campo>
      <ErrorGeneral estado={estado} /><button className="boton-2" disabled={enviando}>Ajustar saldo</button></form>
  )
}
