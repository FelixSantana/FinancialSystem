import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, categories, paymentMethods, subcategories } from '../../db/schema.ts'

/** Todo lo que necesitan los formularios y filtros. Incluye lo archivado para poder leer el historial. */
export async function leerCatalogo(tx: Tx) {
  return {
    cuentas: await tx.select({ id: accounts.id, name: accounts.name, type: accounts.type, currency: accounts.currency, status: accounts.status, isDemo: accounts.isDemo, isLiability: accounts.isLiability }).from(accounts).orderBy(asc(accounts.name)),
    categorias: await tx.select({ id: categories.id, name: categories.name, kind: categories.kind, archivada: sql<boolean>`${categories.archivedAt} is not null` }).from(categories).orderBy(asc(categories.name)),
    subcategorias: await tx.select({ id: subcategories.id, name: subcategories.name, categoryId: subcategories.categoryId, archivada: sql<boolean>`${subcategories.archivedAt} is not null` }).from(subcategories).orderBy(asc(subcategories.name)),
    metodos: await tx.select({ id: paymentMethods.id, name: paymentMethods.name, archivada: sql<boolean>`${paymentMethods.archivedAt} is not null` }).from(paymentMethods).orderBy(asc(paymentMethods.name)),
  }
}
export type Catalogo = Awaited<ReturnType<typeof leerCatalogo>>

const TABLAS = { categoria: categories, subcategoria: subcategories, metodo: paymentMethods }
export type TipoCatalogo = keyof typeof TABLAS

/** Agregar un nombre que estaba archivado lo recupera con todo su historial. */
export async function agregarAlCatalogo(tx: Tx, userId: string, tipo: TipoCatalogo, name: string, padre: { kind?: 'income' | 'expense'; categoryId?: string; tipo?: string }) {
  const tabla = TABLAS[tipo]
  const mismo = and(sql`lower(${tabla.name}) = lower(${name})`, isNotNull(tabla.archivedAt),
    tipo === 'categoria' ? eq(categories.kind, padre.kind!) : tipo === 'subcategoria' ? eq(subcategories.categoryId, padre.categoryId!) : undefined)
  const [previo] = await tx.select({ id: tabla.id }).from(tabla).where(mismo).limit(1)
  if (previo) await tx.update(tabla).set({ archivedAt: null, name }).where(eq(tabla.id, previo.id))
  else if (tipo === 'categoria') await tx.insert(categories).values({ userId, name, kind: padre.kind! })
  else if (tipo === 'subcategoria') await tx.insert(subcategories).values({ userId, name, categoryId: padre.categoryId! })
  else await tx.insert(paymentMethods).values({ userId, name })
}
export const renombrarEnCatalogo = (tx: Tx, tipo: TipoCatalogo, id: string, name: string) => tx.update(TABLAS[tipo]).set({ name }).where(eq(TABLAS[tipo].id, id))
export const archivarEnCatalogo = (tx: Tx, tipo: TipoCatalogo, id: string) => tx.update(TABLAS[tipo]).set({ archivedAt: new Date() }).where(and(inArray(TABLAS[tipo].id, [id]), isNull(TABLAS[tipo].archivedAt)))
