ALTER TABLE "transaction_attachments" DROP CONSTRAINT "transaction_attachments_storage_key_unique";--> statement-breakpoint
ALTER TABLE "transaction_attachments" DROP CONSTRAINT "attachments_valid";--> statement-breakpoint
CREATE INDEX "attachments_transaction_idx" ON "transaction_attachments" USING btree ("transaction_id");--> statement-breakpoint
ALTER TABLE "transaction_attachments" DROP COLUMN "storage_key";--> statement-breakpoint
ALTER TABLE "transaction_attachments" ADD CONSTRAINT "attachments_valid" CHECK ("transaction_attachments"."mime_type" in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp') and "transaction_attachments"."size_bytes" between 1 and 4194304);