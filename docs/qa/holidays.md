# QA: Public holidays

A manual check of the Public holidays page, on a desktop width and at 390px, against a development stack with the demo company from [QA setup](setup.md).

- [ ] The main menu has no "Public holidays". "See the whole year" on the Time off page opens the page, for the owner and for an employee; "Back" returns to the same month. Opened by its address in a new tab, the page has no "Back".
- [ ] It opens on the viewer's own calendar and this year: United Kingdom, England and Wales. 2027 has 8 rows, each with the weekday, the date and the name; Christmas and Boxing Day are on Monday 27 and Tuesday 28 December, the days off for them. In Germany, Saturday 25 December 2027 is marked "Weekend".
- [ ] Someone whose own working week follows Scotland opens on Scotland.
- [ ] Searching "ger" in the country list lists Germany first, then the countries that contain it, such as Algeria; picking it opens its regions, starting on "National holidays only". Bavaria in 2027 lists Corpus Christi on 27 May and Berlin doesn't. Opened again, each list starts at the choice and ticks it.
- [ ] The arrows change the year; 2018 says "Dates for 2018 are not available." and its arrow back is disabled.
- [ ] A country without dates, such as Ukraine, reads "No data yet" and can't be picked.
- [ ] The keyboard alone can open, search and pick; Escape closes the list and focus returns to its button.
- [ ] Nothing here changes a setting: reloading opens the viewer's own calendar again.
