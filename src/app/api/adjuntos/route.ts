import { z } from 'zod'
import { guardarAdjunto, MAXIMO } from '@/modules/adjuntos/servicio'
import { escribir } from '@/server/accion'
import { sesion } from '@/server/auth'
import { entorno } from '@/server/entorno'

export async function POST(peticion: Request) {
  if (peticion.headers.get('origin') !== new URL(entorno().BETTER_AUTH_URL).origin) return Response.json({ error: 'Origen no permitido.' }, { status: 403 })
  if (!(await sesion())) return Response.json({ error: 'Tu sesión terminó. Entra de nuevo.' }, { status: 401 })
  if (Number(peticion.headers.get('content-length') ?? Infinity) > MAXIMO + 20_000) return Response.json({ error: 'El comprobante pesa más de 4 MB.' }, { status: 413 })
  const d = await peticion.formData().catch(() => null)
  const id = z.uuid().safeParse(d?.get('movimiento')), archivo = d?.get('archivo'), propio = z.uuid().optional().safeParse(d?.get('id') ?? undefined)
  if (!id.success || !propio.success || !(archivo instanceof File) || !archivo.size) return Response.json({ error: 'Elige un archivo.' }, { status: 400 })
  const contenido = Buffer.from(await archivo.arrayBuffer())
  const r = await escribir(async (tx, uid) => { await guardarAdjunto(tx, uid, id.data, archivo.name, contenido, propio.data); return { ok: 'Comprobante adjuntado.' } })
  return Response.json(r, { status: r.error ? 400 : 200 })
}
