-- Cada persona puede eliminar su cuenta. Se borra todo de verdad, credenciales incluidas, en una sola transacción: o todo, o nada.
-- No recibe a quién borrar: solo puede ser quien está identificado en la transacción.
CREATE FUNCTION delete_account() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); n integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'no_user' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM users WHERE id = uid FOR UPDATE; -- nadie escribe en esta cuenta mientras se borra
  INSERT INTO restore_runs (txid) VALUES (pg_current_xact_id());
  PERFORM set_config('app.restoring', 'on', true);
  DELETE FROM notifications WHERE user_id = uid;
  DELETE FROM transaction_attachments WHERE user_id = uid;
  FOR i IN REVERSE cardinality(backup_tables()) .. 1 LOOP EXECUTE format('DELETE FROM %I WHERE user_id = $1', (backup_tables())[i]) USING uid; END LOOP;
  DELETE FROM audit_logs WHERE user_id = uid;
  DELETE FROM auth.verification WHERE value = uid;
  DELETE FROM auth."user" WHERE id = uid; -- arrastra el perfil, las sesiones y la contraseña
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'no_user' USING ERRCODE = '42501'; END IF;
  DELETE FROM restore_runs WHERE txid = pg_current_xact_id();
  PERFORM set_config('app.restoring', '', true);
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION delete_account() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION delete_account() TO finanzas_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION log_security_event(event text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_user_id() IS NULL OR event NOT IN ('password_changed', 'password_reset', 'sessions_closed', 'backup_downloaded', 'restore_denied', 'delete_denied') THEN RAISE EXCEPTION 'invalid_event' USING ERRCODE = '22023'; END IF;
  INSERT INTO audit_logs (user_id, table_name, record_id, action) VALUES (app_user_id(), 'security', app_user_id(), event);
END $$;
