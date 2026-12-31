// Modelo financiero. Convenciones:
//  - Todo importe es NUMERIC(18,2) y viaja a TypeScript como texto, nunca como float.
//  - Toda tabla lleva user_id y toda referencia entre tablas propias es compuesta
//    (user_id, id): la base rechaza por sí sola enlazar datos de dos usuarios.
//  - Las reglas que Drizzle no expresa (RLS, triggers, permisos) están en
//    drizzle/0001_reglas_financieras.sql.
import { sql } from 'drizzle-orm'
import {
  boolean, char, check, customType, date, foreignKey, index, integer, jsonb, numeric, pgEnum, pgTable,
  primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core'
import { user as authUser } from './auth-schema.ts'

const dinero = (nombre: string) => numeric(nombre, { precision: 18, scale: 2 })
const instante = (nombre: string) => timestamp(nombre, { withTimezone: true })
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' })
const id = () => uuid('id').primaryKey().defaultRandom()
const dueno = () => text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' })
const tiempos = () => ({
  createdAt: instante('created_at').notNull().defaultNow(),
  updatedAt: instante('updated_at').notNull().defaultNow(),
})

export const accountType = pgEnum('account_type', ['cash', 'checking', 'savings', 'bank', 'wallet', 'other', 'credit_card', 'loan'])
export const accountStatus = pgEnum('account_status', ['active', 'inactive', 'closed'])
export const categoryKind = pgEnum('category_kind', ['income', 'expense'])
export const transactionKind = pgEnum('transaction_kind', ['opening', 'income', 'expense', 'transfer_out', 'transfer_in', 'adjustment'])
export const transactionStatus = pgEnum('transaction_status', ['pending', 'completed', 'cancelled'])
export const expenseType = pgEnum('expense_type', ['fixed', 'variable', 'extraordinary', 'personal', 'professional'])
export const chargeType = pgEnum('charge_type', ['purchase', 'interest', 'fee'])
export const transferPurpose = pgEnum('transfer_purpose', ['internal', 'card_payment', 'debt_payment', 'savings'])
export const frequency = pgEnum('frequency', ['daily', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual', 'custom'])
export const intervalUnit = pgEnum('interval_unit', ['day', 'week', 'month', 'year'])
export const occurrenceStatus = pgEnum('occurrence_status', ['scheduled', 'pending', 'executed', 'skipped', 'cancelled'])
export const debtStatus = pgEnum('debt_status', ['active', 'paid', 'cancelled'])
export const budgetPeriod = pgEnum('budget_period', ['monthly', 'quarterly', 'custom'])
export const goalStatus = pgEnum('goal_status', ['active', 'paused', 'achieved', 'cancelled'])
export const themePreference = pgEnum('theme_preference', ['light', 'dark', 'system'])

export const currencies = pgTable('currencies', {
  code: char('code', { length: 3 }).primaryKey(),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
})

export const users = pgTable('users', {
  id: text('id').primaryKey().references(() => authUser.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  baseCurrency: char('base_currency', { length: 3 }).notNull().default('DOP').references(() => currencies.code),
  timeZone: text('time_zone').notNull().default('America/Santo_Domingo'),
  dateFormat: text('date_format').notNull().default('DD/MM/YYYY'),
  theme: themePreference('theme').notNull().default('light'),
  reminderDays: smallint('reminder_days').array().notNull().default(sql`'{7,3,1}'`),
  // Último día en que se generaron ocurrencias y avisos para este usuario.
  syncedOn: date('synced_on'),
  ...tiempos(),
})

// Tasa manual o importada por usuario: 1 from_currency = rate to_currency.
export const exchangeRates = pgTable('exchange_rates', {
  id: id(),
  userId: dueno(),
  fromCurrency: char('from_currency', { length: 3 }).notNull().references(() => currencies.code),
  toCurrency: char('to_currency', { length: 3 }).notNull().references(() => currencies.code),
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull(),
  validOn: date('valid_on').notNull(),
  ...tiempos(),
}, (t) => [
  unique('exchange_rates_day_uq').on(t.userId, t.fromCurrency, t.toCurrency, t.validOn),
  check('exchange_rates_valid', sql`${t.rate} > 0 and ${t.fromCurrency} <> ${t.toCurrency}`),
])

// Efectivo, bancos, tarjetas y préstamos comparten libro. En tarjetas y préstamos el
// saldo es negativo mientras se deba. current_balance solo lo mueve el trigger del libro.
export const accounts = pgTable('accounts', {
  id: id(),
  userId: dueno(),
  name: text('name').notNull(),
  institution: text('institution'),
  type: accountType('type').notNull(),
  isLiability: boolean('is_liability').notNull().generatedAlwaysAs(sql`type in ('credit_card', 'loan')`),
  currency: char('currency', { length: 3 }).notNull().default('DOP').references(() => currencies.code),
  currentBalance: dinero('current_balance').notNull().default('0'),
  allowNegative: boolean('allow_negative').notNull().default(false),
  openedOn: date('opened_on').notNull(),
  status: accountStatus('status').notNull().default('active'),
  description: text('description'),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  unique('accounts_owner_uq').on(t.userId, t.id),
  unique('accounts_owner_currency_uq').on(t.userId, t.id, t.currency),
  uniqueIndex('accounts_name_uq').on(t.userId, sql`lower(${t.name})`).where(sql`${t.status} <> 'closed'`),
  check('accounts_name_present', sql`length(trim(${t.name})) between 1 and 80`),
])

export const categories = pgTable('categories', {
  id: id(),
  userId: dueno(),
  kind: categoryKind('kind').notNull(),
  name: text('name').notNull(),
  archivedAt: instante('archived_at'),
  ...tiempos(),
}, (t) => [
  unique('categories_owner_uq').on(t.userId, t.id),
  uniqueIndex('categories_name_uq').on(t.userId, t.kind, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
  check('categories_name_present', sql`length(trim(${t.name})) between 1 and 60`),
])

export const subcategories = pgTable('subcategories', {
  id: id(),
  userId: dueno(),
  categoryId: uuid('category_id').notNull(),
  name: text('name').notNull(),
  archivedAt: instante('archived_at'),
  ...tiempos(),
}, (t) => [
  unique('subcategories_owner_uq').on(t.userId, t.categoryId, t.id),
  uniqueIndex('subcategories_name_uq').on(t.categoryId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
  foreignKey({ name: 'subcategories_category_fk', columns: [t.userId, t.categoryId], foreignColumns: [categories.userId, categories.id] }),
])

export const paymentMethods = pgTable('payment_methods', {
  id: id(),
  userId: dueno(),
  name: text('name').notNull(),
  archivedAt: instante('archived_at'),
  ...tiempos(),
}, (t) => [
  unique('payment_methods_owner_uq').on(t.userId, t.id),
  uniqueIndex('payment_methods_name_uq').on(t.userId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
])

// Una operación entre cuentas propias. Siempre tiene exactamente dos movimientos
// (salida y entrada); lo comprueba un trigger diferido al confirmar la transacción.
export const transfers = pgTable('transfers', {
  id: id(),
  userId: dueno(),
  purpose: transferPurpose('purpose').notNull().default('internal'),
  fromAccountId: uuid('from_account_id').notNull(),
  toAccountId: uuid('to_account_id').notNull(),
  fromAmount: dinero('from_amount').notNull(),
  toAmount: dinero('to_amount').notNull(),
  transferredOn: date('transferred_on').notNull(),
  notes: text('notes'),
  idempotencyKey: uuid('idempotency_key').notNull(),
  deletedAt: instante('deleted_at'),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  unique('transfers_owner_uq').on(t.userId, t.id),
  unique('transfers_idempotency_uq').on(t.userId, t.idempotencyKey),
  foreignKey({ name: 'transfers_from_fk', columns: [t.userId, t.fromAccountId], foreignColumns: [accounts.userId, accounts.id] }),
  foreignKey({ name: 'transfers_to_fk', columns: [t.userId, t.toAccountId], foreignColumns: [accounts.userId, accounts.id] }),
  check('transfers_valid', sql`${t.fromAccountId} <> ${t.toAccountId} and ${t.fromAmount} > 0 and ${t.toAmount} > 0`),
])

export const recurringRules = pgTable('recurring_rules', {
  id: id(),
  userId: dueno(),
  kind: categoryKind('kind').notNull(),
  description: text('description').notNull(),
  amount: dinero('amount').notNull(),
  isVariableAmount: boolean('is_variable_amount').notNull().default(false),
  accountId: uuid('account_id').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  categoryId: uuid('category_id'),
  frequency: frequency('frequency').notNull(),
  intervalCount: integer('interval_count').notNull().default(1),
  intervalUnit: intervalUnit('interval_unit').notNull(),
  // Día original (1-31). Se conserva para que un cobro del 31 vuelva al 31 después de febrero.
  anchorDay: smallint('anchor_day'),
  startsOn: date('starts_on').notNull(),
  // Desde cuándo se generan ocurrencias: cambia al editar o reanudar, sin tocar el historial.
  generateFrom: date('generate_from').notNull(),
  endsOn: date('ends_on'),
  createsPending: boolean('creates_pending').notNull().default(true),
  isUncertain: boolean('is_uncertain').notNull().default(false),
  reminderDays: smallint('reminder_days').array(),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: instante('deleted_at'),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  unique('recurring_rules_owner_uq').on(t.userId, t.id),
  foreignKey({ name: 'recurring_rules_account_fk', columns: [t.userId, t.accountId, t.currency], foreignColumns: [accounts.userId, accounts.id, accounts.currency] }),
  foreignKey({ name: 'recurring_rules_category_fk', columns: [t.userId, t.categoryId], foreignColumns: [categories.userId, categories.id] }),
  check('recurring_rules_valid', sql`${t.amount} > 0 and ${t.intervalCount} between 1 and 366 and (${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}) and (${t.anchorDay} is null or ${t.anchorDay} between 1 and 31)`),
])

// La clave (regla, fecha) hace imposible generar dos veces la misma ocurrencia.
export const scheduledOccurrences = pgTable('scheduled_occurrences', {
  id: id(),
  userId: dueno(),
  ruleId: uuid('rule_id').notNull(),
  dueOn: date('due_on').notNull(),
  amount: dinero('amount').notNull(),
  // Copia de la programación al generarla: editarla después no cambia lo que ya existe.
  accountId: uuid('account_id').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  categoryId: uuid('category_id'),
  description: text('description').notNull(),
  status: occurrenceStatus('status').notNull().default('scheduled'),
  resolvedAt: instante('resolved_at'),
  ...tiempos(),
}, (t) => [
  unique('occurrences_owner_uq').on(t.userId, t.id),
  unique('occurrences_rule_day_uq').on(t.ruleId, t.dueOn),
  index('occurrences_due_idx').on(t.userId, t.status, t.dueOn),
  foreignKey({ name: 'occurrences_rule_fk', columns: [t.userId, t.ruleId], foreignColumns: [recurringRules.userId, recurringRules.id] }),
  foreignKey({ name: 'occurrences_account_fk', columns: [t.userId, t.accountId, t.currency], foreignColumns: [accounts.userId, accounts.id, accounts.currency] }),
  foreignKey({ name: 'occurrences_category_fk', columns: [t.userId, t.categoryId], foreignColumns: [categories.userId, categories.id] }),
  check('occurrences_amount', sql`${t.amount} > 0`),
])

// El libro. Es la única fuente de los saldos.
export const transactions = pgTable('transactions', {
  id: id(),
  userId: dueno(),
  accountId: uuid('account_id').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  kind: transactionKind('kind').notNull(),
  direction: smallint('direction').notNull(),
  amount: dinero('amount').notNull(),
  signedAmount: dinero('signed_amount').notNull().generatedAlwaysAs(sql`amount * direction`),
  status: transactionStatus('status').notNull(),
  occurredOn: date('occurred_on').notNull(),
  description: text('description').notNull(),
  categoryId: uuid('category_id'),
  subcategoryId: uuid('subcategory_id'),
  paymentMethodId: uuid('payment_method_id'),
  expenseType: expenseType('expense_type'),
  chargeType: chargeType('charge_type'),
  incomeSource: text('income_source'),
  // Un ingreso pendiente que quizá no llegue. La proyección puede dejarlo fuera.
  isUncertain: boolean('is_uncertain').notNull().default(false),
  notes: text('notes'),
  transferId: uuid('transfer_id'),
  occurrenceId: uuid('occurrence_id'),
  idempotencyKey: uuid('idempotency_key').notNull(),
  completedAt: instante('completed_at'),
  deletedAt: instante('deleted_at'),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  unique('transactions_owner_uq').on(t.userId, t.id),
  unique('transactions_idempotency_uq').on(t.userId, t.idempotencyKey),
  uniqueIndex('transactions_occurrence_uq').on(t.occurrenceId).where(sql`${t.deletedAt} is null`),
  uniqueIndex('transactions_opening_uq').on(t.accountId).where(sql`${t.kind} = 'opening' and ${t.deletedAt} is null`),
  uniqueIndex('transactions_transfer_leg_uq').on(t.transferId, t.kind).where(sql`${t.deletedAt} is null`),
  index('transactions_date_idx').on(t.userId, t.occurredOn.desc(), t.id).where(sql`${t.deletedAt} is null`),
  index('transactions_account_idx').on(t.accountId, t.occurredOn.desc()).where(sql`${t.deletedAt} is null`),
  index('transactions_category_idx').on(t.userId, t.categoryId, t.occurredOn).where(sql`${t.deletedAt} is null`),
  index('transactions_status_idx').on(t.userId, t.status, t.occurredOn).where(sql`${t.deletedAt} is null`),
  foreignKey({ name: 'transactions_account_fk', columns: [t.userId, t.accountId, t.currency], foreignColumns: [accounts.userId, accounts.id, accounts.currency] }),
  foreignKey({ name: 'transactions_category_fk', columns: [t.userId, t.categoryId], foreignColumns: [categories.userId, categories.id] }),
  foreignKey({ name: 'transactions_subcategory_fk', columns: [t.userId, t.categoryId, t.subcategoryId], foreignColumns: [subcategories.userId, subcategories.categoryId, subcategories.id] }),
  foreignKey({ name: 'transactions_method_fk', columns: [t.userId, t.paymentMethodId], foreignColumns: [paymentMethods.userId, paymentMethods.id] }),
  foreignKey({ name: 'transactions_transfer_fk', columns: [t.userId, t.transferId], foreignColumns: [transfers.userId, transfers.id] }),
  foreignKey({ name: 'transactions_occurrence_fk', columns: [t.userId, t.occurrenceId], foreignColumns: [scheduledOccurrences.userId, scheduledOccurrences.id] }),
  check('transactions_amount', sql`${t.amount} > 0`),
  check('transactions_description', sql`length(trim(${t.description})) between 1 and 160`),
  check('transactions_direction', sql`case ${t.kind} when 'income' then ${t.direction} = 1 when 'transfer_in' then ${t.direction} = 1 when 'expense' then ${t.direction} = -1 when 'transfer_out' then ${t.direction} = -1 else ${t.direction} in (1, -1) end`),
  check('transactions_transfer', sql`(${t.kind} in ('transfer_in', 'transfer_out')) = (${t.transferId} is not null)`),
  check('transactions_settled_kinds', sql`${t.kind} in ('income', 'expense') or ${t.status} = 'completed'`),
  check('transactions_completed_at', sql`(${t.status} = 'completed') = (${t.completedAt} is not null)`),
  check('transactions_adjustment_reason', sql`${t.kind} <> 'adjustment' or length(trim(coalesce(${t.notes}, ''))) >= 5`),
  check('transactions_categorized', sql`${t.categoryId} is null or ${t.kind} in ('income', 'expense')`),
  check('transactions_subcategory', sql`${t.subcategoryId} is null or ${t.categoryId} is not null`),
])

export const transactionAttachments = pgTable('transaction_attachments', {
  id: id(),
  userId: dueno(),
  transactionId: uuid('transaction_id').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: char('sha256', { length: 64 }).notNull(),
  // En la base y no en un almacén externo: lo protege la misma RLS que al movimiento.
  content: bytea('content').notNull(),
  createdAt: instante('created_at').notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'attachments_transaction_fk', columns: [t.userId, t.transactionId], foreignColumns: [transactions.userId, transactions.id] }),
  check('attachments_valid', sql`${t.mimeType} in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp') and ${t.sizeBytes} between 1 and 4194304 and octet_length(${t.content}) = ${t.sizeBytes}`),
  index('attachments_transaction_idx').on(t.transactionId),
])

// Extiende una cuenta de tipo credit_card. Consumos y pagos viven en el libro y se
// leen con la vista credit_card_transactions.
export const creditCards = pgTable('credit_cards', {
  accountId: uuid('account_id').primaryKey(),
  userId: dueno(),
  creditLimit: dinero('credit_limit').notNull(),
  closingDay: smallint('closing_day').notNull(),
  dueDay: smallint('due_day').notNull(),
  annualRate: numeric('annual_rate', { precision: 7, scale: 4 }),
  ...tiempos(),
}, (t) => [
  foreignKey({ name: 'credit_cards_account_fk', columns: [t.userId, t.accountId], foreignColumns: [accounts.userId, accounts.id] }),
  check('credit_cards_valid', sql`${t.creditLimit} > 0 and ${t.closingDay} between 1 and 31 and ${t.dueDay} between 1 and 31 and (${t.annualRate} is null or ${t.annualRate} >= 0)`),
])

// Extiende una cuenta de tipo loan. El pendiente es el saldo de esa cuenta.
export const debts = pgTable('debts', {
  accountId: uuid('account_id').primaryKey(),
  userId: dueno(),
  creditor: text('creditor').notNull(),
  originalAmount: dinero('original_amount').notNull(),
  startsOn: date('starts_on').notNull(),
  dueOn: date('due_on'),
  annualRate: numeric('annual_rate', { precision: 7, scale: 4 }),
  installmentAmount: dinero('installment_amount'),
  paymentFrequency: frequency('payment_frequency').notNull().default('monthly'),
  nextPaymentOn: date('next_payment_on'),
  // Día original de la cuota: una del 31 cae el 28 en febrero y vuelve al 31 en marzo.
  anchorDay: smallint('anchor_day'),
  payFromAccountId: uuid('pay_from_account_id'),
  status: debtStatus('status').notNull().default('active'),
  ...tiempos(),
}, (t) => [
  unique('debts_owner_uq').on(t.userId, t.accountId),
  foreignKey({ name: 'debts_account_fk', columns: [t.userId, t.accountId], foreignColumns: [accounts.userId, accounts.id] }),
  foreignKey({ name: 'debts_pay_from_fk', columns: [t.userId, t.payFromAccountId], foreignColumns: [accounts.userId, accounts.id] }),
  check('debts_valid', sql`${t.originalAmount} > 0 and (${t.installmentAmount} is null or ${t.installmentAmount} > 0) and (${t.annualRate} is null or ${t.annualRate} >= 0) and (${t.dueOn} is null or ${t.dueOn} >= ${t.startsOn})`),
])

// Un pago separa capital (transferencia que baja la deuda) e interés (gasto).
export const debtPayments = pgTable('debt_payments', {
  id: id(),
  userId: dueno(),
  debtId: uuid('debt_id').notNull(),
  principalTransferId: uuid('principal_transfer_id'),
  interestTransactionId: uuid('interest_transaction_id'),
  paidOn: date('paid_on').notNull(),
  // Cuota que cubrió; vacío en un abono extraordinario.
  dueOn: date('due_on'),
  isExtra: boolean('is_extra').notNull().default(false),
  notes: text('notes'),
  deletedAt: instante('deleted_at'),
  ...tiempos(),
}, (t) => [
  index('debt_payments_debt_idx').on(t.debtId, t.paidOn),
  foreignKey({ name: 'debt_payments_debt_fk', columns: [t.userId, t.debtId], foreignColumns: [debts.userId, debts.accountId] }),
  foreignKey({ name: 'debt_payments_principal_fk', columns: [t.userId, t.principalTransferId], foreignColumns: [transfers.userId, transfers.id] }),
  foreignKey({ name: 'debt_payments_interest_fk', columns: [t.userId, t.interestTransactionId], foreignColumns: [transactions.userId, transactions.id] }),
  check('debt_payments_not_empty', sql`${t.principalTransferId} is not null or ${t.interestTransactionId} is not null`),
])

export const budgets = pgTable('budgets', {
  id: id(),
  userId: dueno(),
  categoryId: uuid('category_id').notNull(),
  amount: dinero('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull().default('DOP').references(() => currencies.code),
  period: budgetPeriod('period').notNull().default('monthly'),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  alertThresholds: smallint('alert_thresholds').array().notNull().default(sql`'{50,75,90,100}'`),
  isActive: boolean('is_active').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  uniqueIndex('budgets_period_uq').on(t.userId, t.categoryId, t.currency, t.period).where(sql`${t.period} <> 'custom'`),
  unique('budgets_start_uq').on(t.userId, t.categoryId, t.currency, t.period, t.startsOn),
  foreignKey({ name: 'budgets_category_fk', columns: [t.userId, t.categoryId], foreignColumns: [categories.userId, categories.id] }),
  check('budgets_valid', sql`${t.amount} > 0 and (${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}) and (${t.period} <> 'custom' or ${t.endsOn} is not null)`),
])

export const savingsGoals = pgTable('savings_goals', {
  id: id(),
  userId: dueno(),
  name: text('name').notNull(),
  description: text('description'),
  targetAmount: dinero('target_amount').notNull(),
  targetOn: date('target_on'),
  accountId: uuid('account_id').notNull(),
  priority: smallint('priority').notNull().default(2),
  status: goalStatus('status').notNull().default('active'),
  isDemo: boolean('is_demo').notNull().default(false),
  ...tiempos(),
}, (t) => [
  unique('savings_goals_owner_uq').on(t.userId, t.id),
  foreignKey({ name: 'savings_goals_account_fk', columns: [t.userId, t.accountId], foreignColumns: [accounts.userId, accounts.id] }),
  check('savings_goals_valid', sql`${t.targetAmount} > 0 and ${t.priority} between 1 and 3`),
])

// Apartado de dinero dentro de la cuenta de la meta. Si el aporte vino de otra cuenta,
// enlaza la transferencia. Un retiro es un importe negativo. Nunca es ingreso ni gasto.
export const savingsContributions = pgTable('savings_contributions', {
  id: id(),
  userId: dueno(),
  goalId: uuid('goal_id').notNull(),
  amount: dinero('amount').notNull(),
  transferId: uuid('transfer_id'),
  contributedOn: date('contributed_on').notNull(),
  notes: text('notes'),
  idempotencyKey: uuid('idempotency_key').notNull(),
  deletedAt: instante('deleted_at'),
  createdAt: instante('created_at').notNull().defaultNow(),
}, (t) => [
  unique('savings_contributions_idempotency_uq').on(t.userId, t.idempotencyKey),
  index('savings_contributions_goal_idx').on(t.goalId),
  foreignKey({ name: 'savings_contributions_goal_fk', columns: [t.userId, t.goalId], foreignColumns: [savingsGoals.userId, savingsGoals.id] }),
  foreignKey({ name: 'savings_contributions_transfer_fk', columns: [t.userId, t.transferId], foreignColumns: [transfers.userId, transfers.id] }),
  check('savings_contributions_amount', sql`${t.amount} <> 0`),
])

export const notifications = pgTable('notifications', {
  id: id(),
  userId: dueno(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  entityType: text('entity_type'),
  entityId: uuid('entity_id'),
  dueOn: date('due_on'),
  // Identifica el aviso (p. ej. "tarjeta:<id>:2027-02-05:3d") para no repetirlo.
  dedupeKey: text('dedupe_key').notNull(),
  readAt: instante('read_at'),
  createdAt: instante('created_at').notNull().defaultNow(),
}, (t) => [
  unique('notifications_dedupe_uq').on(t.userId, t.dedupeKey),
  index('notifications_unread_idx').on(t.userId, t.createdAt.desc()).where(sql`${t.readAt} is null`),
])

// La escribe un trigger; la aplicación solo puede leerla.
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').notNull().defaultRandom(),
  userId: dueno(),
  tableName: text('table_name').notNull(),
  recordId: text('record_id').notNull(),
  action: text('action').notNull(),
  before: jsonb('before'),
  after: jsonb('after'),
  createdAt: instante('created_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.id] }),
  index('audit_logs_record_idx').on(t.userId, t.tableName, t.recordId, t.createdAt.desc()),
])
