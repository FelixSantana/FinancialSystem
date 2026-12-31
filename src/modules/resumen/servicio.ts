import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'

export type Resumen = { currency: string; book: string; reserved: string; committed: string; available: string; expected_income: string; projected: string; owed: string }

export async function resumenFinanciero(tx: Tx, hasta: string) {
  return (await tx.execute<Resumen>(sql`select * from financial_summary(${hasta}::date)`)).rows
}
