'use client'
import { useActionState } from 'react'
import { accionCrearCuenta, type EstadoFormulario } from '@/modules/cuentas/acciones'
import { MONEDAS, TIPOS_CUENTA } from '@/modules/cuentas/esquema'

export function FormularioCuenta({ hoy }: { hoy: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoFormulario, FormData>(accionCrearCuenta, {})
  const v = estado.valores ?? {}
  const error = (k: string) => estado.campos?.[k]?.[0]
  const props = (k: string) => ({ id: k, name: k, defaultValue: v[k], className: 'campo', 'aria-invalid': !!error(k), 'aria-describedby': error(k) ? `${k}-error` : undefined })
  const aviso = (k: string) => error(k) && <span id={`${k}-error`} className="mt-1 block text-sm font-normal text-gasto-texto">{error(k)}</span>
  return (
    <form action={enviar} className="panel grid gap-4 p-6">
      <h2 className="text-lg font-bold">Nueva cuenta</h2>
      <label className="font-medium">Nombre<input {...props('name')} required maxLength={80} placeholder="Ej. Banco principal" />{aviso('name')}</label>
      <label className="font-medium">Tipo<select {...props('type')} key={`t${v.type}`} defaultValue={v.type || 'cash'}>{Object.entries(TIPOS_CUENTA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>{aviso('type')}</label>
      <label className="font-medium">Institución (opcional)<input {...props('institution')} maxLength={80} />{aviso('institution')}</label>
      <label className="font-medium">Moneda<select {...props('currency')} key={`m${v.currency}`} defaultValue={v.currency || 'DOP'}>{Object.entries(MONEDAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>{aviso('currency')}</label>
      <label className="font-medium">Saldo inicial<input {...props('openingBalance')} inputMode="decimal" placeholder="0.00" />{aviso('openingBalance')}</label>
      <label className="font-medium">Fecha del saldo inicial<input {...props('openedOn')} type="date" required max={hoy} defaultValue={v.openedOn || hoy} />{aviso('openedOn')}</label>
      <label className="flex min-h-11 items-center gap-3"><input id="allowNegative" name="allowNegative" type="checkbox" defaultChecked={v.allowNegative === 'on'} className="size-5 accent-azul" />Permitir saldo negativo (sobregiro)</label>
      <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar cuenta'}</button>
      <p role="status" className="text-ingreso-texto empty:hidden">{estado.ok}</p><p role="alert" className="text-gasto-texto empty:hidden">{estado.error}</p>
    </form>
  )
}
