import 'server-only'
import { z } from 'zod'

const esquema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  BETTER_AUTH_URL: z.url(),
  ALLOWED_EMAILS: z.string().default(''),
})

// Se valida al primer uso y no al importar, para que `next build` no necesite secretos.
let cache: z.infer<typeof esquema> | undefined
export function entorno() {
  if (cache) return cache
  const r = esquema.safeParse(process.env)
  if (!r.success) throw new Error('Configuración incompleta: ' + r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; '))
  return (cache = r.data)
}
