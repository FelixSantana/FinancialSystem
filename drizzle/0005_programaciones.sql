ALTER TABLE "recurring_rules" ADD COLUMN "generate_from" date NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD COLUMN "account_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD COLUMN "currency" char(3) NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD COLUMN "description" text NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "synced_on" date;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD CONSTRAINT "occurrences_account_fk" FOREIGN KEY ("user_id","account_id","currency") REFERENCES "public"."accounts"("user_id","id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_occurrences" ADD CONSTRAINT "occurrences_category_fk" FOREIGN KEY ("user_id","category_id") REFERENCES "public"."categories"("user_id","id") ON DELETE no action ON UPDATE no action;