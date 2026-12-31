import 'server-only'
import { z } from 'zod'

const esquema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  BETTER_AUTH_URL: z.url(),
  ALLOWED_EMAILS: z.string().default(''),
  // 'true': cualquiera se registra, confirmando su correo. Necesita RESEND_API_KEY; sin ella sigue mandando la lista.
  OPEN_REGISTRATION: z.string().default(''),
  // Sin clave de correo la aplicación funciona, pero no puede recuperar contraseñas.
  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('Finanzas Pro <onboarding@resend.dev>'),
  EMAIL_API_URL: z.url().default('https://api.resend.com/emails'),
})

// Se valida al primer uso y no al importar, para que `next build` no necesite secretos.
let cache: z.infer<typeof esquema> | undefined
export function entorno() {
  if (cache) return cache
  const r = esquema.safeParse(process.env)
  if (!r.success) throw new Error('Configuración incompleta: ' + r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; '))
  return (cache = r.data)
}
