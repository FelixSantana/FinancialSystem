import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'

export type Suceso = 'password_changed' | 'password_reset' | 'sessions_closed' | 'backup_downloaded' | 'restore_denied' | 'delete_denied'
export const registrarSuceso = (tx: Tx, s: Suceso) => tx.execute(sql`select log_security_event(${s})`)

const TABLAS: Record<string, string> = { accounts: 'Cuenta', transactions: 'Movimiento', transfers: 'Transferencia', recurring_rules: 'Programación', scheduled_occurrences: 'Fecha programada', credit_cards: 'Tarjeta', debts: 'Deuda', debt_payments: 'Pago de deuda', savings_goals: 'Meta', savings_contributions: 'Aporte a meta', exchange_rates: 'Tasa de cambio', budgets: 'Presupuesto', users: 'Preferencias' }
const ACCIONES: Record<string, string> = { insert: 'creación', update: 'cambio', soft_delete: 'eliminación', delete: 'eliminación' }
const SUCESOS: Record<string, string> = { password_changed: 'Contraseña cambiada', password_reset: 'Contraseña restablecida por correo', sessions_closed: 'Otras sesiones cerradas', backup_downloaded: 'Copia de seguridad descargada', backup_restored: 'Copia de seguridad restaurada', delete_denied: 'Intento de eliminar la cuenta con contraseña incorrecta', restore_denied: 'Intento de restaurar con contraseña incorrecta' }

/** Lo último que quedó registrado. Lo que el sistema programa solo no aparece: taparía lo que hizo la persona. */
// Los sucesos de seguridad van aparte para que un cambio masivo no los tape.
export async function actividad(tx: Tx, zona: string, limite = 30) {
  const { rows } = await tx.execute<{ id: string; tabla: string; accion: string; nombre: string | null; cuando: string }>(sql`
    select id, table_name as tabla, action as accion, coalesce(after ->> 'description', after ->> 'name', before ->> 'description', before ->> 'name') as nombre, to_char(created_at at time zone ${zona}, 'DD/MM/YYYY HH24:MI') as cuando
    from (select * from (select * from audit_logs where table_name = 'security' order by created_at desc limit 10) s
      union all select * from (select * from audit_logs where table_name not in ('security', 'scheduled_occurrences') order by created_at desc limit ${limite}) o) x
    order by created_at desc, id`)
  return rows.map((r) => ({ id: r.id, cuando: r.cuando, nombre: r.nombre, texto: r.tabla === 'security' ? SUCESOS[r.accion] ?? 'Seguridad' : `${TABLAS[r.tabla] ?? 'Registro'}: ${ACCIONES[r.accion] ?? 'cambio'}` }))
}
/** Adivinar la contraseña desde una sesión abierta: cinco fallos en 15 minutos bloquean restaurar y eliminar. */
export const intentosAgotados = async (tx: Tx) => (await tx.execute<{ n: number }>(sql`select count(*)::int as n from audit_logs where table_name = 'security' and action in ('restore_denied', 'delete_denied') and created_at > now() - interval '15 minutes'`)).rows[0]!.n >= 5
/** Borra para siempre todo lo de quien está identificado en la transacción, credenciales incluidas. */
export const eliminarCuenta = (tx: Tx) => tx.execute(sql`select delete_account()`)
