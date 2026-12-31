import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'

/** Texto y no objeto: los importes van y vuelven sin pasar por números de JavaScript. */
export const exportarDatos = async (tx: Tx) => (await tx.execute<{ t: string }>(sql`select export_backup() as t`)).rows[0]!.t
export const restaurarDatos = async (tx: Tx, contenido: string) => (await tx.execute<{ n: number }>(sql`select restore_backup(${contenido}) as n`)).rows[0]!.n
export const comprobantesDe = (texto: string) => (JSON.parse(texto) as { comprobantes: { id: string; movimiento: string; nombre: string }[] }).comprobantes
export const rutaComprobante = (c: { id: string }) => `comprobantes/${c.id}`
