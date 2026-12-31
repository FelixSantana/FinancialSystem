import 'server-only'
import { APIError } from 'better-auth/api'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { drizzle } from 'drizzle-orm/node-postgres'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import pg from 'pg'
import * as schema from '@/db/auth-schema'
import { entorno } from './entorno'

function crear() {
  const env = entorno()
  const permitidos = env.ALLOWED_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  const local = new URL(env.BETTER_AUTH_URL).hostname === 'localhost'
  return betterAuth({
    appName: 'Finanzas Pro',
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(new pg.Pool({ connectionString: env.AUTH_DATABASE_URL, max: 3 })), { provider: 'pg', schema, transaction: true }),
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 100 },
    databaseHooks: {
      user: {
        create: {
          // La app es personal: fuera de localhost, sin lista de correos nadie puede registrarse.
          before: async (u) => {
            if (permitidos.length ? !permitidos.includes(u.email.toLowerCase()) : !local)
              throw new APIError('FORBIDDEN', { message: 'Este correo no está autorizado para crear una cuenta.' })
          },
        },
      },
    },
    plugins: [nextCookies()], // debe ir de último
  })
}

const g = globalThis as unknown as { finanzasAuth?: ReturnType<typeof crear> }
export const auth = () => (g.finanzasAuth ??= crear())

export const sesion = cache(async () => auth().api.getSession({ headers: await headers() }))

// Toda página y toda acción privada empieza por aquí; el layout no basta como protección.
export async function exigirUsuario() {
  const s = await sesion()
  if (!s) redirect('/entrar')
  return s.user
}
