'use client'
import { Check } from 'lucide-react'
import { accionEjecutar } from '@/modules/movimientos/acciones'
import { BotonAccion } from './formulario'

export const Confirmar = ({ id, ingreso, grande }: { id: string; ingreso: boolean; grande?: boolean }) =>
  <BotonAccion accion={() => accionEjecutar(id)} className={grande ? 'boton' : 'inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-md px-2 text-sm font-semibold text-enlace hover:bg-suave'}><Check size={grande ? 20 : 16} aria-hidden />{ingreso ? 'Marcar recibido' : 'Marcar pagado'}</BotonAccion>
