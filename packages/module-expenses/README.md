# @getbroccoli/module-expenses

This optional module lets people record what they spent, split into lines with VAT, and claim it back. It includes the business rules, database migrations and screens for expenses.

## Export formats

People with everyone's claims export them for accounts, payroll and banks. Each format's layout comes from the provider's own published guide or template, and a test pins the whole file. None has been imported into the real product yet, so try a small file first:

- Accounting: Sage 50, Sage Accounting (its dates are written DD-MM-YYYY), QuickBooks Online.
- Payroll: BrightPay additions.
- Banks: NatWest or RBS, HSBC, Santander, Metro Bank, Bacs Standard 18.

Another module can add a format for claims: see the recipe `recordExport.md` in `@getbroccoli/sdk`.
