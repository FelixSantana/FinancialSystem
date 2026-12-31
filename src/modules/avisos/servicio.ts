import { and, count, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { notifications as n, scheduledOccurrences as o } from '../../db/schema.ts'

/** Olvida los avisos de algo que vuelve a estar por resolver, para que puedan salir otra vez. */
export const olvidarAvisos = (tx: Tx, entidad: string) => tx.delete(n).where(eq(n.entityId, entidad))
export const refrescarAvisos = (tx: Tx) => tx.execute(sql`select refresh_notifications()`)
export const sinLeer = async (tx: Tx) => (await tx.select({ n: count() }).from(n).where(isNull(n.readAt)))[0]!.n
export const listarAvisos = (tx: Tx) => tx.select({ id: n.id, type: n.type, title: n.title, body: n.body, entityType: n.entityType, entityId: n.entityId, ruleId: o.ruleId, readAt: n.readAt, createdAt: n.createdAt })
  .from(n).leftJoin(o, eq(o.id, n.entityId)).orderBy(sql`${n.readAt} is not null`, desc(n.createdAt), desc(n.dueOn)).limit(100)
/** Sin `id`, marca todos. */
export const marcarLeido = (tx: Tx, id?: string) => tx.update(n).set({ readAt: new Date() }).where(and(isNull(n.readAt), id ? eq(n.id, id) : undefined))
