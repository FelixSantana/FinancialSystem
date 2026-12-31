import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type pg from 'pg'
import * as schema from './schema.ts'

export const crearDb = (pool: pg.Pool) => drizzle(pool, { schema })
export type Db = ReturnType<typeof crearDb>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// Única puerta a los datos financieros. Fija el usuario solo durante esta transacción
// (set_config local), así funciona con poolers y ninguna conexión arrastra identidad.
export function conUsuario<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!userId) throw new Error('conUsuario requiere un usuario')
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`)
    return fn(tx)
  })
}
