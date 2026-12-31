import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { conUsuario, crearDb, type Tx } from '../src/db/con-usuario.ts'
import { crearCuenta } from '../src/modules/cuentas/servicio.ts'
import { codigoPg } from '../src/server/errores.ts'
import { BASE, urlDe } from './preparar.ts'

export function abrir() {
  const pool = new pg.Pool({ connectionString: urlDe('finanzas_app_test'), max: 10 }), acceso = new pg.Pool({ connectionString: urlDe('finanzas_auth_test'), max: 2 }), dueno = new pg.Pool({ connectionString: BASE, max: 1 })
  const db = crearDb(pool)
  const como = <T>(u: string, fn: (tx: Tx) => Promise<T>) => conUsuario(db, u, fn)
  return {
    pool, acceso, dueno, db, como,
    cerrar: () => Promise.all([pool.end(), acceso.end(), dueno.end()]),
    usuario: async () => { const id = randomUUID(); await acceso.query('insert into auth."user" (id, name, email) values ($1, $2, $3)', [id, 'Prueba', `${id}@ejemplo.test`]); return id },
    cuenta: (u: string, saldo = '1000.00', extra: Partial<Parameters<typeof crearCuenta>[2]> = {}) => como(u, (tx) => crearCuenta(tx, u, { name: randomUUID(), institution: null, description: null, type: 'bank', currency: 'DOP', openedOn: '2026-01-01', allowNegative: false, openingBalance: saldo, ...extra })),
    sinDeriva: async () => (await dueno.query('select * from account_balance_drift')).rows,
  }
}
export const falla = async (p: Promise<unknown>) => { try { await p } catch (e) { return codigoPg(e).code ?? (e as Error).message } return 'sin-error' }
