# Holidays

The public holidays of every country and region, and whose apply to whom. Always on: the page **Public holidays** shows them to everyone, and time off and business days read them.

A calendar and one of its days, as `publicHolidays(calendar: "DE-BY", year: 2027)` answers:

```json
{ "date": "2027-05-27", "name": "Corpus Christi" }
```

- A **calendar** is a country, such as `FR`, or one of its regions, such as `DE-BY`. The UK has one for each nation: `GB-ENG` (with Wales), `GB-SCT` and `GB-NIR`. A working week names whose apply (see the [employees module](../employees/module.md#bank-holidays)).
- The dates and names come from [`@getbroccoli/holidays`](../../../../holidays/README.md), files inside the build, so every workspace has them without asking another service. The module stores nothing.
- `parseHolidayCalendar` refuses a calendar without dates; the database checks only the code's shape, since the list of calendars grows with the data.
- Other modules read the dates through `BankHolidays.read` (`@getbroccoli/sdk/bankHolidays`): each calendar's days over a period.
