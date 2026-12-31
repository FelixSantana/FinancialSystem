import 'server-only'
import { z } from 'zod'

const esquema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  BETTER_AUTH_URL: z.url(),
  ALLOWED_EMAILS: z.string().default(''),
  // 'true': cualquiera se registra, y se ignora ALLOWED_EMAILS. Si además hay RESEND_API_KEY, tiene que confirmar su correo.
  OPEN_REGISTRATION: z.string().default(''),
  // Nombre y correo públicos del responsable. Sin los dos, los términos y la privacidad no se publican.
  LEGAL_NAME: z.string().trim().default(''),
  LEGAL_EMAIL: z.union([z.literal(''), z.email()]).default(''),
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
