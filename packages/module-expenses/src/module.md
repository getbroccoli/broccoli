# Expenses

Expenses lets a person record what they spent as they go, split each receipt into lines with UK VAT, then claim some or all of them back together. Their manager approves the claim, or approves and rejects each expense with a reason. A claim shows where it stands under **My claims** and can be withdrawn while it waits. Admins keep the categories people pick for each line. Every amount is in the company currency.

Payment, mileage, limits, receipt reading, export and agent tools arrive later on these tables.

## Main flow

An employee records a receipt with two lines (mutation `expenses.create`, amounts gross as typed):

```json
{
  "spendDate": "2026-12-08",
  "merchant": "Premier Inn",
  "description": "Client visit, Leeds",
  "lines": [
    { "categoryId": "0193…a1", "amount": "89.00", "vatRate": "STANDARD_20" },
    {
      "categoryId": "0193…a3",
      "description": "Breakfast",
      "amount": "12.50",
      "vatRate": "STANDARD_20"
    }
  ]
}
```

Rows it writes:

```json
{
  "expenses": {
    "id": "0193…e1",
    "employee_id": "0193…p1",
    "status": "not_claimed",
    "claim_id": null,
    "spend_date": "2026-12-08",
    "merchant": "Premier Inn",
    "total_minor": 10150,
    "total_currency": "GBP",
    "shared": "false"
  },
  "expense_lines": [
    {
      "expense_id": "0193…e1",
      "position": 0,
      "category_id": "0193…a1",
      "amount_minor": 8900,
      "vat_rate": "standard_20",
      "vat_minor": 1483
    },
    {
      "expense_id": "0193…e1",
      "position": 1,
      "category_id": "0193…a3",
      "description": "Breakfast",
      "amount_minor": 1250,
      "vat_rate": "standard_20",
      "vat_minor": 208
    }
  ]
}
```

They claim two expenses with a title (`expenses.claim`), which writes the claim and moves both expenses into it:

```json
{
  "input": { "expenseIds": ["0193…e1", "0193…e2"], "title": "Leeds trip" },
  "expense_claims": {
    "id": "0193…c1",
    "employee_id": "0193…p1",
    "title": "Leeds trip",
    "status": "submitted",
    "submitted_total_minor": 13570,
    "total_minor": 13570,
    "total_currency": "GBP",
    "submitted_at": "2026-12-09T10:12:00Z"
  },
  "expenses": [
    { "id": "0193…e1", "status": "submitted", "claim_id": "0193…c1", "shared": "true" },
    { "id": "0193…e2", "status": "submitted", "claim_id": "0193…c1", "shared": "true" }
  ]
}
```

What goes out under **My claims** (`myExpenseClaims`):

```json
{
  "id": "0193…c1",
  "title": "Leeds trip",
  "status": "SUBMITTED",
  "submittedAt": "2026-12-09T10:12:00Z",
  "submittedTotal": { "minor": "13570", "currency": "GBP" },
  "total": { "minor": "13570", "currency": "GBP" },
  "expenses": [{ "id": "0193…e1" }, { "id": "0193…e2" }]
}
```

Withdrawing (`expenses.withdrawClaim`) sets the claim to `withdrawn`, keeping its total, cancels its approval and puts its expenses back to `not_claimed` with no claim, so they can change and be claimed again.

Claiming starts the core `manager_approval` process on the claim: one task, with each expense as an item to decide, and a reason required to reject. When the approver approves three expenses and rejects the taxi with "No receipt", the rows become:

```json
{
  "expense_claims": { "status": "to_pay", "submitted_total_minor": 21460, "total_minor": 18640 },
  "expenses": [
    { "merchant": "Premier Inn", "status": "approved", "claim_id": "0193…c1" },
    {
      "merchant": "Addison Lee",
      "status": "rejected",
      "claim_id": null,
      "rejected_from_claim_id": "0193…c1",
      "decision_comment": "No receipt"
    }
  ]
}
```

A claim with every expense rejected becomes `closed` with nothing to pay. An approval that ends with nobody deciding (cancelled, or no approver at all) withdraws the claim.

## Rules

- A line's VAT is never typed: it is the VAT inside the line's amount at its UK rate (`standard_20`, `reduced_5`, `zero_rated`, `no_vat`), rounded half up to the penny. An expense's total is the sum of its lines; both are stored so lists read no lines.
- An expense has 1 to 50 lines, each with a positive amount and an active category: a saved line keeps a category turned off later, but the next save of its expense needs an active one.
- Only the person changes, deletes or claims their own expenses, and only while `not_claimed` or `rejected`; a claimed expense is locked until its claim is withdrawn, and stays locked once approved.
- A claim takes one or more of the person's `not_claimed` or `rejected` expenses; its title is optional, and a screen shows an untitled claim as "Claim of" its submitted day.
- Only the person withdraws their own claim, and only while `submitted`.
- An expense is a record type (`expenses.Expense`) and private until claimed: claiming shares it, so whoever may read shared expenses (approvers, later) can; withdrawing keeps it shared. A claim is a record type too (`expenses.Claim`): the person reads their own, their manager reads their reports' claims and shared expenses.
- History: creating and changing an expense are the record's own changes; claiming and withdrawing add a change with cause `expenses.claimed` or `expenses.withdrawn`; a decision adds the status, approver and reason to each expense and the status and total to the claim, caused by the approval run.
- The approver is the person's manager, then the owner, another admin, and last the person themself if they can sign in (the core fallback).
- Logs carry ids, statuses and counts, never merchants, descriptions or amounts.

## Categories

Seeded on install: Travel, Accommodation, Meals, Subsistence, Client entertainment, Equipment, Training, Phone and internet, Office supplies, Other. Whoever holds `expenses.MANAGE_SETTINGS` adds categories, renames them, sets their ledger code and turns them off; a category is never deleted, since lines keep pointing at it. Names are unique ignoring case and outer spaces.

## Data model

- **`expense_categories`:** a category people pick for a line: `name`, optional `ledger_code` for the accounts, `active`.
- **`expenses`:** one receipt or spend: `spend_date`, `merchant`, optional `description`, `total_minor` with `total_currency`, `status` (`not_claimed`, `submitted`, `approved`, `rejected`), the `claim_id` it is in (set while `submitted` or `approved`), `shared`, and once decided `decided_at`, `decided_by_employee_id` and `decision_comment`; a rejected expense keeps `rejected_from_claim_id` until it is claimed again.
- **`expense_lines`:** the parts of an expense in `position` order: category, optional description, `amount_minor`, `vat_rate` and the `vat_minor` worked out from it.
- **`expense_claims`:** what a person claimed together: optional `title`, `status` (`submitted`, `withdrawn`, `to_pay`, `closed`), `submitted_total_minor` (at submission, never changes), `total_minor` (at submission, then the approved sum to pay) with `total_currency`, and `submitted_at`.

Deleting an employee deletes their expenses, lines and claims.
