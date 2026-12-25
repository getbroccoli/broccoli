ALTER TABLE "allowances" ADD COLUMN "carry_over_expires_on" date;--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD COLUMN "carry_over_max_days" numeric;--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD COLUMN "carry_over_expiry_month" integer;--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD COLUMN "carry_over_expiry_day" integer;--> statement-breakpoint
-- Policies kept nothing before; an empty limit would carry every unused day.
UPDATE "time_off_policy_versions" SET "carry_over_max_days" = 0 WHERE "balance" = 'balance_from_allowance';--> statement-breakpoint
ALTER TABLE "allowance_ledger_lines" ADD CONSTRAINT "allowance_ledger_lines_set_by_admin_reason" CHECK ("allowance_ledger_lines"."cause_kind" not in ('carried_over_days_set', 'opening_balance_set')
        or "allowance_ledger_lines"."kind" not in ('carried_over', 'opening_balance') or "allowance_ledger_lines"."reason" is not null);--> statement-breakpoint
ALTER TABLE "allowances" ADD CONSTRAINT "allowances_carry_over_expires_in_leave_year" CHECK ("allowances"."carry_over_expires_on" between "allowances"."leave_year_start" and "allowances"."leave_year_end");--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD CONSTRAINT "time_off_policy_versions_carry_over_with_allowance" CHECK ("time_off_policy_versions"."balance" = 'balance_from_allowance'
        or num_nonnulls("time_off_policy_versions"."carry_over_max_days", "time_off_policy_versions"."carry_over_expiry_month", "time_off_policy_versions"."carry_over_expiry_day") = 0);--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD CONSTRAINT "time_off_policy_versions_carry_over_max_days_valid" CHECK ("time_off_policy_versions"."carry_over_max_days" >= 0);--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD CONSTRAINT "time_off_policy_versions_carry_over_expiry_both_or_neither" CHECK (("time_off_policy_versions"."carry_over_expiry_month" is null) = ("time_off_policy_versions"."carry_over_expiry_day" is null));--> statement-breakpoint
ALTER TABLE "time_off_policy_versions" ADD CONSTRAINT "time_off_policy_versions_carry_over_expiry_valid" CHECK ("time_off_policy_versions"."carry_over_expiry_month" between 1 and 12 and "time_off_policy_versions"."carry_over_expiry_day" between 1 and
        case when "time_off_policy_versions"."carry_over_expiry_month" = 2 then 28
          when "time_off_policy_versions"."carry_over_expiry_month" in (4, 6, 9, 11) then 30 else 31 end);