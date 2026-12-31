-- Una transferencia entre cuentas de demostración también es de demostración.
CREATE FUNCTION mark_demo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb := to_jsonb(NEW);
BEGIN
  IF TG_TABLE_NAME = 'transfers' THEN
    NEW.is_demo := (SELECT bool_and(is_demo) FROM accounts WHERE id IN ((r ->> 'from_account_id')::uuid, (r ->> 'to_account_id')::uuid));
  ELSIF r ->> 'transfer_id' IS NOT NULL THEN
    NEW.is_demo := (SELECT is_demo FROM transfers WHERE id = (r ->> 'transfer_id')::uuid);
  ELSE
    NEW.is_demo := (SELECT is_demo FROM accounts WHERE id = (r ->> 'account_id')::uuid);
  END IF;
  NEW.is_demo := coalesce(NEW.is_demo, false);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER mark_demo BEFORE INSERT ON transfers FOR EACH ROW EXECUTE FUNCTION mark_demo();
--> statement-breakpoint
CREATE TRIGGER mark_demo BEFORE INSERT OR UPDATE OF account_id ON transactions FOR EACH ROW EXECUTE FUNCTION mark_demo();
--> statement-breakpoint

-- Borra las cuentas de demostración del usuario actual y todo lo registrado en ellas.
-- Primero anula (para devolver el saldo de cualquier cuenta real que haya participado)
-- y después elimina. Es la única operación que borra movimientos de verdad.
CREATE FUNCTION delete_demo_data() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid text := app_user_id(); demo uuid[]; trs uuid[]; txs uuid[];
BEGIN
  IF uid IS NULL THEN RETURN 0; END IF;
  SELECT coalesce(array_agg(id), '{}') INTO demo FROM accounts WHERE user_id = uid AND is_demo;
  IF cardinality(demo) = 0 THEN RETURN 0; END IF;
  UPDATE accounts SET allow_negative = true, status = 'active' WHERE id = ANY (demo);
  SELECT coalesce(array_agg(id), '{}') INTO trs FROM transfers WHERE user_id = uid AND (from_account_id = ANY (demo) OR to_account_id = ANY (demo));
  SELECT coalesce(array_agg(id), '{}') INTO txs FROM transactions WHERE user_id = uid AND (account_id = ANY (demo) OR transfer_id = ANY (trs));
  UPDATE transactions SET deleted_at = now() WHERE id = ANY (txs) AND deleted_at IS NULL;
  UPDATE transfers SET deleted_at = now() WHERE id = ANY (trs) AND deleted_at IS NULL;
  SET CONSTRAINTS ALL IMMEDIATE;
  DELETE FROM transaction_attachments WHERE transaction_id = ANY (txs);
  DELETE FROM transactions WHERE id = ANY (txs);
  DELETE FROM transfers WHERE id = ANY (trs);
  DELETE FROM accounts WHERE id = ANY (demo);
  RETURN cardinality(demo);
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION mark_demo(), delete_demo_data() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION delete_demo_data() TO finanzas_app;
--> statement-breakpoint
-- Búsqueda sin distinguir mayúsculas ni acentos.
CREATE FUNCTION plain_text(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT translate(lower(t), 'áéíóúüñ', 'aeiouun') $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION plain_text(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION plain_text(text) TO finanzas_app;
