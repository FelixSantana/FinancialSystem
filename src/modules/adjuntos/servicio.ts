import { createHash } from 'node:crypto'
import { and, count, eq, isNull } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { transactionAttachments as a, transactions } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'

export const MAXIMO = 4 * 1024 * 1024

/** El tipo se decide por el contenido; el que declara el navegador no es de fiar. */
export function tipoReal(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf'
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return null
}

export async function guardarAdjunto(tx: Tx, userId: string, transactionId: string, nombre: string, content: Buffer, id?: string) {
  // Al restaurar una copia el comprobante trae su identificador: si ya está, no se repite.
  if (id && (await tx.select({ id: a.id }).from(a).where(eq(a.id, id))).length) return
  if (content.length > MAXIMO) throw new ErrorDeUso('El comprobante pesa más de 4 MB.')
  const mimeType = tipoReal(content)
  if (!mimeType) throw new ErrorDeUso('Adjunta un PDF o una imagen JPG, PNG o WebP.')
  const [m] = await tx.select({ id: transactions.id }).from(transactions).where(and(eq(transactions.id, transactionId), isNull(transactions.deletedAt)))
  if (!m) throw new ErrorDeUso('Ese movimiento ya no existe.')
  const [n] = await tx.select({ n: count() }).from(a).where(eq(a.transactionId, transactionId))
  if ((n?.n ?? 0) >= 5) throw new ErrorDeUso('Cada movimiento admite hasta 5 comprobantes.')
  await tx.insert(a).values({ ...(id && { id }), userId, transactionId, fileName: nombre.replace(/[\x00-\x1f\\/]/g, '_').slice(-120) || 'comprobante', mimeType, sizeBytes: content.length, sha256: createHash('sha256').update(content).digest('hex'), content })
}
export const leerAdjunto = async (tx: Tx, id: string) => (await tx.select().from(a).where(eq(a.id, id)))[0] ?? null
export const borrarAdjunto = (tx: Tx, id: string) => tx.delete(a).where(eq(a.id, id))
