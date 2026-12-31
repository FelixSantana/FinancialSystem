-- Reglas de programaciones, compromisos y avisos.
--   FP012 una ocurrencia solo está ejecutada si tiene un movimiento confirmado

-- ---------- La ocurrencia refleja su movimiento ----------
CREATE FUNCTION guard_occurrence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE done boolean := EXISTS (SELECT 1 FROM transactions WHERE occurrence_id = NEW.id AND deleted_at IS NULL AND status = 'completed');
BEGIN
  IF (NEW.status = 'executed') <> done THEN RAISE EXCEPTION 'occurrence_needs_confirmation' USING ERRCODE = 'FP012'; END IF;
  -- Lo ejecutado conserva su información original.
  IF TG_OP = 'UPDATE' AND OLD.status = 'executed' AND NEW.status = 'executed'
     AND (NEW.amount, NEW.account_id, NEW.description, NEW.category_id) IS DISTINCT FROM (OLD.amount, OLD.account_id, OLD.description, OLD.category_id) THEN
    RAISE EXCEPTION 'occurrence_executed' USING ERRCODE = 'FP012';
  END IF;
  NEW.resolved_at := CASE WHEN NEW.status IN ('scheduled', 'pending') THEN NULL
    WHEN TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN OLD.resolved_at ELSE now() END;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_occurrence BEFORE INSERT OR UPDATE ON scheduled_occurrences FOR EACH ROW EXECUTE FUNCTION guard_occurrence();
--> statement-breakpoint
CREATE FUNCTION sync_occurrence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN RETURN NULL; END IF;
  UPDATE scheduled_occurrences SET status = (CASE WHEN NEW.deleted_at IS NOT NULL THEN 'cancelled' WHEN NEW.status = 'completed' THEN 'executed'
    ELSE NEW.status::text END)::occurrence_status WHERE id = NEW.occurrence_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER sync_occurrence AFTER INSERT OR UPDATE ON transactions FOR EACH ROW WHEN (NEW.occurrence_id IS NOT NULL) EXECUTE FUNCTION sync_occurrence();
--> statement-breakpoint
CREATE TRIGGER mark_demo BEFORE INSERT OR UPDATE OF account_id ON recurring_rules FOR EACH ROW EXECUTE FUNCTION mark_demo();
--> statement-breakpoint

-- ---------- Compromisos: todo lo que está por cobrarse o pagarse, sin contar nada dos veces ----------
CREATE VIEW commitments WITH (security_invoker = true) AS
  SELECT t.user_id, t.id AS transaction_id, t.occurrence_id, r.id AS rule_id, t.account_id, t.currency, t.kind::text AS kind, t.amount,
    t.occurred_on AS due_on, t.description, t.category_id, 'pending'::text AS status, coalesce(r.is_variable_amount, false) AS is_variable, r.reminder_days
  FROM transactions t LEFT JOIN scheduled_occurrences o ON o.id = t.occurrence_id LEFT JOIN recurring_rules r ON r.id = o.rule_id
  WHERE t.status = 'pending' AND t.deleted_at IS NULL
  UNION ALL
  SELECT o.user_id, NULL, o.id, r.id, o.account_id, o.currency, r.kind::text, o.amount,
    o.due_on, o.description, o.category_id, o.status::text, r.is_variable_amount, r.reminder_days
  FROM scheduled_occurrences o JOIN recurring_rules r ON r.id = o.rule_id
  WHERE o.status IN ('scheduled', 'pending') AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.occurrence_id = o.id AND t.deleted_at IS NULL);
--> statement-breakpoint
-- Igual que antes, pero el comprometido y lo esperado incluyen también lo programado.
CREATE OR REPLACE FUNCTION financial_summary(p_until date) RETURNS TABLE (currency char(3), book numeric, reserved numeric, committed numeric,
  available numeric, expected_income numeric, projected numeric, owed numeric) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH acc AS (SELECT * FROM accounts WHERE status <> 'closed'),
  saldo AS (SELECT currency, coalesce(sum(current_balance) FILTER (WHERE NOT is_liability), 0) AS book,
      coalesce(sum(greatest(-current_balance, 0)) FILTER (WHERE is_liability), 0) AS owed FROM acc GROUP BY currency),
  pend AS (SELECT c.currency, coalesce(sum(amount) FILTER (WHERE kind = 'expense'), 0) AS committed,
      coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0) AS expected
    FROM commitments c JOIN acc a ON a.id = c.account_id AND NOT a.is_liability WHERE c.due_on <= p_until GROUP BY c.currency),
  meta AS (SELECT a.currency, sum(c.amount) AS reserved FROM savings_contributions c
    JOIN savings_goals g ON g.id = c.goal_id AND g.status IN ('active', 'paused') JOIN acc a ON a.id = g.account_id GROUP BY a.currency)
  SELECT s.currency, s.book, coalesce(m.reserved, 0), coalesce(p.committed, 0),
    s.book - coalesce(m.reserved, 0) - coalesce(p.committed, 0), coalesce(p.expected, 0),
    s.book + coalesce(p.expected, 0) - coalesce(p.committed, 0), s.owed
  FROM saldo s LEFT JOIN pend p USING (currency) LEFT JOIN meta m USING (currency) ORDER BY s.currency
$$;
--> statement-breakpoint

-- ---------- Avisos ----------
-- Uno por compromiso y anticipación; la clave impide repetirlo. El más reciente deja leído al anterior.
CREATE FUNCTION refresh_notifications() RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO notifications (user_id, type, title, body, entity_type, entity_id, due_on, dedupe_key)
  SELECT c.user_id, CASE WHEN x.tier < 0 THEN 'overdue' WHEN c.kind = 'income' THEN 'income_expected' ELSE 'payment_due' END, c.description,
    CASE WHEN c.kind = 'income' THEN 'Cobro' ELSE 'Pago' END || CASE WHEN c.is_variable THEN ' estimado' ELSE '' END || ' de ' || cur.symbol || ' '
      || to_char(c.amount, 'FM999,999,999,999,990.00') || CASE WHEN x.tier < 0 THEN ' sin confirmar desde el ' ELSE ' para el ' END || to_char(c.due_on, 'DD/MM/YYYY'),
    CASE WHEN c.rule_id IS NULL THEN 'transaction' ELSE 'rule' END, coalesce(c.occurrence_id, c.transaction_id), c.due_on,
    coalesce(c.occurrence_id, c.transaction_id) || ':' || c.due_on || ':' || x.tier
  FROM commitments c JOIN currencies cur ON cur.code = c.currency
  JOIN LATERAL (SELECT (now() AT TIME ZONE time_zone)::date AS today, reminder_days FROM users WHERE id = c.user_id) u ON true
  JOIN LATERAL (SELECT CASE WHEN c.due_on < u.today THEN -1
    ELSE (SELECT min(d)::int FROM unnest(coalesce(c.reminder_days, u.reminder_days)) d WHERE d >= c.due_on - u.today) END AS tier) x ON x.tier IS NOT NULL
  WHERE c.due_on >= u.today - 30
  -- Si cambió el importe o la descripción, el aviso sin leer se corrige.
  ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = excluded.title, body = excluded.body
    WHERE notifications.read_at IS NULL AND (notifications.title, notifications.body) IS DISTINCT FROM (excluded.title, excluded.body);
  UPDATE notifications n SET read_at = now() WHERE n.read_at IS NULL
    AND EXISTS (SELECT 1 FROM notifications m WHERE m.entity_id = n.entity_id AND m.created_at > n.created_at);
END $$;
--> statement-breakpoint
-- Lo resuelto deja de reclamar atención.
CREATE FUNCTION close_notifications() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
BEGIN
  UPDATE notifications SET read_at = now() WHERE read_at IS NULL AND user_id = r ->> 'user_id'
    AND entity_id = coalesce(CASE WHEN TG_TABLE_NAME = 'transactions' THEN r ->> 'occurrence_id' END, r ->> 'id')::uuid;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER close_notifications AFTER UPDATE ON transactions FOR EACH ROW
  WHEN (OLD.status = 'pending' AND (NEW.status <> 'pending' OR NEW.deleted_at IS NOT NULL OR NEW.occurred_on <> OLD.occurred_on)) EXECUTE FUNCTION close_notifications();
--> statement-breakpoint
CREATE TRIGGER close_notifications AFTER UPDATE ON scheduled_occurrences FOR EACH ROW
  WHEN (NEW.status IN ('executed', 'skipped', 'cancelled') AND NEW.status <> OLD.status) EXECUTE FUNCTION close_notifications();
--> statement-breakpoint
CREATE TRIGGER close_notifications_deleted AFTER DELETE ON scheduled_occurrences FOR EACH ROW EXECUTE FUNCTION close_notifications();
--> statement-breakpoint

-- La generación diaria no es un cambio de preferencias: no se audita.
CREATE OR REPLACE FUNCTION write_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o jsonb; n jsonb; r jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD) - 'synced_on'; END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW) - 'synced_on'; END IF;
  -- El movimiento que cambió el saldo ya queda auditado.
  IF TG_OP = 'UPDATE' AND (o - 'updated_at' - 'current_balance') = (n - 'updated_at' - 'current_balance') THEN RETURN NULL; END IF;
  r := coalesce(n, o);
  INSERT INTO audit_logs (user_id, table_name, record_id, action, before, after)
    VALUES (CASE WHEN TG_TABLE_NAME = 'users' THEN r ->> 'id' ELSE r ->> 'user_id' END, TG_TABLE_NAME, coalesce(r ->> 'id', r ->> 'account_id'),
      CASE WHEN TG_OP = 'UPDATE' AND o ->> 'deleted_at' IS NULL AND n ->> 'deleted_at' IS NOT NULL THEN 'soft_delete' ELSE lower(TG_OP) END, o, n);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- Generar un año de ocurrencias no es una operación sensible; cambiar su estado, sí.
DROP TRIGGER write_audit ON scheduled_occurrences;
--> statement-breakpoint
CREATE TRIGGER write_audit AFTER UPDATE ON scheduled_occurrences FOR EACH ROW EXECUTE FUNCTION write_audit();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION delete_demo_data() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); demo uuid[]; trs uuid[]; txs uuid[]; rules uuid[]; occ uuid[];
BEGIN
  IF uid IS NULL THEN RETURN 0; END IF;
  SELECT coalesce(array_agg(id), '{}') INTO demo FROM accounts WHERE user_id = uid AND is_demo;
  IF cardinality(demo) = 0 THEN RETURN 0; END IF;
  UPDATE accounts SET allow_negative = true, status = 'active' WHERE id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO trs FROM transfers WHERE user_id = uid AND (from_account_id = ANY (demo) OR to_account_id = ANY (demo));
  SELECT coalesce(array_agg(id), '{}') INTO txs FROM transactions WHERE user_id = uid AND (account_id = ANY (demo) OR transfer_id = ANY (trs));
  SELECT coalesce(array_agg(id), '{}') INTO rules FROM recurring_rules WHERE user_id = uid AND account_id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO occ FROM scheduled_occurrences WHERE user_id = uid AND (rule_id = ANY (rules) OR account_id = ANY (demo));
  UPDATE transactions SET deleted_at = now() WHERE id = ANY (txs) AND deleted_at IS NULL;
  UPDATE transfers SET deleted_at = now() WHERE id = ANY (trs) AND deleted_at IS NULL;
  SET CONSTRAINTS ALL IMMEDIATE;
  DELETE FROM transaction_attachments WHERE transaction_id = ANY (txs);
  DELETE FROM transactions WHERE id = ANY (txs);
  -- Un movimiento real que nació de una programación de ejemplo se conserva sin ese vínculo.
  UPDATE transactions SET occurrence_id = NULL WHERE occurrence_id = ANY (occ);
  DELETE FROM scheduled_occurrences WHERE id = ANY (occ);
  DELETE FROM notifications WHERE user_id = uid AND entity_id = ANY (txs || occ);
  DELETE FROM recurring_rules WHERE id = ANY (rules);
  DELETE FROM transfers WHERE id = ANY (trs);
  DELETE FROM accounts WHERE id = ANY (demo);
  RETURN cardinality(demo);
END $$;
--> statement-breakpoint

-- ---------- Permisos ----------
REVOKE EXECUTE ON FUNCTION guard_occurrence(), sync_occurrence(), refresh_notifications(), close_notifications() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION refresh_notifications() TO finanzas_app;
--> statement-breakpoint
GRANT SELECT ON commitments TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (title, body) ON notifications TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (synced_on) ON users TO finanzas_app;
--> statement-breakpoint
REVOKE UPDATE ON scheduled_occurrences FROM finanzas_app;
--> statement-breakpoint
GRANT UPDATE (status, amount, account_id, currency, category_id, description, updated_at) ON scheduled_occurrences TO finanzas_app;
--> statement-breakpoint
-- Solo se puede borrar lo que todavía no ha pasado; el resto es historial.
GRANT DELETE ON scheduled_occurrences TO finanzas_app;
--> statement-breakpoint
CREATE POLICY only_scheduled ON scheduled_occurrences AS RESTRICTIVE FOR DELETE TO finanzas_app USING (status = 'scheduled');
