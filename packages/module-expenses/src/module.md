# Expenses

Expenses lets a person record what they spent as they go, split each receipt into lines with UK VAT, record a mileage journey at the company's pence per mile, or claim a per diem for a work trip, then claim some or all of them back together. Their manager approves the claim, or approves and rejects each expense with a reason. A claim shows where it stands under **My claims** and can be withdrawn while it waits. Admins keep the categories people pick for each line, and the company mileage and per diem rates. Every amount is in the company currency.

Finance pays claims from the Everyone’s claims tab of Expenses and downloads the filtered claims, one row per claim or one row per line. A person's agent lists categories, expenses and claims, adds an expense or a journey, attaches a receipt and claims their own expenses under the same rules. The demo company includes a few not-claimed expenses for each person, one of them rejected, claims in every status with sample receipt images, one receipt that two people claimed, and one mileage expense past 10,000 miles.

An empty expense can be filled from its receipt. `prepareReceipt` stores the draft, `syncReceipt` queues a reading of one attachment, and `files.receipt_read` fills the empty fields. The marks in `filledFromReceipt` say which fields the reading wrote; they are not history. A reading that fails, or that core gives up on after its retries, ends as `failed`, so the expense can be claimed. `receiptReadFoundNothing` says that the last reading ended with an empty expense, and the web then offers to read again; where reading is off, it says so instead. A log line carries the expense id, the attachment id, the outcome and how many fields were written, never the values.

A confident receipt number fills an empty description. Two to fifty confident, named items with positive amounts become editable lines when they add up exactly to the printed total. Otherwise the draft uses one line for the total. The category for each item comes from an exact active name match, then the receipt category, then Other if active. Each line is converted separately. When a receipt in another currency has no exchange rate yet, its lines wait with their original amounts, as under Rules; one that was in a claim before gets the printed total and its other details, but no lines. A printed date after today is kept for the person to check; a day that doesn't exist or was read with little confidence leaves the date empty. A single supported VAT rate applies across the receipt when the printed VAT agrees, and is rounded once over all its lines. Editing a label or category preserves that rounding, and so does an ECB rate that comes after the scan. A changed amount or VAT rate, a typed exchange rate or a card charge rounds each line on its own. Removing the file clears untouched fields and keeps edited lines.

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
      "position": 1,
      "category_id": "0193…a1",
      "amount_minor": 8900,
      "vat_rate": "standard_20",
      "vat_minor": 1483
    },
    {
      "expense_id": "0193…e1",
      "position": 2,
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

Withdrawing (`expenses.withdrawClaim`) sets the claim to `withdrawn`, keeping its total, cancels its approval and puts its expenses back to `not_claimed` with no claim, so they can change and be claimed again. A withdrawn mileage journey no longer counts towards the 10,000 miles, and an open one is priced again.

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

With Meals set to pay up to £30.00 a day, a £48.00 lunch goes into its claim in full and pays £30.00:

```json
{
  "expense_lines": { "amount_minor": 4800, "pays_minor": 3000 },
  "expense_claims": { "submitted_total_minor": 3000, "total_minor": 3000 }
}
```

A claim with every expense rejected becomes `closed` with nothing to pay. An approval that ends with nobody deciding (cancelled, or no approver at all) withdraws the claim.

An employee records a car journey (`expenses.createMileage`). With 9,880 car miles already claimed in the tax year that starts on 6 April 2026, 151 miles on 5 December splits at the company rate:

```json
{
  "spendDate": "2026-12-05",
  "origin": "Acme Corp · Leeds LS1 4AP",
  "destination": "Client office · York YO1 7HH",
  "returnJourney": true,
  "miles": "151",
  "vehicle": "car_or_van",
  "passengers": 0,
  "purpose": "Client visit, York"
}
```

Rows it writes:

```json
{
  "expenses": {
    "kind": "mileage",
    "status": "not_claimed",
    "merchant": null,
    "spend_date": "2026-12-05",
    "total_minor": 7375,
    "total_currency": "GBP"
  },
  "expense_mileage": {
    "origin": "Acme Corp · Leeds LS1 4AP",
    "destination": "Client office · York YO1 7HH",
    "return_journey": true,
    "miles": "151.0",
    "vehicle": "car_or_van",
    "passengers": 0,
    "purpose": "Client visit, York"
  },
  "expense_lines": [
    { "miles": "120.0", "rate_pence": 55, "amount_minor": 6600, "taxable_minor": 0 },
    { "miles": "31.0", "rate_pence": 25, "amount_minor": 775, "taxable_minor": 0 }
  ]
}
```

What the journey's page reads (`expense`):

```json
{
  "kind": "MILEAGE",
  "total": { "minor": "7375", "currency": "GBP" },
  "mileage": { "miles": "151.0", "vehicle": "CAR_OR_VAN" },
  "lines": [
    { "miles": "120.0", "ratePence": 55, "amount": { "minor": "6600", "currency": "GBP" } },
    { "miles": "31.0", "ratePence": 25, "amount": { "minor": "775", "currency": "GBP" } }
  ]
}
```

## Rules

- A line's VAT is never typed: it is the VAT inside the line's amount at its UK rate (`standard_20`, `reduced_5`, `zero_rated`, `no_vat`), rounded half up to the penny. Lines filled from a receipt share that receipt's rounding until a price changes. A company that is not VAT registered is shown no VAT, so its new and edited lines store `no_vat`; lines saved before stay as they are. An expense's total is the sum of its lines; both are stored so lists read no lines.
- A saved expense has 1 to 50 lines, each with a positive amount and an active category: a saved line keeps a category turned off later, but the next save of its expense needs an active one.
- Only the person changes, deletes or claims their own expenses, and only while `not_claimed` or `rejected`; a claimed expense is locked until its claim is withdrawn, and stays locked once approved, unless Finance sends it back.
- Finance marks `to_pay` claims `paid` with the day, the method and an optional reference, undoes that, or sends an approved expense back, which rejects it. Nobody can mark a claim paid by bank transfer without the person's bank details. The person gets an email each time, unless they did it themselves.
- Nobody marks their own claim paid while another active person who can sign in may do it: the claim, or the whole batch that holds it, is refused with CONFLICT, naming the claim and who can pay it. With nobody else, they pay it themselves. Undoing one's own payment stays allowed, since it pays nobody and paying again needs a colleague; so does sending back one's own expense, which only lowers what they get.
- An expense is called by its merchant, by its journey ("Mileage · 38 miles to York") or by its trip ("Per diem · Client visit"), on screens and in tasks, emails and refusals alike.
- A claim takes one or more of the person's `not_claimed` or `rejected` expenses; its title is optional, and a screen shows an untitled claim as "Claim of" its submitted day. Its expenses share one currency: after the company currency changes, stored amounts keep theirs, so each currency is claimed on its own, and claims added up on a screen show one amount for each. A person's own totals count the company currency only.
- Only the person withdraws their own claim, and only while `submitted`.
- An expense is a record type (`expenses.Expense`) and private until claimed: claiming shares it, so the person's manager and Finance can read it; withdrawing keeps it shared. A claim is a record type too (`expenses.Claim`): the person reads their own, their manager reads their reports' claims and shared expenses, and Finance reads everyone's.
- History: creating and changing an expense are the record's own changes; claiming and withdrawing add a change with cause `expenses.claimed` or `expenses.withdrawn`; a decision adds the status, approver and reason to each expense and the status and total to the claim, caused by the approval run.
- A category may have a limit an expense, a person, a day or a month, with one action. A limit a person is multiplied by how many people the expense covers, and counts only that expense. Warn lets the claim in and tells the approver. Block refuses it. Pay up to limit pays no more than the limit: the earliest spend is paid first, each cut line keeps what it pays in `pays_minor`, and claim totals add up what is paid. Its limit counts what earlier claims pay, paid ones included; warn and block count the full amounts of claims not paid yet.
- The approver is the person's manager, then the owner, another admin, and last the person themself if they can sign in (the core fallback).
- When the person's manager changes, or leaves Broccoli, a claim still waiting on the old manager is asked for again in the same transaction, and the approver is chosen as for a new claim. A claim that waits on somebody else, or is decided, stays as it is.
- A file on two people's claimed expenses is the same receipt when its bytes are the same. Whoever may read both claims is warned on both, with a link to the other claim, and in the approval; nothing is blocked. Anyone else gets an empty `sameReceipts`, as if there were no match. Withdrawing or rejecting one side ends the warning.
- Logs carry ids, statuses and counts, never merchants, descriptions, amounts, places, purpose, miles or pence. A mileage log says `kind: "mileage"` and how many lines, or how many rates changed.
- A receipt can be paid in another currency. The amount paid back is still the company currency: each line is converted on its own and the expense total is their sum. What a card charged is shared over the lines instead, so they add up to exactly that; the largest line takes the pennies left over. The European Central Bank's daily rate is the default. A person can type a rate, or the total their card charged. A card total that differs from the ECB rate by more than the saved tolerance is flagged and still paid. Mileage stays in the company currency.
- A scanned receipt in another currency, for a day without an ECB rate, waits for a rate. Its lines keep their original amounts, it has no total, and it can't be claimed. The person can save it like that and change its lines. It never waits after it had a total or was claimed: a save without a rate is then refused, as it is for a new expense. Nothing converts it in the background. Once a rate is published, the form shows it and the person saves; or they type a rate, or what their card charged.
- A spend date can't be after today, except the one printed on a scanned receipt: it stays while nobody changes it, with a note to check it, and the expense can't be claimed with it.
- Mileage is priced from the company rate in force on the spend date. Cars and vans split at 10,000 miles in the UK tax year (6 April to 5 April), counting only that employee's submitted and approved car miles. A motorcycle, a bicycle and passenger miles are one rate and do not move that counter. The amount above the HMRC rate is the taxable excess. An open journey is priced again when it is read, changed, withdrawn or claimed, and the claim's preview prices its journeys together, as the claim will; a claimed one keeps its lines. A mileage line has miles and a rate instead of a category. A rate of 0p adds no line; a journey no rate pays for is refused, on saving and on claiming.
- A per diem pays by hours away in each 24-hour period, at the company's UK rate or the rate of a place abroad, converted at the ECB rate of the leave date; a UK period under 5 hours, or one abroad of 5 hours or less, pays nothing. A UK period with every meal provided pays nothing; abroad, each provided meal takes its share off. The amount above the HMRC rate is the taxable excess.

## Categories

Seeded on install: Travel, Accommodation, Meals, Subsistence, Client entertainment, Equipment, Training, Phone and internet, Office supplies, Other. Whoever holds `expenses.MANAGE_SETTINGS` adds categories, renames them, sets their ledger code, turns them off and sets the foreign rate tolerance; a category is never deleted, since lines keep pointing at it. Names are unique ignoring case and outer spaces.

## Data model

- **`expense_categories`:** a category people pick for a line: `name`, optional `ledger_code` for the accounts, `active`, and its optional limit: `limit_amount_minor`, `limit_basis` and `limit_action`.
- **`expenses`:** one receipt, mileage journey or per diem trip: `kind` (`receipt`, `mileage`, `per_diem`), `spend_date`, `merchant` (a receipt only), optional `description`, how many `people` it covers (1 for mileage and a per diem), `total_minor` with `total_currency`, `status` (`not_claimed`, `submitted`, `approved`, `rejected`), the `claim_id` it is in (set while `submitted` or `approved`), `shared`, and once decided `decided_at`, `decided_by_employee_id` and `decision_comment`; the `foreign_*` columns when it was paid in another currency; what the receipt reading filled and the total it read; a rejected expense keeps `rejected_from_claim_id` until it is claimed again.
- **`expense_lines`:** the parts of an expense in `position` order. A receipt line has a category, optional description, `amount_minor`, for a foreign receipt `original_minor` with `original_currency`, `vat_rate`, the `vat_minor` worked out from it, and `pays_minor` when a category limit cut it in its claim. A mileage line has `miles`, `rate_pence` and `taxable_minor` instead of a category, and no VAT. A per diem line has `meals`, `taxable_minor` and, abroad, the place it prices. A receipt line that waits for an exchange rate has no `amount_minor`, only its original amount above zero with its currency, and no VAT; `expense_lines_amount_or_original` refuses any other line without an amount.
- **`expense_mileage`:** the journey on a mileage expense: origin, destination, whether it is a return, `miles`, `vehicle` (`car_or_van`, `motorcycle`, `bicycle`), passengers (a car or van only, 0 to 8) and an optional purpose.
- **`expense_mileage_rates`:** HMRC and company pence for a vehicle (`car_or_van`, `motorcycle`, `bicycle`, `passenger`) from an `effective_from` date. The row in force is the latest one on or before the day. Settings change the company pence of the row in force today. HMRC pence stay as seeded.
- **`expense_per_diem`:** the trip on a per diem expense: when it left and returned, the place abroad (none for the UK) and the meals provided.
- **`expense_per_diem_rates`:** HMRC and company day rates for a place abroad, in its currency.
- **`expense_receipt_scans`:** the reading of an expense's receipt (`pending`, `read`, `failed`) and where it found each field.
- **`expense_settings`:** one row: VAT registration, the receipt and age limits, the foreign rate tolerance, and the UK per diem rates and the share a provided meal takes off abroad.
- **`expense_claims`:** what a person claimed together: optional `title`, `status` (`submitted`, `withdrawn`, `to_pay`, `closed`, `paid`), `submitted_total_minor` (at submission, never changes), `total_minor` (at submission, then the approved sum to pay) with `total_currency`, `submitted_at`, and while `paid` the day, method, reference, masked account and the batch it was paid in.

Deleting an employee deletes their expenses, lines and claims, paid ones included. The dialog that removes the person warns first, with how many claims are not paid yet.
