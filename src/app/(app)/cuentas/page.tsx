import { FormularioCuenta } from '@/components/formulario-cuenta'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha, hoyEn } from '@/lib/fechas'
import { TIPOS_CUENTA } from '@/modules/cuentas/esquema'
import { listarCuentas } from '@/modules/cuentas/servicio'
import { exigirUsuario } from '@/server/auth'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Cuentas' }

export default async function Cuentas() {
  const usuario = await exigirUsuario()
  const cuentas = await conUsuario(usuario.id, listarCuentas)
  return (
    <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section><h1 className="text-2xl font-bold">Cuentas</h1>
        {cuentas.length ? <ul className="panel mt-5 divide-y divide-borde">{cuentas.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 p-5"><div className="min-w-0"><p className="font-semibold break-words">{c.name}</p><p className="text-sm text-tenue">{[TIPOS_CUENTA[c.type as keyof typeof TIPOS_CUENTA], c.institution, `desde el ${formatoFecha(c.openedOn)}`].filter(Boolean).join(', ')}</p></div><p className="text-xl font-bold tabular-nums">{formatoDinero(c.currentBalance, c.currency)}</p></li>
        ))}</ul> : <p className="panel mt-5 p-6 text-tenue">Todavía no hay cuentas. Registra la primera con el formulario.</p>}
      </section>
      <FormularioCuenta hoy={hoyEn()} />
    </div>
  )
}
