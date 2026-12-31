// Crea (o actualiza) los dos roles limitados con los que funciona la aplicación.
// Usa las contraseñas que ya están en DATABASE_URL y AUTH_DATABASE_URL.
import pg from 'pg'

const requerida = (n: string) => {
  const v = process.env[n]
  if (!v) throw new Error(`Falta la variable ${n}. Copia .env.example a .env.local.`)
  return v
}

const cliente = new pg.Client({ connectionString: requerida('MIGRATION_DATABASE_URL') })
await cliente.connect()
try {
  for (const [variable, rol] of [['DATABASE_URL', 'finanzas_app'], ['AUTH_DATABASE_URL', 'finanzas_auth']] as const) {
    const url = new URL(requerida(variable))
    // En poolers como el de Supabase el usuario lleva un sufijo: finanzas_app.<proyecto>
    if (decodeURIComponent(url.username).split('.')[0] !== rol) throw new Error(`${variable} debe usar el rol ${rol}.`)
    const clave = decodeURIComponent(url.password)
    if (!clave) throw new Error(`${variable} no lleva contraseña.`)
    const existe = await cliente.query('select 1 from pg_roles where rolname = $1', [rol])
    await cliente.query(`${existe.rowCount ? 'alter' : 'create'} role ${rol} login password ${pg.escapeLiteral(clave)}`)
    console.log(`Rol ${rol} listo.`)
  }
} finally {
  await cliente.end()
}
