import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { isAPIError } from 'better-auth/api'
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { ErrorDeUso } from '@/lib/error-de-uso'
import { formatoFecha } from '@/lib/fechas'
import { leerAdjunto } from '@/modules/adjuntos/servicio'
import { comprobantesDe, exportarDatos, restaurarDatos, rutaComprobante } from '@/modules/respaldo/servicio'
import { registrarSuceso, restauracionBloqueada } from '@/modules/seguridad/servicio'
import { escribir } from '@/server/accion'
import { auth, sesion } from '@/server/auth'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'
import { entorno } from '@/server/entorno'
import { codigoPg, mensajeDeError } from '@/server/errores'

const descomprimir = promisify(gunzip), MAX_ENVIO = 4 * 1024 * 1024, MAX_DATOS = 80 * 1024 * 1024

/** Un zip con los datos y los comprobantes. Se envía por partes: ningún comprobante espera a los demás en memoria. */
export async function GET() {
  const s = await sesion()
  if (!s) return new Response('No encontrado', { status: 404 })
  const id = s.user.id
  try {
    const { hoy } = await contexto(), datos = await conUsuario(id, async (tx) => { const t = await exportarDatos(tx); await registrarSuceso(tx, 'backup_downloaded'); return t }), pendientes = comprobantesDe(datos)
    let zip: Zip
    const cuerpo = new ReadableStream<Uint8Array>({
      start(c) {
        zip = new Zip((e, parte, fin) => { if (e) c.error(e); else { c.enqueue(parte); if (fin) c.close() } })
        const agregar = (n: string, t: string) => { const f = new ZipDeflate(n, { level: 6 }); zip.add(f); f.push(strToU8(t), true) }
        agregar('LEEME.txt', `Copia de seguridad de Finanzas Pro del ${formatoFecha(hoy)}.\r\n\r\nPara restaurarla: Configuración, Copia de seguridad, Restaurar. Elige este archivo .zip sin descomprimirlo.\r\nContiene toda tu información financiera sin cifrar: guárdala en un lugar seguro.\r\n`)
        agregar('datos.json', datos)
      },
      async pull(c) {
        const p = pendientes.shift()
        if (!p) return zip.end()
        try {
          const a = await conUsuario(id, (tx) => leerAdjunto(tx, p.id))
          if (a) { const f = new ZipPassThrough(rutaComprobante(p)); zip.add(f); f.push(new Uint8Array(a.content), true) } else c.enqueue(new Uint8Array())
        } catch (e) { mensajeDeError(e); c.error(new Error('Copia interrumpida')) }
      },
    })
    return new Response(cuerpo, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="finanzas-pro-copia-${hoy}.zip"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
  } catch (e) { return new Response(mensajeDeError(e), { status: 500 }) }
}

const no = (error: string, status: number) => Response.json({ error }, { status })
/** Recibe datos.json comprimido. Pide la contraseña: reemplaza todo y una sesión olvidada abierta no debe bastar. */
export async function POST(peticion: Request) {
  if (peticion.headers.get('origin') !== new URL(entorno().BETTER_AUTH_URL).origin) return no('Origen no permitido.', 403)
  const s = await sesion()
  if (!s) return no('Tu sesión terminó. Entra de nuevo.', 401)
  if (Number(peticion.headers.get('content-length') ?? Infinity) > MAX_ENVIO + 20_000) return no('La copia es demasiado grande para restaurarla desde aquí.', 413)
  const d = await peticion.formData().catch(() => null), clave = d?.get('password'), archivo = d?.get('datos')
  if (typeof clave !== 'string' || !clave || clave.length > 128 || !(archivo instanceof File)) return no('Elige la copia y escribe tu contraseña.', 400)
  if (await conUsuario(s.user.id, restauracionBloqueada)) return no('Demasiados intentos. Espera 15 minutos.', 429)
  try { await auth().api.verifyPassword({ body: { password: clave }, headers: peticion.headers }) } catch (e) {
    if (!isAPIError(e)) return no(mensajeDeError(e), 500)
    await conUsuario(s.user.id, (tx) => registrarSuceso(tx, 'restore_denied'))
    return no('La contraseña no es correcta.', 403)
  }
  let texto: string
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(await descomprimir(Buffer.from(await archivo.arrayBuffer()), { maxOutputLength: MAX_DATOS })) } catch { return no('El archivo no es una copia de seguridad de Finanzas Pro.', 400) }
  const r = await escribir(async (tx) => {
    try { return { ok: `Copia restaurada: ${await restaurarDatos(tx, texto)} registros.` } } catch (e) {
      const { code } = codigoPg(e)
      if (code === '23505') return Promise.reject(new ErrorDeUso('Estos datos ya pertenecen a otra cuenta de esta misma aplicación.'))
      if (code && /^2[23]/.test(code)) return Promise.reject(new ErrorDeUso('La copia está incompleta o fue modificada. No se cambió nada.'))
      throw e
    }
  })
  return Response.json(r, { status: r.error ? 400 : 200 })
}
