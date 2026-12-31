-- Proyección: una sola lista de lo que entrará y saldrá de tus cuentas de dinero.

CREATE OR REPLACE VIEW commitments WITH (security_invoker = true) AS
  SELECT t.user_id, t.id AS transaction_id, t.occurrence_id, r.id AS rule_id, t.account_id, t.currency, t.kind::text AS kind, t.amount,
    t.occurred_on AS due_on, t.description, t.category_id, 'pending'::text AS status, coalesce(r.is_variable_amount, false) AS is_variable, r.reminder_days,
    CASE WHEN r.id IS NULL THEN 'transaction' ELSE 'rule' END AS source, coalesce(t.occurrence_id, t.id) AS entity_id, (t.is_uncertain OR coalesce(r.is_uncertain, false)) AS is_uncertain
  FROM transactions t LEFT JOIN scheduled_occurrences o ON o.id = t.occurrence_id LEFT JOIN recurring_rules r ON r.id = o.rule_id
  WHERE t.status = 'pending' AND t.deleted_at IS NULL
  UNION ALL
  SELECT o.user_id, NULL, o.id, r.id, o.account_id, o.currency, r.kind::text, o.amount,
    o.due_on, o.description, o.category_id, o.status::text, r.is_variable_amount, r.reminder_days, 'rule', o.id, r.is_uncertain
  FROM scheduled_occurrences o JOIN recurring_rules r ON r.id = o.rule_id
  WHERE o.status IN ('scheduled', 'pending') AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.occurrence_id = o.id AND t.deleted_at IS NULL)
  UNION ALL
  SELECT s.user_id, NULL, NULL, NULL, s.account_id, s.currency, 'expense', s.to_pay, s.due_on, 'Pago de ' || s.name, NULL, 'pending', false, NULL, 'card', s.account_id, false
  FROM card_statements s WHERE s.to_pay > 0
  UNION ALL
  SELECT i.user_id, NULL, NULL, NULL, i.account_id, i.currency, 'expense', i.amount, i.due_on, CASE WHEN i.is_installment THEN 'Cuota de ' ELSE 'Vencimiento de ' END || i.name, NULL,
    CASE WHEN i.due_on <= (now() AT TIME ZONE u.time_zone)::date + 7 THEN 'pending' ELSE 'scheduled' END, false, NULL, 'debt', i.account_id, false
  FROM debt_installments i JOIN users u ON u.id = i.user_id;
--> statement-breakpoint
-- En qué corte cae un consumo y cuándo vence ese corte.
CREATE FUNCTION card_close(p_on date, p_closing int) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN day_in_month(p_on, p_closing) >= p_on THEN day_in_month(p_on, p_closing) ELSE day_in_month((date_trunc('month', p_on::timestamp) + interval '1 month')::date, p_closing) END $$;
--> statement-breakpoint
CREATE FUNCTION card_due(p_close date, p_due int) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN day_in_month(p_close, p_due) > p_close THEN day_in_month(p_close, p_due) ELSE day_in_month((date_trunc('month', p_close::timestamp) + interval '1 month')::date, p_due) END $$;
--> statement-breakpoint
-- Estados de cuenta que aún no han cerrado: lo consumido después del último corte más lo programado con la tarjeta.
-- El crédito a favor pasa al corte siguiente; por eso cada pago es lo que sube el máximo acumulado.
CREATE VIEW future_card_payments WITH (security_invoker = true) AS
  WITH hoy AS (SELECT id AS user_id, (now() AT TIME ZONE time_zone)::date AS today FROM users),
  cargos AS (
    SELECT s.user_id, s.account_id, s.next_close AS close_on, -a.current_balance - s.to_pay AS amount FROM card_statements s JOIN accounts a ON a.id = s.account_id
    UNION ALL
    SELECT c.user_id, c.account_id, card_close(greatest(c.due_on, h.today), k.closing_day), CASE c.kind WHEN 'income' THEN -c.amount ELSE c.amount END
    FROM commitments c JOIN credit_cards k ON k.account_id = c.account_id JOIN hoy h ON h.user_id = c.user_id WHERE c.source <> 'card'),
  cortes AS (SELECT user_id, account_id, close_on, sum(sum(amount)) OVER (PARTITION BY account_id ORDER BY close_on) AS total FROM cargos GROUP BY 1, 2, 3),
  topes AS (SELECT *, greatest(max(total) OVER (PARTITION BY account_id ORDER BY close_on), 0) AS tope FROM cortes),
  pagos AS (SELECT *, tope - coalesce(lag(tope) OVER (PARTITION BY account_id ORDER BY close_on), 0) AS amount FROM topes)
  SELECT p.user_id, p.account_id, a.name, a.currency, p.close_on, card_due(p.close_on, k.due_day) AS due_on, p.amount::numeric(18,2) AS amount
  FROM pagos p JOIN accounts a ON a.id = p.account_id AND a.status <> 'closed' JOIN credit_cards k ON k.account_id = p.account_id WHERE p.amount > 0;
--> statement-breakpoint
-- Lo que mueve el dinero de verdad. Un gasto con tarjeta no sale el día del consumo, sino al vencer su corte.
CREATE VIEW cash_events WITH (security_invoker = true) AS
  SELECT c.user_id, c.currency, c.due_on, c.kind, (CASE c.kind WHEN 'income' THEN c.amount ELSE -c.amount END)::numeric(18,2) AS amount, c.description, c.source, c.entity_id, c.rule_id, c.transaction_id,
    c.is_variable, c.is_uncertain
  FROM commitments c JOIN accounts a ON a.id = c.account_id AND a.status <> 'closed' WHERE NOT a.is_liability OR c.source IN ('card', 'debt')
  UNION ALL
  SELECT f.user_id, f.currency, f.due_on, 'expense', -f.amount, 'Pago de ' || f.name, 'card', f.account_id, NULL, NULL, false, false FROM future_card_payments f;
--> statement-breakpoint
-- Primer día de los próximos 30 en que las cuentas quedarían en negativo, sin contar ingresos inciertos.
CREATE VIEW projected_shortfalls WITH (security_invoker = true) AS
  WITH hoy AS (SELECT id AS user_id, (now() AT TIME ZONE time_zone)::date AS today FROM users),
  dias AS (SELECT e.user_id, e.currency, greatest(e.due_on, h.today) AS due_on, sum(e.amount) AS amount FROM cash_events e JOIN hoy h ON h.user_id = e.user_id
    WHERE e.due_on <= h.today + 30 AND NOT e.is_uncertain GROUP BY 1, 2, 3),
  saldos AS (SELECT user_id, currency, sum(current_balance) AS book FROM accounts WHERE status <> 'closed' AND NOT is_liability GROUP BY 1, 2),
  linea AS (SELECT d.user_id, d.currency, d.due_on, coalesce(s.book, 0) + sum(d.amount) OVER (PARTITION BY d.user_id, d.currency ORDER BY d.due_on) AS balance
    FROM dias d LEFT JOIN saldos s USING (user_id, currency))
  SELECT DISTINCT ON (user_id, currency) user_id, currency, due_on, balance::numeric(18,2) AS balance FROM linea WHERE balance < 0 ORDER BY user_id, currency, due_on;
--> statement-breakpoint
CREATE OR REPLACE VIEW live_notices WITH (security_invoker = true) AS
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
  FROM budget_status b JOIN LATERAL (SELECT max(v) AS tier FROM unnest(b.alert_thresholds) v WHERE b.spent * 100 >= b.amount * v) x ON x.tier IS NOT NULL WHERE b.is_active AND b.is_current
  UNION ALL
  SELECT p.user_id, 'shortfall', 'Podría faltarte dinero el ' || to_char(p.due_on, 'DD/MM/YYYY'), 'Con lo que tienes registrado, tus cuentas quedarían en -' || money_text(-p.balance, p.currency) || '.',
    'projection', NULL, p.due_on, 'faltante:' || p.currency || ':' || p.due_on, true
  FROM projected_shortfalls p;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION refresh_notifications() RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE live text[] := (SELECT coalesce(array_agg(dedupe_key), '{}') FROM live_notices);
BEGIN
  -- Un porcentaje que ya no es cierto se retira, para poder avisar si vuelve a ocurrir.
  DELETE FROM notifications WHERE read_at IS NULL AND type IN ('budget', 'card_usage', 'shortfall') AND dedupe_key <> ALL (live);
  UPDATE notifications SET read_at = now() WHERE read_at IS NULL AND dedupe_key <> ALL (live);
  INSERT INTO notifications (user_id, type, title, body, entity_type, entity_id, due_on, dedupe_key)
  SELECT user_id, type, title, body, entity_type, entity_id, due_on, dedupe_key FROM live_notices WHERE is_recent
  ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = excluded.title, body = excluded.body
    WHERE notifications.read_at IS NULL AND (notifications.title, notifications.body) IS DISTINCT FROM (excluded.title, excluded.body);
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION card_close(date, int), card_due(date, int) TO finanzas_app;
--> statement-breakpoint
GRANT SELECT ON future_card_payments, cash_events, projected_shortfalls TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (is_uncertain) ON transactions TO finanzas_app;
