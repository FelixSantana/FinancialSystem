-- Tarjetas, deudas, presupuestos y metas.
--   FP013 la cuenta de la meta no tiene ese dinero libre
--   FP014 la meta quedaría con un ahorro negativo

-- ---------- Fechas de calendario ----------
CREATE FUNCTION day_in_month(p_month date, p_day int) RETURNS date LANGUAGE sql IMMUTABLE AS $$
  SELECT least(date_trunc('month', p_month::timestamp)::date + p_day - 1, (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date) $$;
--> statement-breakpoint
CREATE FUNCTION add_period(p_from date, p_frequency frequency, p_n int, p_anchor int) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE p_frequency WHEN 'daily' THEN p_from + p_n WHEN 'weekly' THEN p_from + 7 * p_n WHEN 'biweekly' THEN p_from + 15 * p_n
    ELSE day_in_month((date_trunc('month', p_from::timestamp) + make_interval(months => p_n * CASE p_frequency WHEN 'bimonthly' THEN 2 WHEN 'quarterly' THEN 3 WHEN 'semiannual' THEN 6 WHEN 'annual' THEN 12 ELSE 1 END))::date,
      coalesce(p_anchor, extract(day FROM p_from)::int)) END $$;
--> statement-breakpoint
CREATE FUNCTION payments_per_year(p_frequency frequency) RETURNS int LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE p_frequency WHEN 'daily' THEN 365 WHEN 'weekly' THEN 52 WHEN 'biweekly' THEN 24 WHEN 'bimonthly' THEN 6 WHEN 'quarterly' THEN 4 WHEN 'semiannual' THEN 2 WHEN 'annual' THEN 1 ELSE 12 END $$;
--> statement-breakpoint
-- Solo cambia la descripción: pagar una tarjeta o un préstamo se llama pago.
CREATE OR REPLACE FUNCTION create_transfer(p_key uuid, p_from uuid, p_to uuid, p_from_amount numeric, p_to_amount numeric,
  p_on date, p_purpose transfer_purpose DEFAULT 'internal', p_notes text DEFAULT NULL) RETURNS uuid
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); tid uuid; src accounts%ROWTYPE; dst accounts%ROWTYPE; prev transfers%ROWTYPE;
BEGIN
  PERFORM 1 FROM accounts WHERE id IN (p_from, p_to) ORDER BY id FOR UPDATE;
  SELECT * INTO src FROM accounts WHERE id = p_from;
  SELECT * INTO dst FROM accounts WHERE id = p_to;

  INSERT INTO transfers (user_id, purpose, from_account_id, to_account_id, from_amount, to_amount, transferred_on, notes, idempotency_key)
    VALUES (uid, p_purpose, p_from, p_to, p_from_amount, p_to_amount, p_on, p_notes, p_key)
    ON CONFLICT ON CONSTRAINT transfers_idempotency_uq DO NOTHING RETURNING id INTO tid;
  IF tid IS NULL THEN
    SELECT * INTO prev FROM transfers WHERE user_id = uid AND idempotency_key = p_key;
    IF (prev.purpose, prev.from_account_id, prev.to_account_id, prev.from_amount, prev.to_amount, prev.transferred_on)
       IS DISTINCT FROM (p_purpose, p_from, p_to, p_from_amount, p_to_amount, p_on) THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = 'FP008';
    END IF;
    RETURN prev.id;
  END IF;

  INSERT INTO transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, notes, transfer_id, idempotency_key)
    VALUES (uid, p_from, src.currency, 'transfer_out', -1, p_from_amount, 'completed', p_on, CASE WHEN dst.is_liability THEN 'Pago de ' ELSE 'Transferencia a ' END || dst.name, p_notes, tid, gen_random_uuid()),
           (uid, p_to, dst.currency, 'transfer_in', 1, p_to_amount, 'completed', p_on, CASE WHEN dst.is_liability THEN 'Pago desde ' ELSE 'Transferencia desde ' END || src.name, p_notes, tid, gen_random_uuid());
  RETURN tid;
END $$;
--> statement-breakpoint
-- ---------- Tarjetas ----------
-- El corte incluye los consumos de ese día. Lo que toca pagar es la deuda al último corte menos lo abonado después.
CREATE VIEW card_statements WITH (security_invoker = true) AS
  SELECT c.user_id, c.account_id, a.name, a.currency, c.credit_limit, greatest(-a.current_balance, 0)::numeric(18,2) AS owed, (c.credit_limit + a.current_balance)::numeric(18,2) AS available,
    round(greatest(-a.current_balance, 0) * 100 / c.credit_limit, 1) AS usage, d.last_close, d.next_close, v.due_on,
    s.billed::numeric(18,2) AS billed, greatest(s.billed - s.paid, 0)::numeric(18,2) AS to_pay
  FROM credit_cards c JOIN accounts a ON a.id = c.account_id AND a.status <> 'closed' JOIN users u ON u.id = c.user_id
  CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE u.time_zone)::date AS today) h
  CROSS JOIN LATERAL (SELECT day_in_month(h.today, c.closing_day) AS this_month) m
  CROSS JOIN LATERAL (SELECT CASE WHEN m.this_month < h.today THEN m.this_month ELSE day_in_month((h.today - interval '1 month')::date, c.closing_day) END AS last_close,
    CASE WHEN m.this_month < h.today THEN day_in_month((date_trunc('month', h.today::timestamp) + interval '1 month')::date, c.closing_day) ELSE m.this_month END AS next_close) d
  CROSS JOIN LATERAL (SELECT CASE WHEN day_in_month(d.last_close, c.due_day) > d.last_close THEN day_in_month(d.last_close, c.due_day)
    ELSE day_in_month((date_trunc('month', d.last_close::timestamp) + interval '1 month')::date, c.due_day) END AS due_on) v
  CROSS JOIN LATERAL (SELECT greatest(-coalesce(sum(t.signed_amount) FILTER (WHERE t.occurred_on <= d.last_close), 0), 0) AS billed,
      coalesce(sum(t.signed_amount) FILTER (WHERE t.occurred_on > d.last_close AND t.signed_amount > 0), 0) AS paid
    FROM transactions t WHERE t.account_id = c.account_id AND t.status = 'completed' AND t.deleted_at IS NULL) s;
--> statement-breakpoint
-- ---------- Préstamos ----------
-- Cuotas que faltan durante un año, con interés estimado sobre el saldo. Sin cuota, vence todo de una vez.
CREATE VIEW debt_installments WITH (security_invoker = true) AS
  WITH RECURSIVE c AS (
    SELECT d.user_id, d.account_id, a.name, a.currency, d.payment_frequency, d.anchor_day::int AS anchor, d.next_payment_on AS first_on, d.installment_amount::numeric AS installment,
      coalesce(d.annual_rate, 0)::numeric / 100 / payments_per_year(d.payment_frequency) AS rate, ((now() AT TIME ZONE u.time_zone)::date + interval '1 year')::date AS until,
      0 AS n, d.next_payment_on AS due_on, (-a.current_balance)::numeric AS balance
    FROM debts d JOIN accounts a ON a.id = d.account_id AND a.status <> 'closed' AND a.current_balance < 0 JOIN users u ON u.id = d.user_id
    WHERE d.installment_amount IS NOT NULL AND d.next_payment_on IS NOT NULL
    UNION ALL
    SELECT c.user_id, c.account_id, c.name, c.currency, c.payment_frequency, c.anchor, c.first_on, c.installment, c.rate, c.until,
      c.n + 1, add_period(c.first_on, c.payment_frequency, c.n + 1, c.anchor), c.balance + round(c.balance * c.rate, 2) - c.installment
    FROM c WHERE c.balance + round(c.balance * c.rate, 2) > c.installment AND add_period(c.first_on, c.payment_frequency, c.n + 1, c.anchor) <= c.until)
  SELECT user_id, account_id, name, currency, n, due_on, least(installment, balance + round(balance * rate, 2))::numeric(18,2) AS amount, round(balance * rate, 2)::numeric(18,2) AS interest, true AS is_installment FROM c
  UNION ALL
  SELECT d.user_id, d.account_id, a.name, a.currency, 0, d.due_on, (-a.current_balance)::numeric(18,2), 0::numeric(18,2), false
  FROM debts d JOIN accounts a ON a.id = d.account_id AND a.status <> 'closed' AND a.current_balance < 0 WHERE d.installment_amount IS NULL AND d.due_on IS NOT NULL;
--> statement-breakpoint
-- ---------- Compromisos: ahora también estados de cuenta y cuotas ----------
CREATE OR REPLACE VIEW commitments WITH (security_invoker = true) AS
  SELECT t.user_id, t.id AS transaction_id, t.occurrence_id, r.id AS rule_id, t.account_id, t.currency, t.kind::text AS kind, t.amount,
    t.occurred_on AS due_on, t.description, t.category_id, 'pending'::text AS status, coalesce(r.is_variable_amount, false) AS is_variable, r.reminder_days,
    CASE WHEN r.id IS NULL THEN 'transaction' ELSE 'rule' END AS source, coalesce(t.occurrence_id, t.id) AS entity_id
  FROM transactions t LEFT JOIN scheduled_occurrences o ON o.id = t.occurrence_id LEFT JOIN recurring_rules r ON r.id = o.rule_id
  WHERE t.status = 'pending' AND t.deleted_at IS NULL
  UNION ALL
  SELECT o.user_id, NULL, o.id, r.id, o.account_id, o.currency, r.kind::text, o.amount,
    o.due_on, o.description, o.category_id, o.status::text, r.is_variable_amount, r.reminder_days, 'rule', o.id
  FROM scheduled_occurrences o JOIN recurring_rules r ON r.id = o.rule_id
  WHERE o.status IN ('scheduled', 'pending') AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.occurrence_id = o.id AND t.deleted_at IS NULL)
  UNION ALL
  SELECT s.user_id, NULL, NULL, NULL, s.account_id, s.currency, 'expense', s.to_pay, s.due_on, 'Pago de ' || s.name, NULL, 'pending', false, NULL, 'card', s.account_id
  FROM card_statements s WHERE s.to_pay > 0
  UNION ALL
  SELECT i.user_id, NULL, NULL, NULL, i.account_id, i.currency, 'expense', i.amount, i.due_on, CASE WHEN i.is_installment THEN 'Cuota de ' ELSE 'Vencimiento de ' END || i.name, NULL,
    CASE WHEN i.due_on <= (now() AT TIME ZONE u.time_zone)::date + 7 THEN 'pending' ELSE 'scheduled' END, false, NULL, 'debt', i.account_id
  FROM debt_installments i JOIN users u ON u.id = i.user_id;
--> statement-breakpoint
-- Una deuda en cero queda pagada; si se anula un pago, vuelve a estar activa.
CREATE FUNCTION sync_debt_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE debts SET status = (CASE WHEN NEW.current_balance = 0 THEN 'paid' ELSE 'active' END)::debt_status
    WHERE account_id = NEW.id AND status <> 'cancelled' AND (status = 'paid') <> (NEW.current_balance = 0);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER sync_debt_status AFTER UPDATE OF current_balance ON accounts FOR EACH ROW WHEN (NEW.type = 'loan') EXECUTE FUNCTION sync_debt_status();
--> statement-breakpoint
-- ---------- Presupuestos ----------
-- Gasto confirmado del período actual, en la moneda del presupuesto. Incluye los consumos de tarjeta; los pagos de tarjeta no son gasto.
CREATE VIEW budget_status WITH (security_invoker = true) AS
  SELECT b.id, b.user_id, b.category_id, c.name AS category, b.amount, b.currency, b.period, b.alert_thresholds, b.is_active, b.is_demo, p.from_on, p.to_on, h.today BETWEEN p.from_on AND p.to_on AS is_current,
    s.spent::numeric(18,2) AS spent, w.pending::numeric(18,2) AS pending, (b.amount - s.spent)::numeric(18,2) AS remaining, round(s.spent * 100 / b.amount, 1) AS usage
  FROM budgets b JOIN categories c ON c.id = b.category_id JOIN users u ON u.id = b.user_id
  CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE u.time_zone)::date AS today) h
  CROSS JOIN LATERAL (SELECT CASE b.period WHEN 'custom' THEN b.starts_on WHEN 'quarterly' THEN date_trunc('quarter', h.today::timestamp)::date ELSE date_trunc('month', h.today::timestamp)::date END AS from_on,
    CASE b.period WHEN 'custom' THEN b.ends_on WHEN 'quarterly' THEN (date_trunc('quarter', h.today::timestamp) + interval '3 months - 1 day')::date ELSE (date_trunc('month', h.today::timestamp) + interval '1 month - 1 day')::date END AS to_on) p
  CROSS JOIN LATERAL (SELECT coalesce(sum(t.amount), 0) AS spent FROM transactions t WHERE t.user_id = b.user_id AND t.category_id = b.category_id AND t.currency = b.currency
    AND t.kind = 'expense' AND t.status = 'completed' AND t.deleted_at IS NULL AND t.occurred_on BETWEEN p.from_on AND p.to_on) s
  CROSS JOIN LATERAL (SELECT coalesce(sum(k.amount), 0) AS pending FROM commitments k WHERE k.category_id = b.category_id AND k.currency = b.currency AND k.kind = 'expense' AND k.due_on BETWEEN p.from_on AND p.to_on) w;
--> statement-breakpoint
-- ---------- Metas ----------
CREATE FUNCTION guard_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE acc accounts%ROWTYPE; reserved numeric;
BEGIN
  SELECT a.* INTO acc FROM accounts a JOIN savings_goals g ON g.account_id = a.id WHERE g.id = NEW.goal_id FOR UPDATE OF a;
  IF (SELECT coalesce(sum(amount), 0) FROM savings_contributions WHERE goal_id = NEW.goal_id AND deleted_at IS NULL) < 0 THEN
    RAISE EXCEPTION 'goal_negative' USING ERRCODE = 'FP014';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.amount > 0 THEN
    SELECT coalesce(sum(c.amount), 0) INTO reserved FROM savings_contributions c JOIN savings_goals g ON g.id = c.goal_id
      WHERE g.account_id = acc.id AND g.status <> 'cancelled' AND c.deleted_at IS NULL;
    IF reserved > acc.current_balance THEN RAISE EXCEPTION 'goal_unfunded' USING ERRCODE = 'FP013'; END IF;
  END IF;
  -- Llega al objetivo: cumplida. Baja de él: vuelve a estar activa.
  UPDATE savings_goals g SET status = (CASE WHEN g.status = 'active' THEN 'achieved' ELSE 'active' END)::goal_status
    WHERE g.id = NEW.goal_id AND g.status IN ('active', 'achieved') AND (g.status = 'achieved') <>
      ((SELECT coalesce(sum(amount), 0) FROM savings_contributions WHERE goal_id = NEW.goal_id AND deleted_at IS NULL) >= g.target_amount);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_contribution AFTER INSERT OR UPDATE ON savings_contributions FOR EACH ROW EXECUTE FUNCTION guard_contribution();
--> statement-breakpoint
-- Anular la transferencia anula también el aporte o retiro que la originó.
CREATE FUNCTION drop_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN UPDATE savings_contributions SET deleted_at = NEW.deleted_at WHERE transfer_id = NEW.id AND deleted_at IS NULL; RETURN NULL; END $$;
--> statement-breakpoint
CREATE TRIGGER drop_contribution AFTER UPDATE ON transfers FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION drop_contribution();
--> statement-breakpoint
CREATE TRIGGER mark_demo BEFORE INSERT OR UPDATE OF account_id ON savings_goals FOR EACH ROW EXECUTE FUNCTION mark_demo();
--> statement-breakpoint
-- ---------- Resumen ----------
-- Se comprometen también los estados de cuenta y las cuotas. Una meta cumplida sigue apartada hasta retirarla o cancelarla.
CREATE OR REPLACE FUNCTION financial_summary(p_until date) RETURNS TABLE (currency char(3), book numeric, reserved numeric, committed numeric,
  available numeric, expected_income numeric, projected numeric, owed numeric) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH acc AS (SELECT * FROM accounts WHERE status <> 'closed'),
  saldo AS (SELECT currency, coalesce(sum(current_balance) FILTER (WHERE NOT is_liability), 0) AS book,
      coalesce(sum(greatest(-current_balance, 0)) FILTER (WHERE is_liability), 0) AS owed FROM acc GROUP BY currency),
  pend AS (SELECT c.currency, coalesce(sum(amount) FILTER (WHERE kind = 'expense'), 0) AS committed,
      coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0) AS expected
    FROM commitments c JOIN acc a ON a.id = c.account_id AND (NOT a.is_liability OR c.source IN ('card', 'debt')) WHERE c.due_on <= p_until GROUP BY c.currency),
  meta AS (SELECT a.currency, sum(c.amount) AS reserved FROM savings_contributions c
    JOIN savings_goals g ON g.id = c.goal_id AND g.status <> 'cancelled' JOIN acc a ON a.id = g.account_id WHERE c.deleted_at IS NULL GROUP BY a.currency)
  SELECT s.currency, s.book, coalesce(m.reserved, 0), coalesce(p.committed, 0),
    s.book - coalesce(m.reserved, 0) - coalesce(p.committed, 0), coalesce(p.expected, 0),
    s.book + coalesce(p.expected, 0) - coalesce(p.committed, 0), s.owed
  FROM saldo s LEFT JOIN pend p USING (currency) LEFT JOIN meta m USING (currency) ORDER BY s.currency
$$;
--> statement-breakpoint
-- ---------- Avisos ----------
CREATE FUNCTION money_text(p_amount numeric, p_currency text) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT symbol || ' ' || to_char(p_amount, 'FM999,999,999,999,990.00') FROM currencies WHERE code = p_currency $$;
--> statement-breakpoint
-- Todo lo que hoy merece un aviso. Lo que deja de estar aquí deja de reclamar atención.
CREATE VIEW live_notices WITH (security_invoker = true) AS
  SELECT c.user_id, CASE WHEN x.tier < 0 THEN 'overdue' WHEN c.source = 'card' THEN 'card_due' WHEN c.source = 'debt' THEN 'debt_due' WHEN c.kind = 'income' THEN 'income_expected' ELSE 'payment_due' END AS type, c.description AS title,
    CASE WHEN c.kind = 'income' THEN 'Cobro' ELSE 'Pago' END || CASE WHEN c.is_variable THEN ' estimado' ELSE '' END || ' de ' || money_text(c.amount, c.currency)
      || CASE WHEN x.tier < 0 THEN ' sin confirmar desde el ' ELSE ' para el ' END || to_char(c.due_on, 'DD/MM/YYYY') AS body,
    c.source AS entity_type, c.entity_id, c.due_on, c.entity_id || ':' || c.due_on || ':' || x.tier AS dedupe_key, c.due_on >= u.today - 30 AS is_recent
  FROM commitments c
  JOIN LATERAL (SELECT (now() AT TIME ZONE time_zone)::date AS today, reminder_days FROM users WHERE id = c.user_id) u ON true
  JOIN LATERAL (SELECT CASE WHEN c.due_on < u.today THEN -1
    ELSE (SELECT min(d)::int FROM unnest(coalesce(c.reminder_days, u.reminder_days)) d WHERE d >= c.due_on - u.today) END AS tier) x ON x.tier IS NOT NULL
  UNION ALL
  SELECT s.user_id, 'card_usage', s.name, 'Usaste el ' || s.usage || '% del límite. Te quedan ' || money_text(greatest(s.available, 0), s.currency) || '.',
    'card', s.account_id, NULL, s.account_id || ':uso:' || s.next_close || ':' || x.tier, true
  FROM card_statements s JOIN LATERAL (SELECT max(v) AS tier FROM unnest(ARRAY[75, 90, 100]) v WHERE s.owed * 100 >= s.credit_limit * v) x ON x.tier IS NOT NULL
  UNION ALL
  SELECT b.user_id, 'budget', 'Presupuesto de ' || b.category, CASE WHEN b.remaining < 0 THEN 'Te pasaste por ' || money_text(-b.remaining, b.currency) || ' de ' || money_text(b.amount, b.currency) || '.'
      ELSE 'Usaste el ' || b.usage || '%. Te quedan ' || money_text(b.remaining, b.currency) || '.' END,
    'budget', b.id, b.to_on, b.id || ':' || b.from_on || ':' || x.tier, true
  FROM budget_status b JOIN LATERAL (SELECT max(v) AS tier FROM unnest(b.alert_thresholds) v WHERE b.spent * 100 >= b.amount * v) x ON x.tier IS NOT NULL WHERE b.is_active AND b.is_current;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION refresh_notifications() RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE live text[] := (SELECT coalesce(array_agg(dedupe_key), '{}') FROM live_notices);
BEGIN
  -- Un porcentaje que ya no es cierto se retira, para poder avisar si vuelve a ocurrir.
  DELETE FROM notifications WHERE read_at IS NULL AND type IN ('budget', 'card_usage') AND dedupe_key <> ALL (live);
  UPDATE notifications SET read_at = now() WHERE read_at IS NULL AND dedupe_key <> ALL (live);
  INSERT INTO notifications (user_id, type, title, body, entity_type, entity_id, due_on, dedupe_key)
  SELECT user_id, type, title, body, entity_type, entity_id, due_on, dedupe_key FROM live_notices WHERE is_recent
  ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = excluded.title, body = excluded.body
    WHERE notifications.read_at IS NULL AND (notifications.title, notifications.body) IS DISTINCT FROM (excluded.title, excluded.body);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION delete_demo_data() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); demo uuid[]; trs uuid[]; txs uuid[]; rules uuid[]; occ uuid[]; goals uuid[]; buds uuid[];
BEGIN
  IF uid IS NULL THEN RETURN 0; END IF;
  SELECT coalesce(array_agg(id), '{}') INTO demo FROM accounts WHERE user_id = uid AND is_demo;
  IF cardinality(demo) = 0 THEN RETURN 0; END IF;
  UPDATE accounts SET allow_negative = true, status = 'active' WHERE id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO trs FROM transfers WHERE user_id = uid AND (from_account_id = ANY (demo) OR to_account_id = ANY (demo));
  SELECT coalesce(array_agg(id), '{}') INTO txs FROM transactions WHERE user_id = uid AND (account_id = ANY (demo) OR transfer_id = ANY (trs)
    OR id IN (SELECT interest_transaction_id FROM debt_payments WHERE debt_id = ANY (demo) OR principal_transfer_id = ANY (trs)));
  SELECT coalesce(array_agg(id), '{}') INTO rules FROM recurring_rules WHERE user_id = uid AND account_id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO occ FROM scheduled_occurrences WHERE user_id = uid AND (rule_id = ANY (rules) OR account_id = ANY (demo));
  SELECT coalesce(array_agg(id), '{}') INTO goals FROM savings_goals WHERE user_id = uid AND account_id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO buds FROM budgets WHERE user_id = uid AND is_demo;
  DELETE FROM savings_contributions WHERE goal_id = ANY (goals) OR transfer_id = ANY (trs);
  DELETE FROM savings_goals WHERE id = ANY (goals);
  DELETE FROM debt_payments WHERE debt_id = ANY (demo) OR principal_transfer_id = ANY (trs) OR interest_transaction_id = ANY (txs);
  DELETE FROM budgets WHERE id = ANY (buds);
  -- Primero los abonos: así un préstamo nunca parece pagado de más mientras se anula.
  UPDATE transactions SET deleted_at = now() WHERE id = ANY (txs) AND deleted_at IS NULL AND direction = 1;
  UPDATE transactions SET deleted_at = now() WHERE id = ANY (txs) AND deleted_at IS NULL;
  UPDATE transfers SET deleted_at = now() WHERE id = ANY (trs) AND deleted_at IS NULL;
  SET CONSTRAINTS ALL IMMEDIATE;
  DELETE FROM transaction_attachments WHERE transaction_id = ANY (txs);
  DELETE FROM transactions WHERE id = ANY (txs);
  -- Un movimiento real que nació de una programación de ejemplo se conserva sin ese vínculo.
  UPDATE transactions SET occurrence_id = NULL WHERE occurrence_id = ANY (occ);
  DELETE FROM scheduled_occurrences WHERE id = ANY (occ);
  DELETE FROM notifications WHERE user_id = uid AND entity_id = ANY (txs || occ || demo || buds);
  DELETE FROM recurring_rules WHERE id = ANY (rules);
  DELETE FROM transfers WHERE id = ANY (trs);
  UPDATE debts SET pay_from_account_id = NULL WHERE pay_from_account_id = ANY (demo);
  DELETE FROM credit_cards WHERE account_id = ANY (demo);
  DELETE FROM debts WHERE account_id = ANY (demo);
  DELETE FROM accounts WHERE id = ANY (demo);
  RETURN cardinality(demo);
END $$;
--> statement-breakpoint
-- ---------- Permisos ----------
REVOKE EXECUTE ON FUNCTION day_in_month(date, int), add_period(date, frequency, int, int), payments_per_year(frequency), money_text(numeric, text),
  sync_debt_status(), guard_contribution(), drop_contribution() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION day_in_month(date, int), add_period(date, frequency, int, int), payments_per_year(frequency), money_text(numeric, text) TO finanzas_app;
--> statement-breakpoint
GRANT SELECT ON card_statements, debt_installments, budget_status, live_notices TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (due_on, deleted_at, updated_at) ON debt_payments TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (deleted_at) ON savings_contributions TO finanzas_app;
