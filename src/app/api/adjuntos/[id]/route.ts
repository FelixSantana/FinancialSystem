import { z } from 'zod'
import { leerAdjunto } from '@/modules/adjuntos/servicio'
import { sesion } from '@/server/auth'
import { conUsuario } from '@/server/db'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion(), id = z.uuid().safeParse((await params).id)
  const a = s && id.success ? await conUsuario(s.user.id, (tx) => leerAdjunto(tx, id.data)) : null
  if (!a) return new Response('No encontrado', { status: 404 })
  return new Response(new Uint8Array(a.content), { headers: {
    'Content-Type': a.mimeType, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.fileName).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } })
}
