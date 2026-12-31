import 'server-only'
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { drizzle } from 'drizzle-orm/node-postgres'
import { headers } from 'next/headers'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import pg from 'pg'
import * as schema from '@/db/auth-schema'
import { registrarSuceso, type Suceso } from '@/modules/seguridad/servicio'
import { correoActivo, enviarCorreo } from './correo'
import { conUsuario } from './db'
import { entorno } from './entorno'
import { mensajeDeError } from './errores'

/** Anotar un suceso nunca debe impedir la operación que lo causó. */
const anotar = (id: string, s: Suceso) => conUsuario(id, (tx) => registrarSuceso(tx, s)).catch(mensajeDeError)

const avisarCambio = (email: string) => enviarCorreo(email, 'Tu contraseña cambió', 'La contraseña de Finanzas Pro se acaba de cambiar. Si no fuiste tú, restablécela ahora desde la página de entrada.')

function crear() {
  const env = entorno()
  const permitidos = env.ALLOWED_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  const local = new URL(env.BETTER_AUTH_URL).hostname === 'localhost'
  return betterAuth({
    appName: 'Finanzas Pro',
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(new pg.Pool({ connectionString: env.AUTH_DATABASE_URL, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 })), { provider: 'pg', schema, transaction: true }),
    emailAndPassword: {
      enabled: true, minPasswordLength: 12, maxPasswordLength: 128, resetPasswordTokenExpiresIn: 3600, revokeSessionsOnPasswordReset: true,
      ...(correoActivo() && { sendResetPassword: async ({ user, token }: { user: { email: string }; token: string }) => enviarCorreo(user.email, 'Restablece tu contraseña', 'Pediste cambiar la contraseña de Finanzas Pro. El enlace sirve una sola vez y vence en una hora. Si no fuiste tú, ignora este mensaje: tu contraseña no cambió.', { texto: 'Elegir otra contraseña', url: `${env.BETTER_AUTH_URL}/restablecer?token=${encodeURIComponent(token)}` }) }),
      onPasswordReset: async ({ user }) => { await anotar(user.id, 'password_reset'); after(() => avisarCambio(user.email)) },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 100, customRules: { '/change-password': { window: 60, max: 5 }, '/request-password-reset': { window: 300, max: 3 }, '/reset-password': { window: 60, max: 5 } } },
    // El correo sale después de responder: el tiempo de respuesta no revela si la cuenta existe.
    advanced: { backgroundTasks: { handler: (p: Promise<unknown>) => after(() => p) } },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const u = ctx.context.session?.user
        if (!u || isAPIError(ctx.context.returned)) return
        if (ctx.path === '/change-password') { await anotar(u.id, 'password_changed'); after(() => avisarCambio(u.email)) }
        if (ctx.path === '/revoke-other-sessions') await anotar(u.id, 'sessions_closed')
      }),
    },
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

/** Sesiones vigentes, sin sus claves: al navegador solo llega lo que se muestra. */
export async function sesionesDe(userId: string, actual: string) {
  const l = await (await auth().$context).internalAdapter.listSessions(userId)
  return l.map((s) => ({ id: s.id, actual: s.token === actual, desde: s.createdAt, ip: s.ipAddress ?? null, agente: s.userAgent ?? '' })).sort((a, b) => Number(b.actual) - Number(a.actual) || +b.desde - +a.desde)
}

// Toda página y toda acción privada empieza por aquí; el layout no basta como protección.
export async function exigirUsuario() {
  const s = await sesion()
  if (!s) redirect('/entrar')
  return s.user
}
