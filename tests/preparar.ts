// Recrea por completo la base de PRUEBAS. Se niega a tocar cualquier base cuyo nombre no termine en _test.
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

export const BASE = process.env.TEST_DATABASE_URL ?? 'postgresql://finanzas_owner:owner@localhost:5432/finanzas_test'
export const CLAVE = 'solo-pruebas'
export const urlDe = (rol: string) => { const u = new URL(BASE); u.username = rol; u.password = CLAVE; return u.href }

export default async function preparar() {
  if (!new URL(BASE).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL debe apuntar a una base terminada en _test')
  const c = new pg.Client({ connectionString: BASE })
  await c.connect()
  // Roles propios de las pruebas: heredan los permisos reales sin cambiar sus contraseñas.
  await c.query('drop schema if exists auth cascade; drop schema if exists drizzle cascade; drop schema public cascade; create schema public')
  for (const rol of ['finanzas_app', 'finanzas_auth']) {
    if (!(await c.query('select 1 from pg_roles where rolname = $1', [rol])).rowCount) await c.query(`create role ${rol} login`)
    if (!(await c.query('select 1 from pg_roles where rolname = $1', [`${rol}_test`])).rowCount) await c.query(`create role ${rol}_test login password '${CLAVE}' in role ${rol}`)
  }
  await migrate(drizzle(c), { migrationsFolder: './drizzle' })
  await c.end()
}
