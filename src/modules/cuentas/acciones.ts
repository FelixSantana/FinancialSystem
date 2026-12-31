'use server'
import { z } from 'zod'
import { formatoDinero } from '@/lib/dinero'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'
import { ajuste, cambiosCuenta, nuevaCuenta } from './esquema'
import { ajustarSaldo, crearCuenta, editarCuenta } from './servicio'

export async function accionCrearCuenta(d: FormData): Promise<Estado> {
  const r = nuevaCuenta.safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => { await crearCuenta(tx, uid, r.data); return { ok: `La cuenta ${r.data.name} quedó registrada.` } })
}

export async function accionEditarCuenta(d: FormData): Promise<Estado> {
  const r = cambiosCuenta.extend({ id: z.uuid() }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  const { id, ...v } = r.data
  return escribir(async (tx) => { await editarCuenta(tx, id, v); return { ok: 'Cuenta actualizada.' } })
}

export async function accionAjustarSaldo(d: FormData): Promise<Estado> {
  const r = ajuste.extend({ id: z.uuid(), clave: z.uuid() }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  const { id, clave, real, motivo } = r.data, { hoy } = await contexto()
  return escribir(async (tx, uid) => (await ajustarSaldo(tx, uid, id, clave, real, motivo, hoy))
    ? { ok: `Saldo ajustado a ${formatoDinero(real, '').trim()}.` } : { ok: 'El saldo ya coincidía. No hizo falta ajustarlo.' })
}
