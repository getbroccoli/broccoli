# QA: Holidays

A manual check of the Holidays page, on a desktop width and at 390px, against a development stack with the demo company from [QA setup](setup.md).

- [ ] The main menu has "Holidays" for the owner and for an employee.
- [ ] It opens on the viewer's own calendar and this year: United Kingdom, England and Wales, with 8 rows in 2027. Each row has the weekday, the date and the name; Saturday 25 December 2027 is marked "Weekend".
- [ ] Someone whose own working week follows Scotland opens on Scotland.
- [ ] Searching "ger" in the country list leaves Germany (and any other match); picking it opens its regions, starting on "National holidays only". Bavaria in 2027 lists Corpus Christi on 27 May and Berlin doesn't.
- [ ] The arrows change the year; 2018 says "Dates for 2018 are not available."
- [ ] A country without dates, such as Ukraine, reads "No data yet" and can't be picked.
- [ ] The keyboard alone can open, search and pick; Escape closes the list and focus returns to its button.
- [ ] Nothing here changes a setting: reloading opens the viewer's own calendar again.
