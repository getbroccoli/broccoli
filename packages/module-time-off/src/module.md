# Time off

Time off lets a company run its leave from one choice, with the public holidays of any country; the statutory minimum it knows is the UK's. A fresh workspace that runs time off has Annual leave, Sickness, Family leave and Other but no policy: time off is off, and nobody has a time off type until the owner turns time off on in setup, or the demo does. A company can then add its own types, policies, terms with different rules and one person's own policy without new code.

Hours, accrual and other countries' statutory rules arrive later as new columns, values or tables, without rewriting stored rows.

## Rules

- A balance is never stored. It is the sum of dated ledger lines, and each line names its cause.
- Ledger lines are append-only: a correction is a new line, never an update.
- Changes over time are dated rows (who is on which terms, policy assignments, employments, working patterns), never edits of the past.
- Time off reads employments, terms, working patterns and bank holidays through other modules' public operations, never their tables. Whose bank holidays apply comes with each working week; the dates come through the `BankHolidays` handle of `@getbroccoli/sdk/bankHolidays`.

## Turning time off on

Finishing setup calls `TimeOffService.applyTimeOffSetup` in the caller's transaction and keeps any policies already installed by the demo. Demo fill calls `TimeOffService.turnOnTimeOff`. Both operations take one entry per calendar's terms (bank holiday calendar, standard working week, one of the standard Annual leave policies), which calendar's terms each location gets, and the default terms' calendar (England and Wales unless sent; its entry is required). The Company defaults page sends the same week and policy for every calendar. The UK statutory minimum is refused when any calendar is outside the UK. Demo fill refuses with CONFLICT ("Time off is already on.") once any terms have a policy. Otherwise the module sets the terms up through the employees module (see [terms](../../api/src/modules/employees/module.md#terms)), gives each a copy of its standard Annual leave policy and a record-only policy for every other type, and ensures any existing members' allowances. The imported people join their locations' terms directly; `employees.added` ensures their allowances after commit. `timeOff.time_off_turned_on` logs the outcome after commit. "Skip, turn on later" calls nothing.

`TimeOffSetupService` serves the Company defaults page: the standard Annual leave policies and a suggestion of whose public holidays apply per location. The suggestion is one decisions request with the location names only, each under its own key, unmasked (`unmaskedKeys`), at most 100, and knows the UK's nations and Germany's states; an unsure or unclear answer, or no answer at all (an external agent, no key, a failed request), is England and Wales, marked for the owner to check.

## Data model

- **`time_off_types`:** a kind of time off: Annual leave, Sickness, Family leave, Other, or the company's own. `type_key` marks the four seeded types, so rules never depend on a name. `unit` is what its time off is counted in, `day` or `hour`; every type is `day`, and only days are counted so far. `icon` and `colour` are how lists show it; null means the default, a sun on yellow, which GraphQL returns in its place. Names are unique ignoring case and surrounding spaces. `private` hides the reason from colleagues and stays true for Sickness. Admins add a type and change its name, icon, colour and privacy in Settings (`createType`, `changeType`); a new type has no policy, so no terms offer it until they get one. `deleteType` deletes any type, a seeded one too, with its policies, exceptions and allowances, and refuses one with any time off on record; starting over inserts deleted seeded types again.
- **`terms`** and **`employee_terms`** (employees module): named sets of people, such as "England and Wales" or "UK office", and who is on which terms from when to when. A new person starts on their location's default terms, else on the default terms ("England and Wales" unless setup gave them another calendar); see the [employees module](../../api/src/modules/employees/module.md#terms).
- **`time_off_policies`:** a policy for one type: one set of terms' own (`terms_id`, no name; at most one per terms and type), or a named one that people are put on one by one through assignments.
- **`time_off_policy_versions`:** a policy's rules from `start_date` to `end_date`: `balance` (`balance_from_allowance`, `unlimited_balance`, `no_balance`), bank holidays (included in the allowance or on top) and the leave year start (a fixed date or the employee's start date). A policy's versions never overlap and are never edited: a change ends one and adds the next. No version on a date: the policy does not apply that day, and for terms the type is not offered.
- **`time_off_allowance_rules`:** the parts that add up to a version's allowance, never edited either. A rule outlives a removed version (its version id becomes null), since ledger lines granted from it point at it; deleting every policy deletes these too:
  - `yearly_entitlement`: days for a working week, as contracts state them (28 for 5), with an optional `max_days`;
  - `service_extra`: extra days after a number of years of service.
- **`time_off_policy_assignments`:** exceptions, meaning one person on a named policy between two dates; never a terms' own. A person's row without a policy or version is a stop: the type is not offered to them then, whatever their terms give (`stopOffering`; history value `{"startDate": …, "notOffered": true}`). Reset setup and Exit demo delete every policy and allowance, and the company's own types, and give the seeded types back their names, looks and privacy.
- **`allowances`:** one person's allowance for one type and one leave year. It has no amount column; its dates are fixed when it is created and never change.
- **`allowance_ledger_lines`:** every change to an allowance (grants, bank holidays, booked days, manual adjustments, rounding), with its effective date, cause and author.
- **`time_off`:** a person's time off and where it stands (`pending_approval`, `approved`, `rejected`, `cancelled`), never what waits on it. A request sets `requested_at`; its decision sets `decided_at`, `decided_by_employee_id` (null once that employee is deleted) and `decision_comment`, and an approval that ended without a decision leaves them null on `cancelled`. Cancelling sets `cancelled_at` and `cancelled_by_employee_id` (null for a caller without an employee, or once that employee is deleted); an approval that ended without a decision sets neither.
- **`time_off_days`:** the days of a time off, each a full day, a morning or an afternoon. What a day costs is written as ledger lines, never stored on the day.

## Standard leave policies

Code constants (`domain/standardLeavePolicies.ts`) that turning time off on copies into terms, each `balance_from_allowance` with a leave year from 1 January and found by its key, never by name:

- `uk_statutory_minimum`, "UK statutory minimum": 28 for 5, `max_days` 28, bank holidays included;
- `uk_20_days_plus_bank_holidays`: 20 for 5, bank holidays on top;
- `uk_25_days_plus_bank_holidays`: 25 for 5, bank holidays on top.

## Allowance engine

`TimeOffService.ensureAllowances` is the only code that writes allowances and their engine lines (grants, bank holidays taken, rounding, booked days, days carried over by a policy and carried days that expired). It joins the caller's transaction and is trusted, so the caller checks permissions and logs the outcome after commit. It locks existing employee rows in id order until the transaction ends and skips missing employees, so concurrent runs for one person take turns with employee changes and deletion. For each person and type:

1. Every allowance whose leave year has not ended is recalculated. A closed one is recalculated only when an end date changes and the leave year ran past the earlier of the old and new dates, since leavers are often recorded late; those years go first, oldest to newest.
2. An allowance is created for the leave year of the policy that applies on the later of today (London) and the person's start, unless one already overlaps it or the person is employed on none of its days. A `no_balance` policy gets none; an `unlimited_balance` one gets no lines.
3. The target (`domain/allowanceCalculator.ts`) splits the leave year wherever the employment, policy version, working week or service step changes, and pro-rates each rule by the part's days per week and share of the year. Under a UK calendar, on-top policies add the year's bank holidays for the days per week and take each one that falls on a working day; under any other calendar they add and take nothing, since those days are free without using leave. Someone who moves between the two mid-year gets each rule for its part of the year; days per week is the number of weekdays with minutes above 0, and each bank holiday on such a working day is taken as 1 day. The grants are rounded up once to the half day.
4. Each line identity (a rule's grant, the bank holiday grant, one bank holiday, the rounding) whose lines add up to something else gets one line with the difference, author Broccoli itself, cause and ref from the call. A bank holiday's line takes effect on its date. Initial grants take effect on their first contributing day. Start-date corrections use the earlier of the previous and new starts (the year start if either is unknown), but never before the grant's first contributing day in either calculation; rounding follows the earliest changed grant. Working-pattern corrections use the later of the change date and the first contributing day. All dates stay within the allowance year. The idempotency key is `allowanceId:identity:n`, `n` the identity's existing lines: a repeat appends nothing.

### Days carried over

A policy version that counts from an allowance says how many unused days carry into the next leave year (`carry_over_max_days`: 0 none, empty no limit) and, optionally, the day and month they must be used by (`carry_over_expiry_month`, `carry_over_expiry_day`).

- The first run after a leave year ends fixes the days once: what was left, never below 0, up to the limit of the policy that applied on the year's last day. They become one `carried_over` line on the new year's first day, and `allowances.carry_over_expires_on` keeps their last day. Later changes to the old year or the policy do not work them out again; an end date change that recalculates the old year does, so nothing carries into a year the person never worked in.
- Leave up to that last day uses carried days first. The day after, the unused ones leave as a `carry_over_expired` line. Leave booked or cancelled later for a date up to the last day corrects that line. Public holidays never use carried days.
- Carried days whose last day is the leave year's last do not carry on again.
- Days an admin set (see Starting balance) win over the policy.

With 5.5 days left from 2026, use by 31 March, and two days' leave in February, 2027 starts at 33.5 on 28 days plus bank holidays, and is 31.5 after the leave and 28 from 1 April:

```json
[
  {
    "kind": "carried_over",
    "amount": "5.5",
    "effective_date": "2027-01-01",
    "cause_kind": "days_carried_over"
  },
  {
    "kind": "time_off_booked",
    "amount": "-1",
    "effective_date": "2027-02-10",
    "cause_kind": "time_off_booked"
  },
  {
    "kind": "time_off_booked",
    "amount": "-1",
    "effective_date": "2027-02-11",
    "cause_kind": "time_off_booked"
  },
  {
    "kind": "carry_over_expired",
    "amount": "-3.5",
    "effective_date": "2027-04-01",
    "cause_kind": "carried_over_days_expired"
  }
]
```

### Causes and runs

Causes (`cause_kind`, with `cause_ref`): `time_off_turned_on` (no ref), `time_off_booked` and `time_off_cancelled` (time off id), `employee_added`, `start_date_changed` and `end_date_changed` (new date), `working_pattern_changed` (from date), `time_off_rules_changed` (`<policy id>:<from date>`; corrections start from the later of that date and the first contributing day), `leave_year_started` and `daily_check` (the run's date), `carried_over_days_set` and `opening_balance_set` (an admin's change). Carried days always have the cause `days_carried_over` and expired ones `carried_over_days_expired`, whatever made the engine run. Amounts carry six decimal places.

What runs the engine; none writes lines itself, and while no policy applies each run writes nothing:

- turning time off on, for the terms' people, in the same transaction;
- `employees.added` (one person, import approval or the demo), `employees.start_date_changed`, `employees.end_date_changed` and `employees.working_pattern_changed`: after commit, time off runs the engine for the event's people in its own transaction as the system. Handlers are awaited, but a failure does not undo the employee change. Events can be lost in a crash; the daily job repairs that for leave years that have not ended. A lost end date change in a leave year that has ended is only logged: clear the date and set it again.
- the daily job `timeOff.ensureAllowances`, at 00:10 London time, for every employee as the system, 100 per transaction: it starts the new leave year (cause `leave_year_started` on 1 January, else `daily_check`), repairs lost events in leave years that have not ended and picks up changed bank holidays. A failed batch is logged and left to the next run.
- The demo fill turns time off on after adding the demo people: the default terms on Monday to Friday, 7.5 hours, and `uk_statutory_minimum`, with the three record-only policies.

Full-timer in England and Wales employed all of 2026 on the statutory minimum: grant 28, bank holidays −8, remaining 20. On 25 days plus bank holidays: 25 + 8 − 8 = 25.

## Reading a person's time off

`TimeOffService.readTimeOffTypes` gives each person the time off types they have, with their figures, as `Employee.timeOffTypes` and the person's panel show them. It follows the `time_off` permission: the person, everyone above them in the reporting line and admins read it; anyone else gets nothing (`null` in GraphQL).

- The date read is today, or the day the type starts for the person when it is later (their start, or their first rules for it), so a balance can be set before it applies. `startsOn` is that day, null once the type has started; the app shows it next to the figures and prefers a type that has started.
- A type shows when a policy applies to the person on that date (see below), Annual leave first, then Sickness, Family leave, Other and the company's own types by name.
- `balance_from_allowance`: the allowance whose leave year holds the date, summed by line kind over the whole year. Entitlement is the grants, rounding and manual adjustments; bank holidays are those taken; used is the days booked; carried over is the days carried in minus those that expired; remaining is entitlement + carried over − bank holidays − used. Each is rounded to two decimals and remaining is worked out from the rounded figures, so a row adds up. It also says how many carried days are still unused and their last day, and what carries into the next leave year: the days an admin set for it, or else what the policy allows.
- `unlimited_balance`: only the days booked on its allowance.
- `no_balance`: no leave year exists, so the calendar year; the days of approved time off of that type, a half day 0.5; shown only when the person is employed on some day of that year.
- `readLeaveYears` (`EmployeeEmploymentTerms.leaveYears`) gives the balance of every leave year that has not ended, and of the later one `from` is in; in `termsChangePreview`, as the move would leave them.
- `previewOwnRules` (`ownRulesPreview`, admins) gives a type's balances before and after a change of someone's own rules, with the change's refusals. Both run the engine in a transaction that is rolled back, so nothing is saved.
- No allowance for the year (the person left before it) or no policy at all (time off is off) gives no row; while time off is off the list is empty for everyone.

## Balance history and adjustments

`AllowanceService` explains a balance and lets admins change it.

- `readAllowanceHistory` (the `time_off` read scope) gives each allowance's changes, newest first: its lines grouped by the transaction that wrote them (`created_at`), cause and ref; each adjustment is a change of its own. Each change carries the booked days it touched, the date its cause names, the panel's figures after it (entitlement, bank holidays, used and remaining, worked out as the panel works them out, so the newest equal the panel's) and its amount, the difference in remaining from the change before. A change that moves none of the rounded figures is left out; its lines still count in later ones.
- `adjustAllowance` (the `time_off` update scope, admins for now) appends one `manual_adjustment` line with the comment as its reason, cause `allowance_adjusted` and the signed-in user as author, dated today within the leave year. It takes a non-zero amount of at most two decimals and 366 days either way and a comment of 1 to 1,000 characters, refuses a leave year that has ended (CONFLICT) and any allowance other than the person's current `balance_from_allowance` one. The balance may go negative. A `requestId` the dialog makes once per adjustment becomes the line's idempotency key, so sending it again appends nothing. Reusing a `requestId` for other values is refused (`requestId` / `taken`). The check and the append run in one transaction that takes employee writes, policies and the person in the order bookings take them. The engine never reads or writes `manual_adjustment` lines, so an adjustment stays through every recalculation; a wrong one is undone by another.
- `reverseAdjustment` (the same scope) undoes one adjustment: it appends a `manual_adjustment` line of minus its amount, cause `allowance_adjustment_reversed` with the adjustment's line id as ref, an optional reason (up to 1,000 characters) and the signed-in user as author, under the same date, leave year, card and lock rules as `adjustAllowance`. The adjustment stays; the history marks it `reversed` and lists the reversal as a change of its own. An adjustment is reversed at most once (CONFLICT), and only an adjustment can be (NOT_FOUND otherwise, a reversal included).

```json
{
  "kind": "manual_adjustment",
  "amount": "2",
  "effective_date": "2026-11-26",
  "cause_kind": "allowance_adjusted",
  "cause_ref": null,
  "reason": "Carried over from 2025",
  "author_kind": "signed_in_user",
  "author_id": "usr_hannah"
}
```

## Starting balance

`CarryOverService` (the same scope as `adjustAllowance`) enters what a person starts a leave year with, such as when a company moves to Broccoli mid-year. Each change needs a comment, and a repeated `requestId` changes nothing.

- `setCarriedOverDays` sets the total carried into the current or the next leave year and its last day, or none. It replaces what the policy carried or would carry, may exceed the policy's limit, and gives back days that had expired if the new last day is later. 0 stops the policy from carrying any.
- `setOpeningBalance` sets all the days a person has left on a date: in the current leave year up to today, or the first day of the next. The number is what is left after the whole leave year's public holidays. An `opening_balance` line makes up the difference and may be negative: 5.5 days left on 1 January with 28 granted is −22.5. It replaces any carried days. Leave from that date on lowers the balance; leave before it is already in the number.
- `previewCarriedOverDays` and `previewOpeningBalance` make the change in a transaction they roll back, and return the leave year's figures before and after.

## Terms changes and booked time off

A terms change, to other terms or to none, commits only when nobody's approved or pending time off from its date is left without rules: the module's before-commit handler reads `employees.terms_changed` inside the change's transaction and refuses with CONFLICT, naming each person, type and dates, so the whole change rolls back. Own rules that still cover a day keep it.

## Booking time off

`BookTimeOffService` books time off, approved straight away, for whoever the caller may book for directly (write mode `direct`: admins, through `time_off.manage.all`), and cancels it (see Cancelling). Anyone with the `time_off` create scope previews it, so employees preview their own (`time_off.create.self`), whose write mode is `request`: they book their own time off only of a type nobody approves (see Who approves); for any other type booking refuses them with "Your time off needs to be requested."

- A day costs 1, a morning or afternoon 0.5, and 0 on a weekday the person's working week has no minutes for or on a bank holiday of that week's calendar (`domain/bookedDay.ts`). Only days that cost something are stored as `time_off_days`.
- `bookTimeOff` refuses, as invalid input on `dates`: a clash with approved or requested time off of any type (a morning and an afternoon can share a day), no working days, a type with no policy for the person on some date, a date outside employment, a date before the start of the leave year holding today or after the end of the next one, and more than 366 days. Over the balance is never refused.
- `previewBooking` books and runs the engine in a transaction it rolls back, so what it shows is what booking writes: each date's cost and reason, and each touched leave year's remaining before and after.
- Booking and cancelling approved time off run the engine for the person in the same transaction, causes `time_off_booked` and `time_off_cancelled` (ref: the time off id).
- `WhosOutService.readWhosOut` gives everyone signed in each readable person's dates (working, not a working day, bank holiday, not employed) and approved bookings over at most 62 days, with each booked day's cost and its reason under the week of that day, so a day the person no longer works costs 0. A private type's id, and every booking's and day's cost, note and booked time, are left out for anyone outside the person's `time_off` read scope.

## Who approves

Each type says who approves a person's own time off of it (`time_off_types.approval_process_key`): `manager_approval` (their manager, else the owner), `owner_approval`, or null, when they book it straight away. Sickness is seeded null; the other seeded types and new ones start on `manager_approval`. Only one's own time off asks it: a caller whose write mode is `request` gets a request for a type with a process, and a booking (`bookTimeOff`) for one without. Direct callers always book. The choice is read in the transaction that saves the time off; a waiting request's run keeps the process and approver it started with, so changing the choice reaches new time off only.

```json
// time_off_types
{ "name": "Annual leave", "approval_process_key": "manager_approval" }
{ "name": "Sickness", "approval_process_key": null }
```

## Saving one's own time off

`TimeOffRequestService.saveOwnTimeOff` saves the caller's own time off the way `ownTimeOffModes` says for its type: `booked_straight_away` (a direct caller, or a type nobody approves) through `bookTimeOff`, `requested_with_approval` through `requestTimeOff`, `refused` otherwise. It takes the total cost the person was shown (`expectedDays`), and saving refuses another one (`CONFLICT`) inside the transaction, after the days are costed again; the preview ignores it. A connected agent's call without write scope is refused, and its history line names the person through their agent. A person's own agent uses it to ask for leave.

## Requesting time off

`TimeOffRequestService.requestTimeOff` saves the caller's own time off as `pending_approval` when their write mode for it is `request` (employees, for themselves; whoever books it straight away is refused, as is anyone else). Its type must name an approval process (`approval_process_key`), and the booking rules apply as for `bookTimeOff`. It writes no ledger lines: its days are held, so they clash with any other time off, the preview's "remaining before" takes them off, and `Employee.timeOffTypes` shows them as `waiting`. In the same transaction it asks the type's approval process (approvals) for the record type `time_off`; the approver's task reads the type, the dates and part days, the cost, the balance free now and after, and the note.

`finishApprovals` handles `approvals.approval_finished` for `time_off` before the commit, in the decision's transaction: approved re-checks the window, employment and the type's offer for every day (refusing the decision, so the task stays to do, when one no longer fits), sets `approved` and the decision, and runs the engine (cause `time_off_approved`); rejected stores the comment; an approval that ended without a decision cancels it. Time off no longer `pending_approval` is left alone. Each change appends a `time_off` history line, the decision's caused by its process run; the outcome is logged after commit from `timeOff.request_decided`.

Who's out shows requested time off only to who may read the person's time off. To who may not see an end date (`employees.withReadableEndDate`), Who's out shows the days after it as usual until it has passed, and the balance history shows its corrections as `daily_check` without a date. Resetting time off purges its history. `Employee.timeOffRequests` lists a person's requests from their current leave year on. Days recorded and Settings' days taken count approved time off only.

## Cancelling

`cancelTimeOff` cancels a whole time off, requested or approved; its days stay, marked by the time off's status. Its rule is `cancelRefusal` (domain), for the caller's `time_off` delete scope:

- On someone else's time off, or one's own with a delete grant reaching everyone (admins): requested, or approved outside a closed leave year.
- On one's own otherwise (employees, `time_off.delete.self`): only what their own user requested or booked, and approved time off only before its first day. Time off someone else booked for them is refused.
- Rejected and cancelled time off is refused for everyone.

A requested one is withdrawn from its approval first (`approvals.cancelApproval`, after the employees' write guard, which deleting the person takes before their tasks, and taking the approver's task and the run before the person, as approving does; the canceller's employee row is locked with the person's, in id order): the run is cancelled and the approver's task reads "Amira withdrew this request." or "Hannah Weber cancelled this request."; `finishApprovals` then finds it no longer `pending_approval`. It writes no ledger lines. An approved one runs the engine, cause `time_off_cancelled`. Time off decided or cancelled between the read and the locks is refused ("This request was decided meanwhile. Look again."). `TimeOff.canCancel` answers the same rule, for time off the caller may also read; `TimeOff.cancellation` says who and when.

```json
// Amira withdraws her waiting request
{
  "time_off": {
    "status": "cancelled",
    "cancelled_by_employee_id": "emp_amira",
    "decided_at": null
  },
  "process_runs": [
    { "status": "cancelled", "cancel_cause": "cancelled_because_record_was_withdrawn" }
  ],
  "tasks": [{ "status": "cancelled", "cancel_reason": "Amira withdrew this request." }]
}
```

The engine treats each booked day as a line identity, `time_off_booked` per `time_off_day_id`, on the allowance whose leave year holds the day: minus the day's cost under the working week of that day while the time off is approved, 0 once cancelled. Every run re-costs booked days in open leave years, so a later terms move, own week or bank holiday change gives days back or takes them. A booked day in a later leave year creates that year's allowance.

## Listing time off types for Settings

`TimeOffService.listTimeOffTypes`, for admins (`MANAGE_WORKSPACE`), answers `Query.timeOffSettings`: every time off type in the order above, with or without a policy, and how many people have time off.

- Each type's balance kind is the one most of its policies share, each by its version in force today or else its latest version, the oldest policy's on a tie; none when the type has no policy.
- Days taken are everyone's approved days of that type in the calendar year of today, a half day 0.5.
- People are those with an allowance whose leave year has not ended, counted in one query; someone with only types that have no balance is not counted.

## Changing a policy from a date

`TimeOffPolicyService`, for admins, changes terms' rules after time off is on, as the working week changes (see [working patterns](../../api/src/modules/employees/module.md#rules)): from no earlier than the start of the current leave year, a later planned version stays, and only a version that has not started can be cancelled.

- `createPolicy` offers a type the terms don't have; `changePolicy` adds new rules from a date; `cancelPolicyChange` removes a planned version, and the policy too when it was a planned offer.
- A stop is a draft, like an edit: `saveTimeOffStop` saves the terms' draft for a type with `stops: true`, a copy of their rules today. Publishing it ends each ticked owner's rows of that policy the day before the date and deletes later ones, adds none, and deletes the draft, so past rules and history stay. Publish is refused while someone's approved or pending time off of the type from that date would be left without rules. Before a published stop takes effect, `cancelPolicyStop` with the ended assignment's id makes it open-ended again. A stopped type is offered again by publishing a rules draft from the stop date or later. Its history value is `{"stopDate": …}`.
- How a type counts (`balance`) changes only from the start of a leave year; an offer may count any way.
- The new version keeps what Settings does not show from the one it replaces: leave year, days per week, service steps, and `max_days` while the new days stay at or under it.
- Each runs the engine for the people it reaches in the same transaction (cause `time_off_rules_changed`) and adds one `terms` history line, field `timeOff.<type id>`, with the rules before and after as JSON and the type's name as the label.
- `readPolicyReach` and `readOfferReach` list who a change reaches: everyone the policy applies to, or would apply to, on some employed day from the date on, through the shared resolver.

## Which policy applies

For one employee, type and date:

1. none, when the person has a stop on that date;
2. otherwise the person's assignment on that date, if any;
3. otherwise their terms' own policy for that type;
4. otherwise none, and the person cannot book that type.

That policy's version on that date gives the rules; with no version, none applies. The rule is the one that picks a working pattern, shared through the employees module's resolver.

An assignment or membership counts only on days the person has an employment.

## Example: joining in October

Sam joins on Monday 12 October 2026 and works Monday to Friday. "England and Wales" has the UK statutory minimum: 28 days for 5, bank holidays included, leave year from 1 January.

Sam is employed for 81 days of the leave year, from 12 October to 31 December:

- grant: 28 × 81 ÷ 365 = 6.213699, rounded up to the half day, 6.5;
- bank holidays: 25 and 28 December fall on Sam's working days, so each takes off one day.

```json
{
  "allowance": {
    "id": "al_01",
    "employee_id": "emp_sam",
    "time_off_type_id": "type_annual_leave",
    "leave_year_start": "2026-01-01",
    "leave_year_end": "2026-12-31"
  },
  "allowance_ledger_lines": [
    {
      "id": "ln_01",
      "allowance_id": "al_01",
      "effective_date": "2026-10-12",
      "unit": "days",
      "amount": "6.213699",
      "kind": "entitlement_grant",
      "cause_kind": "time_off_turned_on",
      "cause_ref": null,
      "allowance_rule_id": "rule_england_and_wales_yearly_28_for_5",
      "time_off_day_id": null,
      "reason": null,
      "author_kind": "broccoli_itself",
      "author_id": null,
      "idempotency_key": "al_01:entitlement_grant:rule_england_and_wales_yearly_28_for_5:0",
      "created_at": "2026-10-12T00:00:05Z"
    },
    {
      "id": "ln_02",
      "allowance_id": "al_01",
      "effective_date": "2026-10-12",
      "unit": "days",
      "amount": "0.286301",
      "kind": "rounding_up_to_half_day",
      "cause_kind": "time_off_turned_on",
      "cause_ref": null,
      "allowance_rule_id": null,
      "time_off_day_id": null,
      "reason": null,
      "author_kind": "broccoli_itself",
      "author_id": null,
      "idempotency_key": "al_01:rounding_up_to_half_day:0",
      "created_at": "2026-10-12T00:00:05Z"
    },
    {
      "id": "ln_03",
      "allowance_id": "al_01",
      "effective_date": "2026-12-25",
      "unit": "days",
      "amount": "-1",
      "kind": "bank_holiday_taken",
      "cause_kind": "time_off_turned_on",
      "cause_ref": null,
      "allowance_rule_id": null,
      "time_off_day_id": null,
      "reason": null,
      "author_kind": "broccoli_itself",
      "author_id": null,
      "idempotency_key": "al_01:bank_holiday_taken:2026-12-25:0",
      "created_at": "2026-10-12T00:00:05Z"
    },
    {
      "id": "ln_04",
      "allowance_id": "al_01",
      "effective_date": "2026-12-28",
      "unit": "days",
      "amount": "-1",
      "kind": "bank_holiday_taken",
      "cause_kind": "time_off_turned_on",
      "cause_ref": null,
      "allowance_rule_id": null,
      "time_off_day_id": null,
      "reason": null,
      "author_kind": "broccoli_itself",
      "author_id": null,
      "idempotency_key": "al_01:bank_holiday_taken:2026-12-28:0",
      "created_at": "2026-10-12T00:00:05Z"
    }
  ]
}
```

That gives Sam 6.213699 + 0.286301 − 1 − 1 = 4.5 days to book in 2026.

- **The allowance covers the whole leave year,** even though Sam joined in October. The start date only shortens the stretch the grant is pro-rated over.
- **Only bank holidays from the start date are charged.** The earlier 2026 bank holidays fall before Sam was employed.
- **On 1 January 2027** Sam gets a new allowance with the full 28 days, less that year's bank holidays.
