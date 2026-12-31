ALTER TABLE "budgets" DROP CONSTRAINT "budgets_start_uq";--> statement-breakpoint
ALTER TABLE "debt_payments" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "debts" ADD COLUMN "anchor_day" smallint;--> statement-breakpoint
ALTER TABLE "savings_contributions" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_period_uq" ON "budgets" USING btree ("user_id","category_id","currency","period") WHERE "budgets"."period" <> 'custom';--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_start_uq" UNIQUE("user_id","category_id","currency","period","starts_on");