-- Copia de seguridad, restauración y registro de operaciones sensibles.

-- El orden respeta las claves foráneas: se inserta así y se borra al revés.
CREATE FUNCTION backup_tables() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT ARRAY['accounts', 'categories', 'subcategories', 'payment_methods', 'transfers', 'recurring_rules', 'scheduled_occurrences', 'transactions',
    'credit_cards', 'debts', 'debt_payments', 'budgets', 'savings_goals', 'savings_contributions', 'exchange_rates'] $$;
--> statement-breakpoint
-- Con los permisos de quien llama: la RLS decide qué filas entran. Devuelve texto para que JavaScript nunca convierta un importe a número.
CREATE FUNCTION export_backup() RETURNS text LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE d jsonb := '{}'; t text; filas jsonb; adj jsonb; perfil jsonb;
BEGIN
  IF app_user_id() IS NULL THEN RAISE EXCEPTION 'no_user' USING ERRCODE = '42501'; END IF;
  FOREACH t IN ARRAY backup_tables() LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(x) - ''user_id'' ORDER BY x.created_at, to_jsonb(x)::text), ''[]'') FROM %I x', t) INTO filas;
    d := d || jsonb_build_object(t, filas);
  END LOOP;
  SELECT jsonb_build_object('display_name', display_name, 'base_currency', base_currency, 'time_zone', time_zone, 'theme', theme, 'reminder_days', reminder_days) INTO perfil FROM users WHERE id = app_user_id();
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'movimiento', a.transaction_id, 'nombre', a.file_name) ORDER BY a.created_at, a.id), '[]') INTO adj
    FROM transaction_attachments a JOIN transactions x ON x.id = a.transaction_id WHERE x.deleted_at IS NULL;
  RETURN jsonb_build_object('formato', 'finanzas-pro', 'version', 1, 'creado', now(), 'perfil', perfil, 'datos', d, 'comprobantes', adj)::text;
END $$;
--> statement-breakpoint
-- Reemplaza TODO lo del usuario por el contenido del archivo, o no cambia nada. El archivo no es de fiar: el dueño de cada fila lo pone
-- la base, los saldos se recalculan desde el libro y las reglas que normalmente vigilan los triggers se comprueban al final.
CREATE FUNCTION restore_backup(payload text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); p jsonb; d jsonb; t text; cols text; n integer; total integer := 0; hoy date;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'no_user' USING ERRCODE = '42501'; END IF;
  BEGIN p := payload::jsonb; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'backup_format' USING ERRCODE = 'FP015'; END;
  IF p ->> 'formato' IS DISTINCT FROM 'finanzas-pro' OR p ->> 'version' IS DISTINCT FROM '1' OR jsonb_typeof(p -> 'datos') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'backup_format' USING ERRCODE = 'FP015'; END IF;
  d := p -> 'datos';
  FOREACH t IN ARRAY backup_tables() LOOP
    IF jsonb_typeof(d -> t) IS DISTINCT FROM 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(d -> t) x WHERE jsonb_typeof(x) <> 'object')
      THEN RAISE EXCEPTION 'backup_format' USING ERRCODE = 'FP015'; END IF;
  END LOOP;
  SELECT (now() AT TIME ZONE time_zone)::date INTO hoy FROM users WHERE id = uid;

  -- Las claves foráneas y los CHECK siguen activos; solo se apagan los triggers propios, que darían por nuevas unas filas que son historia.
  FOREACH t IN ARRAY backup_tables() LOOP EXECUTE format('ALTER TABLE %I DISABLE TRIGGER USER', t); END LOOP;

  -- Los comprobantes que ya están y siguen teniendo movimiento se conservan: no viajan en este archivo.
  CREATE TEMP TABLE kept_attachments ON COMMIT DROP AS SELECT * FROM transaction_attachments
    WHERE user_id = uid AND transaction_id::text IN (SELECT x ->> 'id' FROM jsonb_array_elements(d -> 'transactions') x);
  DELETE FROM notifications WHERE user_id = uid;
  DELETE FROM transaction_attachments WHERE user_id = uid;
  FOR i IN REVERSE cardinality(backup_tables()) .. 1 LOOP EXECUTE format('DELETE FROM %I WHERE user_id = $1', (backup_tables())[i]) USING uid; END LOOP;

  FOREACH t IN ARRAY backup_tables() LOOP
    CONTINUE WHEN jsonb_array_length(d -> t) = 0;
    -- Solo columnas que el archivo trae: una copia vieja usa los valores por defecto de las nuevas.
    SELECT string_agg(quote_ident(column_name), ', ') INTO cols FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND is_generated = 'NEVER' AND column_name <> 'user_id' AND d -> t -> 0 ? column_name;
    EXECUTE format('INSERT INTO %I (user_id, %s) SELECT $1, %s FROM jsonb_populate_recordset(NULL::%I, $2)', t, cols, cols, t) USING uid, d -> t;
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  END LOOP;
  INSERT INTO transaction_attachments SELECT * FROM kept_attachments;
  DROP TABLE kept_attachments;

  UPDATE accounts a SET current_balance = coalesce((SELECT sum(x.signed_amount) FROM transactions x WHERE x.account_id = a.id AND x.status = 'completed' AND x.deleted_at IS NULL), 0) WHERE a.user_id = uid;
  IF EXISTS (SELECT 1 FROM accounts WHERE user_id = uid AND (current_balance = 'NaN' OR (NOT is_liability AND NOT allow_negative AND current_balance < 0) OR (type = 'loan' AND current_balance > 0) OR (status = 'closed' AND current_balance <> 0)))
    OR EXISTS (SELECT 1 FROM transactions x JOIN accounts a ON a.id = x.account_id WHERE x.user_id = uid AND (x.currency <> a.currency OR x.occurred_on < '1990-01-01' OR x.occurred_on > '2200-01-01'
      OR (x.status = 'completed' AND x.deleted_at IS NULL AND (x.occurred_on > hoy OR x.occurred_on < a.opened_on))))
    OR EXISTS (SELECT 1 FROM transactions x JOIN categories c ON c.id = x.category_id WHERE x.user_id = uid AND c.kind::text <> x.kind::text)
    OR EXISTS (SELECT 1 FROM transfers r LEFT JOIN transactions x ON x.transfer_id = r.id AND x.deleted_at IS NULL WHERE r.user_id = uid GROUP BY r.id
      HAVING CASE WHEN r.deleted_at IS NULL THEN count(x.id) <> 2 OR count(*) FILTER (WHERE x.kind = 'transfer_out' AND x.account_id = r.from_account_id AND x.amount = r.from_amount) <> 1
        OR count(*) FILTER (WHERE x.kind = 'transfer_in' AND x.account_id = r.to_account_id AND x.amount = r.to_amount) <> 1 ELSE count(x.id) <> 0 END)
    OR EXISTS (SELECT 1 FROM scheduled_occurrences o WHERE o.user_id = uid AND o.status = 'executed'
      AND NOT EXISTS (SELECT 1 FROM transactions x WHERE x.occurrence_id = o.id AND x.status = 'completed' AND x.deleted_at IS NULL))
    OR EXISTS (SELECT 1 FROM credit_cards k JOIN accounts a ON a.id = k.account_id WHERE k.user_id = uid AND a.type <> 'credit_card')
    OR EXISTS (SELECT 1 FROM debts k JOIN accounts a ON a.id = k.account_id WHERE k.user_id = uid AND a.type <> 'loan')
    OR EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = uid AND ((a.type = 'credit_card' AND NOT EXISTS (SELECT 1 FROM credit_cards k WHERE k.account_id = a.id)) OR (a.type = 'loan' AND NOT EXISTS (SELECT 1 FROM debts k WHERE k.account_id = a.id))))
    OR EXISTS (SELECT 1 FROM recurring_rules r WHERE r.user_id = uid AND (r.starts_on < '1990-01-01' OR r.starts_on > '2200-01-01'))
    THEN RAISE EXCEPTION 'backup_inconsistent' USING ERRCODE = 'FP016'; END IF;

  UPDATE users u SET display_name = left(coalesce(nullif(trim(p #>> '{perfil,display_name}'), ''), u.display_name), 80), base_currency = coalesce(p #>> '{perfil,base_currency}', u.base_currency),
    theme = coalesce((p #>> '{perfil,theme}')::theme_preference, u.theme),
    time_zone = coalesce((SELECT z.name FROM pg_timezone_names z WHERE z.name = p #>> '{perfil,time_zone}'), u.time_zone),
    reminder_days = coalesce((SELECT array_agg(v::smallint ORDER BY v::smallint DESC) FROM jsonb_array_elements_text(p #> '{perfil,reminder_days}') v WHERE v IN ('7', '3', '1', '0')), u.reminder_days), synced_on = NULL WHERE u.id = uid;
  FOREACH t IN ARRAY backup_tables() LOOP EXECUTE format('ALTER TABLE %I ENABLE TRIGGER USER', t); END LOOP;
  INSERT INTO audit_logs (user_id, table_name, record_id, action, after) VALUES (uid, 'security', uid, 'backup_restored', jsonb_build_object('registros', total));
  RETURN total;
END $$;
--> statement-breakpoint
CREATE FUNCTION log_security_event(event text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_user_id() IS NULL OR event NOT IN ('password_changed', 'password_reset', 'sessions_closed', 'backup_downloaded', 'restore_denied') THEN RAISE EXCEPTION 'invalid_event' USING ERRCODE = '22023'; END IF;
  INSERT INTO audit_logs (user_id, table_name, record_id, action) VALUES (app_user_id(), 'security', app_user_id(), event);
END $$;
--> statement-breakpoint
CREATE INDEX audit_logs_recent_idx ON audit_logs (user_id, created_at DESC);
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION backup_tables(), export_backup(), restore_backup(text), log_security_event(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION backup_tables(), export_backup(), restore_backup(text), log_security_event(text) TO finanzas_app;
