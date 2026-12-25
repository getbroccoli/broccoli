# @getbroccoli/holidays

The public holidays of every country and region, as files inside the build. No request leaves the server to read them, so a self-hosted Broccoli has them offline.

```ts
readHolidays("DE-BY", "2027-05-01", "2027-05-31");
// [
//   { date: "2027-05-01", name: "Labour Day" },
//   { date: "2027-05-06", name: "Ascension Day" },
//   { date: "2027-05-17", name: "Pentecost Monday" },
//   { date: "2027-05-27", name: "Corpus Christi" },
// ]
```

- `listHolidayCountries()` gives each country with its calendars: the whole country first, then its regions. The UK has only its nations, since no day is shared by all without one.
- `findHolidayCalendar(code)` gives a calendar's country and name, or null for an unknown code.
- `readHolidays(calendar, from, until)` gives its days in that period, oldest first.

A calendar's code is stored on people's working weeks, so a code once shipped is never renamed or removed. A country the source has no dates for has no calendars.

## Where the dates come from

`generate/generate.py` writes `data/` with the open-source Python library [holidays](https://github.com/vacanza/holidays); its licence is in [data/NOTICE](data/NOTICE). UK dates are checked against [GOV.UK](https://www.gov.uk/bank-holidays.json). A weekly GitHub workflow regenerates the data and opens a pull request when dates changed.

A country covers up to 2019 to five years ahead; a year its source has no dates for, such as Sri Lanka from 2028, stays empty. Later years are worked out from today's rules, so a one-off holiday appears once its country announces it and the source publishes it.

## Fixing a date

Add the day to `addedDays` or `removedDays` in `generate/corrections.json`, then run:

```sh
pnpm --filter @getbroccoli/holidays generate
```

It needs [uv](https://docs.astral.sh/uv/). It writes nothing when a code or a country's dates would be lost, or when a UK date differs from GOV.UK's. Report the mistake to the library too, and remove the correction once it is fixed there.
