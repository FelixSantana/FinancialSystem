import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const connectionString = process.env.MIGRATION_DATABASE_URL
if (!connectionString) throw new Error('Falta la variable MIGRATION_DATABASE_URL. Copia .env.example a .env.local.')
const cliente = new pg.Client({ connectionString })
await cliente.connect()
try {
  await migrate(drizzle(cliente), { migrationsFolder: new URL('../drizzle', import.meta.url).pathname })
  console.log('Migraciones aplicadas.')
} finally {
  await cliente.end()
}
