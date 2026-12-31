'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { exigirUsuario } from '@/server/auth'
import { conUsuario } from '@/server/db'
import { mensajeDeError } from '@/server/errores'
import { nuevaCuenta } from './esquema'
import { crearCuenta } from './servicio'

export type EstadoFormulario = { ok?: string; error?: string; campos?: Record<string, string[] | undefined>; valores?: Record<string, string> }

export async function accionCrearCuenta(_: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const usuario = await exigirUsuario()
  const t = (k: string) => { const v = datos.get(k); return typeof v === 'string' ? v : '' }
  const valores = { name: t('name'), institution: t('institution'), type: t('type'), currency: t('currency'), openingBalance: t('openingBalance'), openedOn: t('openedOn'), allowNegative: t('allowNegative') }
  const r = nuevaCuenta.safeParse({ ...valores, allowNegative: valores.allowNegative === 'on' })
  if (!r.success) return { error: 'Revisa los campos marcados.', campos: z.flattenError(r.error).fieldErrors, valores }
  try {
    await conUsuario(usuario.id, (tx) => crearCuenta(tx, usuario.id, r.data))
  } catch (e) {
    return { error: mensajeDeError(e), valores }
  }
  revalidatePath('/', 'layout')
  return { ok: `La cuenta ${r.data.name} quedó registrada.` }
}
