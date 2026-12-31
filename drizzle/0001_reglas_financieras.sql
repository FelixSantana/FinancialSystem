-- Reglas que la base garantiza aunque la aplicación tenga un error.
-- Códigos de error propios (los traduce src/server/errores.ts):
--   FP001 saldo insuficiente          FP002 cuenta no activa
--   FP003 ejecutado con fecha futura  FP004 anterior a la apertura de la cuenta
--   FP005 categoría de otro tipo      FP006 pago mayor que la deuda
--   FP007 registro eliminado          FP008 clave de idempotencia reutilizada
--   FP009 transferencia incoherente   FP010 cierre de cuenta con saldo
--   FP011 tipo de cuenta incorrecto

INSERT INTO currencies (code, symbol, name) VALUES
  ('DOP', 'RD$', 'Peso dominicano'), ('USD', 'US$', 'Dólar estadounidense'), ('EUR', '€', 'Euro');
--> statement-breakpoint
CREATE FUNCTION app_user_id() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint

-- ---------- Alta de usuario: perfil y catálogos nacen junto con la credencial ----------
CREATE FUNCTION provision_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO users (id, display_name) VALUES (NEW.id, NEW.name);
  INSERT INTO categories (user_id, kind, name)
    SELECT NEW.id, 'expense', unnest(ARRAY['Alimentación', 'Supermercado', 'Transporte', 'Combustible', 'Vivienda',
      'Servicios', 'Internet', 'Electricidad', 'Salud', 'Entretenimiento', 'Educación', 'Compras personales',
      'Suscripciones', 'Deudas', 'Otros']);
  INSERT INTO categories (user_id, kind, name)
    SELECT NEW.id, 'income', unnest(ARRAY['Salario', 'Bonificaciones', 'Comisiones', 'Trabajos independientes',
      'Ventas', 'Reembolsos', 'Intereses', 'Otros']);
  INSERT INTO payment_methods (user_id, name)
    SELECT NEW.id, unnest(ARRAY['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia', 'Cheque']);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER provision_user AFTER INSERT ON auth."user" FOR EACH ROW EXECUTE FUNCTION provision_user();
--> statement-breakpoint

-- ---------- updated_at ----------
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'updated_at'
  LOOP EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t); END LOOP;
END $$;
--> statement-breakpoint

-- ---------- Cuentas ----------
CREATE FUNCTION guard_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.current_balance := 0; -- el saldo inicial entra como movimiento 'opening'
  ELSIF NEW.status = 'closed' AND OLD.status <> 'closed' AND NEW.current_balance <> 0 THEN
    RAISE EXCEPTION 'account_not_empty' USING ERRCODE = 'FP010';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_account BEFORE INSERT OR UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION guard_account();
--> statement-breakpoint
CREATE FUNCTION guard_account_subtype() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND type::text = TG_ARGV[0]) THEN
    RAISE EXCEPTION 'wrong_account_type' USING ERRCODE = 'FP011';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_subtype BEFORE INSERT OR UPDATE ON credit_cards FOR EACH ROW EXECUTE FUNCTION guard_account_subtype('credit_card');
--> statement-breakpoint
CREATE TRIGGER guard_subtype BEFORE INSERT OR UPDATE ON debts FOR EACH ROW EXECUTE FUNCTION guard_account_subtype('loan');
--> statement-breakpoint

-- ---------- Categoría del mismo tipo que el registro ----------
CREATE FUNCTION guard_category_kind() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE expected text := coalesce(to_jsonb(NEW) ->> 'kind', 'expense');
BEGIN
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM categories WHERE id = NEW.category_id AND user_id = NEW.user_id AND kind::text = expected) THEN
    RAISE EXCEPTION 'wrong_category_kind' USING ERRCODE = 'FP005';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_category BEFORE INSERT OR UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION guard_category_kind();
--> statement-breakpoint
CREATE TRIGGER guard_category BEFORE INSERT OR UPDATE ON recurring_rules FOR EACH ROW EXECUTE FUNCTION guard_category_kind();
--> statement-breakpoint
CREATE TRIGGER guard_category BEFORE INSERT OR UPDATE ON budgets FOR EACH ROW EXECUTE FUNCTION guard_category_kind();
--> statement-breakpoint

-- ---------- Movimientos: validación ----------
CREATE FUNCTION guard_transaction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE acc accounts%ROWTYPE; today date;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'record_deleted' USING ERRCODE = 'FP007';
  END IF;

  IF NEW.status = 'completed' THEN NEW.completed_at := coalesce(NEW.completed_at, now());
  ELSE NEW.completed_at := NULL; END IF;

  SELECT * INTO acc FROM accounts WHERE id = NEW.account_id AND user_id = NEW.user_id;
  IF NOT FOUND THEN RETURN NEW; END IF; -- la clave foránea compuesta lo rechaza

  IF acc.type = 'credit_card' AND NEW.kind = 'expense' THEN NEW.charge_type := coalesce(NEW.charge_type, 'purchase');
  ELSE NEW.charge_type := NULL; END IF;

  -- Inactiva: no admite cambios, pero sí anular. Cerrada: su libro queda congelado.
  IF acc.status = 'closed' OR (acc.status = 'inactive' AND NEW.deleted_at IS NULL) OR (TG_OP = 'UPDATE'
     AND OLD.account_id <> NEW.account_id AND EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id AND status = 'closed')) THEN
    RAISE EXCEPTION 'account_not_active' USING ERRCODE = 'FP002';
  END IF;

  IF NEW.deleted_at IS NULL AND NEW.status = 'completed' THEN
    SELECT (now() AT TIME ZONE time_zone)::date INTO today FROM users WHERE id = NEW.user_id;
    IF NEW.occurred_on > today THEN RAISE EXCEPTION 'completed_in_future' USING ERRCODE = 'FP003'; END IF;
    IF NEW.occurred_on < acc.opened_on THEN RAISE EXCEPTION 'before_account_opening' USING ERRCODE = 'FP004'; END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_transaction BEFORE INSERT OR UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION guard_transaction();
--> statement-breakpoint

-- ---------- Saldos: solo cambian aquí, en la misma transacción que el movimiento ----------
CREATE FUNCTION move_balance(p_account uuid, p_delta numeric) RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE acc accounts%ROWTYPE;
BEGIN
  IF p_delta = 0 THEN RETURN; END IF;
  UPDATE accounts SET current_balance = current_balance + p_delta WHERE id = p_account RETURNING * INTO acc;
  IF p_delta < 0 AND NOT acc.is_liability AND NOT acc.allow_negative AND acc.current_balance < 0 THEN
    RAISE EXCEPTION 'insufficient_funds' USING ERRCODE = 'FP001';
  END IF;
  IF p_delta > 0 AND acc.type = 'loan' AND acc.current_balance > 0 THEN
    RAISE EXCEPTION 'debt_overpaid' USING ERRCODE = 'FP006';
  END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION apply_transaction_balance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE before_amount numeric := 0; after_amount numeric := 0;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND OLD.deleted_at IS NULL THEN before_amount := OLD.signed_amount; END IF;
  IF NEW.status = 'completed' AND NEW.deleted_at IS NULL THEN after_amount := NEW.signed_amount; END IF;
  IF TG_OP = 'UPDATE' AND OLD.account_id <> NEW.account_id THEN
    -- Orden fijo de bloqueo para que dos cambios cruzados no se bloqueen entre sí.
    PERFORM 1 FROM accounts WHERE id IN (OLD.account_id, NEW.account_id) ORDER BY id FOR UPDATE;
    PERFORM move_balance(OLD.account_id, -before_amount);
    PERFORM move_balance(NEW.account_id, after_amount);
  ELSE
    PERFORM move_balance(NEW.account_id, after_amount - before_amount);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER apply_balance AFTER INSERT OR UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION apply_transaction_balance();
--> statement-breakpoint

-- ---------- Transferencias: dos patas que cuadran, comprobadas al confirmar ----------
CREATE FUNCTION check_transfer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tr transfers%ROWTYPE; src accounts%ROWTYPE; dst accounts%ROWTYPE; live int; good int; tid uuid;
BEGIN
  tid := CASE WHEN TG_TABLE_NAME = 'transfers' THEN (to_jsonb(NEW) ->> 'id')::uuid ELSE (to_jsonb(NEW) ->> 'transfer_id')::uuid END;
  IF tid IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO tr FROM transfers WHERE id = tid;
  SELECT * INTO src FROM accounts WHERE id = tr.from_account_id;
  SELECT * INTO dst FROM accounts WHERE id = tr.to_account_id;
  SELECT count(*), count(*) FILTER (WHERE occurred_on = tr.transferred_on AND (
      (kind = 'transfer_out' AND account_id = tr.from_account_id AND amount = tr.from_amount) OR
      (kind = 'transfer_in' AND account_id = tr.to_account_id AND amount = tr.to_amount)))
    INTO live, good FROM transactions WHERE transfer_id = tid AND deleted_at IS NULL;
  IF (tr.deleted_at IS NULL AND (live <> 2 OR good <> 2)) OR (tr.deleted_at IS NOT NULL AND live <> 0)
     OR (src.currency = dst.currency AND tr.from_amount <> tr.to_amount)
     OR NOT (CASE tr.purpose
       WHEN 'card_payment' THEN dst.type = 'credit_card' AND NOT src.is_liability
       WHEN 'debt_payment' THEN dst.type = 'loan' AND NOT src.is_liability
       WHEN 'savings' THEN NOT dst.is_liability AND NOT src.is_liability
       ELSE NOT dst.is_liability END) THEN
    RAISE EXCEPTION 'transfer_inconsistent' USING ERRCODE = 'FP009';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER check_transfer AFTER INSERT OR UPDATE ON transfers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_transfer();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER check_transfer AFTER INSERT OR UPDATE ON transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.transfer_id IS NOT NULL) EXECUTE FUNCTION check_transfer();
--> statement-breakpoint

-- Repetir la llamada con la misma clave devuelve la transferencia original sin duplicarla.
CREATE FUNCTION create_transfer(p_key uuid, p_from uuid, p_to uuid, p_from_amount numeric, p_to_amount numeric,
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
    VALUES (uid, p_from, src.currency, 'transfer_out', -1, p_from_amount, 'completed', p_on, 'Transferencia a ' || dst.name, p_notes, tid, gen_random_uuid()),
           (uid, p_to, dst.currency, 'transfer_in', 1, p_to_amount, 'completed', p_on, 'Transferencia desde ' || src.name, p_notes, tid, gen_random_uuid());
  RETURN tid;
END $$;
--> statement-breakpoint
CREATE FUNCTION delete_transfer(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM accounts WHERE id IN (SELECT unnest(ARRAY[from_account_id, to_account_id]) FROM transfers WHERE id = p_id) ORDER BY id FOR UPDATE;
  UPDATE transactions SET deleted_at = now() WHERE transfer_id = p_id AND deleted_at IS NULL;
  UPDATE transfers SET deleted_at = now() WHERE id = p_id AND deleted_at IS NULL;
END $$;
--> statement-breakpoint

-- ---------- Auditoría ----------
CREATE FUNCTION write_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o jsonb; n jsonb; r jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  -- El movimiento que cambió el saldo ya queda auditado.
  IF TG_OP = 'UPDATE' AND (o - 'updated_at' - 'current_balance') = (n - 'updated_at' - 'current_balance') THEN RETURN NULL; END IF;
  r := coalesce(n, o);
  INSERT INTO audit_logs (user_id, table_name, record_id, action, before, after)
    VALUES (CASE WHEN TG_TABLE_NAME = 'users' THEN r ->> 'id' ELSE r ->> 'user_id' END, TG_TABLE_NAME, coalesce(r ->> 'id', r ->> 'account_id'),
      CASE WHEN TG_OP = 'UPDATE' AND o ->> 'deleted_at' IS NULL AND n ->> 'deleted_at' IS NOT NULL THEN 'soft_delete' ELSE lower(TG_OP) END, o, n);
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['accounts', 'transactions', 'transfers', 'recurring_rules', 'scheduled_occurrences', 'credit_cards',
    'debts', 'debt_payments', 'savings_goals', 'savings_contributions', 'exchange_rates']
  LOOP EXECUTE format('CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION write_audit()', t); END LOOP;
  CREATE TRIGGER write_audit AFTER INSERT OR UPDATE OR DELETE ON budgets FOR EACH ROW EXECUTE FUNCTION write_audit();
  CREATE TRIGGER write_audit AFTER UPDATE ON users FOR EACH ROW EXECUTE FUNCTION write_audit();
END $$;
--> statement-breakpoint

-- ---------- Lecturas ----------
CREATE VIEW credit_card_transactions WITH (security_invoker = true) AS
  SELECT t.id, t.user_id, t.account_id AS card_id, t.occurred_on, t.description, t.amount, t.signed_amount, t.currency, t.status, t.category_id, t.transfer_id,
    CASE WHEN t.kind = 'expense' THEN t.charge_type::text WHEN t.kind = 'transfer_in' THEN 'payment'
         WHEN t.kind = 'income' THEN 'refund' WHEN t.kind = 'transfer_out' THEN 'cash_advance' ELSE t.kind::text END AS movement
  FROM transactions t JOIN accounts a ON a.id = t.account_id AND a.type = 'credit_card' WHERE t.deleted_at IS NULL;
--> statement-breakpoint
-- Debe estar siempre vacía: cuentas cuyo saldo guardado no coincide con su libro.
CREATE VIEW account_balance_drift WITH (security_invoker = true) AS
  SELECT a.id, a.user_id, a.current_balance, coalesce(sum(t.signed_amount), 0) AS ledger_balance
  FROM accounts a LEFT JOIN transactions t ON t.account_id = a.id AND t.status = 'completed' AND t.deleted_at IS NULL
  GROUP BY a.id HAVING a.current_balance <> coalesce(sum(t.signed_amount), 0);
--> statement-breakpoint
-- Un renglón por moneda, sin convertir ni mezclar monedas.
--   book       dinero que existe hoy en efectivo y bancos (saldo contable)
--   reserved   apartado en metas activas
--   committed  gastos pendientes que saldrán de esas cuentas hasta p_until, atrasados incluidos
--   available  book - reserved - committed
--   projected  book + ingresos esperados - committed (estimación, no es dinero disponible)
--   owed       deuda en tarjetas y préstamos
CREATE FUNCTION financial_summary(p_until date) RETURNS TABLE (currency char(3), book numeric, reserved numeric, committed numeric,
  available numeric, expected_income numeric, projected numeric, owed numeric) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH acc AS (SELECT * FROM accounts WHERE status <> 'closed'),
  saldo AS (SELECT currency, coalesce(sum(current_balance) FILTER (WHERE NOT is_liability), 0) AS book,
      coalesce(sum(greatest(-current_balance, 0)) FILTER (WHERE is_liability), 0) AS owed FROM acc GROUP BY currency),
  pend AS (SELECT t.currency, coalesce(sum(amount) FILTER (WHERE kind = 'expense'), 0) AS committed,
      coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0) AS expected
    FROM transactions t JOIN acc a ON a.id = t.account_id AND NOT a.is_liability
    WHERE t.status = 'pending' AND t.deleted_at IS NULL AND t.occurred_on <= p_until GROUP BY t.currency),
  meta AS (SELECT a.currency, sum(c.amount) AS reserved FROM savings_contributions c
    JOIN savings_goals g ON g.id = c.goal_id AND g.status IN ('active', 'paused') JOIN acc a ON a.id = g.account_id GROUP BY a.currency)
  SELECT s.currency, s.book, coalesce(m.reserved, 0), coalesce(p.committed, 0),
    s.book - coalesce(m.reserved, 0) - coalesce(p.committed, 0), coalesce(p.expected, 0),
    s.book + coalesce(p.expected, 0) - coalesce(p.committed, 0), s.owed
  FROM saldo s LEFT JOIN pend p USING (currency) LEFT JOIN meta m USING (currency) ORDER BY s.currency
$$;
--> statement-breakpoint

-- ---------- Aislamiento por usuario (RLS) ----------
DO $$ DECLARE t text; col text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF t = 'currencies' THEN
      CREATE POLICY read_all ON currencies FOR SELECT TO finanzas_app USING (true);
    ELSE
      col := CASE WHEN t = 'users' THEN 'id' ELSE 'user_id' END;
      EXECUTE format('CREATE POLICY own_rows ON %I TO finanzas_app USING (%I = (SELECT app_user_id())) WITH CHECK (%I = (SELECT app_user_id()))', t, col, col);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint

-- ---------- Permisos mínimos ----------
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA auth TO finanzas_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO finanzas_auth;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO finanzas_app;
--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA public TO finanzas_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_user_id(), financial_summary(date), delete_transfer(uuid),
  create_transfer(uuid, uuid, uuid, numeric, numeric, date, transfer_purpose, text) TO finanzas_app;
--> statement-breakpoint
GRANT INSERT ON accounts, categories, subcategories, payment_methods, transfers, transactions, transaction_attachments, recurring_rules,
  scheduled_occurrences, credit_cards, debts, debt_payments, budgets, savings_goals, savings_contributions, notifications, exchange_rates TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE ON categories, subcategories, payment_methods, recurring_rules, scheduled_occurrences, credit_cards, debts, budgets,
  savings_goals, exchange_rates TO finanzas_app;
--> statement-breakpoint
-- Sin permiso sobre current_balance, currency ni type: el saldo no se puede editar a mano.
GRANT UPDATE (name, institution, allow_negative, status, description, updated_at) ON accounts TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (account_id, currency, amount, direction, status, occurred_on, description, category_id, subcategory_id, payment_method_id, expense_type,
  charge_type, income_source, notes, completed_at, deleted_at, updated_at) ON transactions TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (notes, deleted_at, updated_at) ON transfers TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (display_name, base_currency, time_zone, date_format, theme, reminder_days, updated_at) ON users TO finanzas_app;
--> statement-breakpoint
GRANT UPDATE (read_at) ON notifications TO finanzas_app;
--> statement-breakpoint
GRANT DELETE ON budgets, notifications, exchange_rates, transaction_attachments TO finanzas_app;
