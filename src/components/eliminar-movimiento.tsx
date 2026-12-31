'use client'
import { Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { accionEliminar } from '@/modules/movimientos/acciones'
import { BotonAccion } from './formulario'

export function EliminarMovimiento({ id, transferencia, volver }: { id: string; transferencia: boolean; volver: string }) {
  const router = useRouter()
  return <BotonAccion className="boton-2 text-gasto-texto" accion={() => accionEliminar(id)} alExito={() => router.replace(volver)} pregunta={transferencia ? '¿Eliminar esta transferencia?' : '¿Eliminar este movimiento?'} detalle={transferencia ? 'Se revertirá el saldo de las dos cuentas.' : 'Si ya afectó el saldo de la cuenta, se corregirá.'} confirmar="Eliminar"><Trash2 size={18} aria-hidden />Eliminar</BotonAccion>
}
