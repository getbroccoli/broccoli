# Expenses

Expenses lets a person record what they spent as they go, split each receipt into lines with UK VAT, then claim some or all of them back together. A claim shows where it stands under **My claims** and can be withdrawn while it waits. Admins keep the categories people pick for each line. Every amount is in the company currency.

Approvals, payment, mileage, limits, receipt reading, export and agent tools arrive later on these tables.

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
  "total": { "minor": "13570", "currency": "GBP" },
  "expenses": [{ "id": "0193…e1" }, { "id": "0193…e2" }]
}
```

Withdrawing (`expenses.withdrawClaim`) sets the claim to `withdrawn`, keeping its total, and puts its expenses back to `not_claimed` with no claim, so they can change and be claimed again.

## Rules

- A line's VAT is never typed: it is the VAT inside the line's amount at its UK rate (`standard_20`, `reduced_5`, `zero_rated`, `no_vat`), rounded half up to the penny. An expense's total is the sum of its lines; both are stored so lists read no lines.
- An expense has 1 to 50 lines, each with a positive amount and an active category: a saved line keeps a category turned off later, but the next save of its expense needs an active one.
- Only the person changes, deletes or claims their own expenses, and only while `not_claimed`; a claimed expense is locked until its claim is withdrawn.
- A claim takes one or more of the person's `not_claimed` expenses; its title is optional, and a screen shows an untitled claim as "Claim of" its submitted day.
- Only the person withdraws their own claim, and only while `submitted`.
- An expense is a record type (`expenses.Expense`) and private until claimed: claiming shares it, so whoever may read shared expenses (approvers, later) can; withdrawing keeps it shared. Claims are not records: the module checks in code that a claim is the reader's own.
- History: creating and changing an expense are the record's own changes; claiming and withdrawing add a change with cause `expenses.claimed` or `expenses.withdrawn`.
- Logs carry ids, statuses and counts, never merchants, descriptions or amounts.

## Categories

Seeded on install: Travel, Accommodation, Meals, Subsistence, Client entertainment, Equipment, Training, Phone and internet, Office supplies, Other. Whoever holds `expenses.MANAGE_SETTINGS` adds categories, renames them, sets their ledger code and turns them off; a category is never deleted, since lines keep pointing at it. Names are unique ignoring case and outer spaces.

## Data model

- **`expense_categories`:** a category people pick for a line: `name`, optional `ledger_code` for the accounts, `active`.
- **`expenses`:** one receipt or spend: `spend_date`, `merchant`, optional `description`, `total_minor` with `total_currency`, `status` (`not_claimed`, `submitted`), the `claim_id` it waits in (set exactly while `submitted`) and `shared`.
- **`expense_lines`:** the parts of an expense in `position` order: category, optional description, `amount_minor`, `vat_rate` and the `vat_minor` worked out from it.
- **`expense_claims`:** what a person claimed together: optional `title`, `status` (`submitted`, `withdrawn`), `total_minor` with `total_currency` at submission, and `submitted_at`.

Deleting an employee deletes their expenses, lines and claims.
