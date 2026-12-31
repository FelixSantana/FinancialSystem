import { ErrorDeUso } from '../lib/error-de-uso.ts'

// Traduce errores de PostgreSQL a mensajes útiles. Lo desconocido se registra en el
// servidor y a la persona solo le llega un texto genérico.
const MENSAJES: Record<string, string> = {
  FP001: 'La cuenta no tiene saldo suficiente para esta operación.',
  FP002: 'La cuenta está inactiva o cerrada.',
  FP003: 'Un movimiento recibido o pagado no puede tener fecha futura. Déjalo pendiente.',
  FP004: 'La fecha es anterior a la apertura de la cuenta.',
  FP005: 'La categoría no corresponde a este tipo de movimiento.',
  FP006: 'El pago es mayor que el balance pendiente de la deuda.',
  FP007: 'Este registro fue eliminado y ya no se puede modificar.',
  FP008: 'Esta operación ya se registró con otros datos. Recarga la página.',
  FP009: 'La transferencia no cuadra entre las dos cuentas.',
  FP010: 'Para cerrar la cuenta, su saldo debe ser cero.',
  FP011: 'El tipo de cuenta no permite esta operación.',
  FP013: 'La cuenta de la meta no tiene ese dinero libre: ya está apartado o no alcanza.',
  FP014: 'La meta quedaría con un ahorro negativo.',
  FP015: 'El archivo no es una copia de seguridad de Finanzas Pro.',
  FP016: 'La copia está incompleta o fue modificada: sus cuentas no cuadran. No se cambió nada.',
  FP012: 'Un compromiso solo queda ejecutado cuando confirmas su movimiento.',
}
const UNICOS: Record<string, string> = {
  accounts_name_uq: 'Ya tienes una cuenta con ese nombre.',
  budgets_period_uq: 'Ya tienes un presupuesto de ese período para la categoría. Edita el que existe.',
  budgets_start_uq: 'Ya tienes un presupuesto para esa categoría y esas fechas.',
  categories_name_uq: 'Ya tienes una categoría con ese nombre.',
  subcategories_name_uq: 'Esa categoría ya tiene una subcategoría con ese nombre.',
  payment_methods_name_uq: 'Ya tienes un método de pago con ese nombre.',
}

export function codigoPg(e: unknown): { code?: string; constraint?: string } {
  for (let x = e as { code?: string; constraint?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x)
    if (typeof x.code === 'string' && /^[0-9A-Z]{5}$/.test(x.code)) return x
  return {}
}

export function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorDeUso) return e.message
  const { code, constraint } = codigoPg(e)
  const m = (code && MENSAJES[code]) || (code === '23505' && constraint && UNICOS[constraint])
  if (m) return m
  // Sin parámetros de la consulta: podrían contener importes o descripciones.
  console.error('Error no previsto', { code, constraint, tipo: e instanceof Error ? e.name : typeof e })
  return 'No se pudo completar la operación. No se guardó ningún cambio.'
}
