# /// script
# requires-python = ">=3.11"
# dependencies = ["holidays==0.111"]
# ///
"""Writes every country's public holidays to ../data. See ../README.md."""

import argparse
import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

import holidays

HERE = Path(__file__).parent
DATA = HERE.parent / "data"
GOV_UK_DATES = HERE / "gov-uk-dates.json"
FIRST_YEAR = 2019
YEARS_AHEAD = 5
UK_FEED_DIVISIONS = {
    "GB-ENG": "england-and-wales",
    "GB-SCT": "scotland",
    "GB-NIR": "northern-ireland",
}


# Countries that call it Labor Day; everywhere else gets the British spelling.
AMERICAN_SPELLING = {"AS", "GU", "MP", "PR", "UM", "US", "VI"}


def main():
    options = parse_options()
    years = range(FIRST_YEAR, options.until + 1)
    corrections = read_json(HERE / "corrections.json")
    gov_uk = read_json(GOV_UK_DATES)
    if options.gov_uk_feed:
        gov_uk = add_feed(gov_uk, read_json(options.gov_uk_feed))
    countries = [
        build_country(country, subdivisions, years, corrections, gov_uk)
        for country, subdivisions in sorted(
            holidays.list_supported_countries(include_aliases=False).items()
        )
    ]
    problems = [
        *lost_data(countries),
        *calendars_without_days(countries, str(options.until - YEARS_AHEAD)),
        *uk_differences(countries, gov_uk),
    ]
    if problems:
        sys.exit("Nothing was written:\n" + "\n".join(problems))
    for country in countries:
        file = DATA / f"{country['code']}.holidays.json"
        file.write_text(to_json(country), encoding="utf-8")
    GOV_UK_DATES.write_text(
        json.dumps(gov_uk, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def parse_options():
    parser = argparse.ArgumentParser()
    parser.add_argument("--until", type=int, default=date.today().year + YEARS_AHEAD)
    parser.add_argument("--gov-uk-feed", type=Path, help="a copy of gov.uk/bank-holidays.json")
    return parser.parse_args()


def add_feed(gov_uk, feed):
    """GOV.UK drops old years from its feed, so dates before the feed's first one stay."""
    added = {}
    for code, division in UK_FEED_DIVISIONS.items():
        newest = {event["date"]: event["title"] for event in feed[division]["events"]}
        older = {day: name for day, name in gov_uk[code].items() if day < min(newest)}
        added[code] = older | newest
    return added


def build_country(country, subdivisions, years, corrections, gov_uk):
    calendars = list_calendars(country, subdivisions, corrections)
    days = {
        calendar["code"]: read_days(country, calendar, years, corrections, gov_uk)
        for calendar in calendars
    }
    this_year = str(years[-1] - YEARS_AHEAD)
    if not any(day.startswith(this_year) for listed in days.values() for day in listed):
        return {"code": country, "calendars": [], "days": []}
    return {
        "code": country,
        "calendars": [{"code": c["code"], "name": c["name"]} for c in calendars],
        "days": merge_days(days),
    }


def list_calendars(country, subdivisions, corrections):
    """The whole country first (its name is null), then its regions by name."""
    aliases = getattr(holidays, country).get_subdivision_aliases()
    skipped = corrections["skippedSubdivisions"].get(country, [])
    regions = [
        {
            "code": region_code(country, subdivision, corrections),
            "name": region_name(country, subdivision, aliases, corrections),
            "subdivision": subdivision,
            "categories": ("public",),
        }
        for subdivision in subdivisions
        if subdivision not in skipped
    ]
    regions += [
        {**extra, "categories": tuple(extra["categories"])}
        for extra in corrections["extraCalendars"].get(country, [])
    ]
    regions.sort(key=lambda region: plain(region["name"]).lower())
    if country in corrections["regionRequired"]:
        return regions
    whole = {"code": country, "name": None, "subdivision": None, "categories": ("public",)}
    return [whole, *regions]


def region_code(country, subdivision, corrections):
    code = f"{country}-" + re.sub(r"[^A-Z0-9]+", "-", plain(subdivision).upper())
    return corrections["regionCodes"].get(code, code)


def region_name(country, subdivision, aliases, corrections):
    names = [name for name in aliases.get(subdivision, []) if not name.isupper() and len(name) > 2]
    name = names[0] if names else subdivision
    return corrections["regionNames"].get(f"{country}-{subdivision}", name)


def read_days(country, calendar, years, corrections, gov_uk):
    code = calendar["code"]
    source = holidays.country_holidays(
        country,
        subdiv=calendar["subdivision"],
        years=years,
        language=english(country),
        categories=calendar["categories"],
    )
    days = {day.isoformat(): spell(country, name) for day, name in source.items()}
    if country == "GB":
        # The UK replaces a bank holiday at a weekend with a weekday, so only weekdays count.
        days = {day: name for day, name in days.items() if date.fromisoformat(day).weekday() < 5}
        days = use_gov_uk_names(days, gov_uk[code])
    for removed in corrections["removedDays"]:
        if removed["calendar"] == code:
            del days[removed["date"]]
    for added in corrections["addedDays"]:
        if added["calendar"] == code:
            days[added["date"]] = added["name"]
    return days


def spell(country, name):
    name = name.replace("'", "’")
    if country in AMERICAN_SPELLING:
        return name
    return name.replace("Labor", "Labour").replace("Defense", "Defence")


def use_gov_uk_names(days, listed):
    """GOV.UK's name for each date it lists, and for later years its latest name of that holiday."""
    latest = {name_of(days[day]): title for day, title in listed.items() if day in days}
    return {day: listed.get(day) or latest.get(name_of(name), name) for day, name in days.items()}


def name_of(name):
    return name.removesuffix(" (observed)")


def english(country):
    languages = getattr(holidays, country).supported_languages
    return next((code for code in ("en_GB", "en_US") if code in languages), None)


def merge_days(days_by_calendar):
    """One entry per date and name, listing its calendars unless every calendar has it."""
    merged = {}
    for calendar, days in days_by_calendar.items():
        for day, name in days.items():
            merged.setdefault((day, name), []).append(calendar)
    return [
        [day, name] if len(calendars) == len(days_by_calendar) else [day, name, calendars]
        for (day, name), calendars in sorted(merged.items())
    ]


def lost_data(countries):
    """A calendar people may already use never disappears."""
    built = {country["code"]: country for country in countries}
    for file in sorted(DATA.glob("*.holidays.json")):
        shipped = read_json(file)
        kept = built.get(shipped["code"], {"calendars": []})
        codes = {calendar["code"] for calendar in kept["calendars"]}
        for calendar in shipped["calendars"]:
            if calendar["code"] not in codes:
                yield f"{calendar['code']} was published before and is gone now."


def calendars_without_days(countries, year):
    """Every calendar offered has days in the year people pick it in."""
    for country in countries:
        for code in (calendar["code"] for calendar in country["calendars"]):
            if not any(
                day.startswith(year) and (not calendars or code in calendars[0])
                for day, _, *calendars in country["days"]
            ):
                yield f"{code} has no days in {year}."


def uk_differences(countries, gov_uk):
    uk = next(country for country in countries if country["code"] == "GB")
    for code, listed in gov_uk.items():
        first, last = min(listed), max(listed)
        ours = {
            day
            for day, _, *calendars in uk["days"]
            if first <= day <= last and (not calendars or code in calendars[0])
        }
        for day in sorted(ours ^ listed.keys()):
            yield f"{code}: {day} is {'only here' if day in ours else 'only on GOV.UK'}."


def to_json(country):
    """One calendar and one day per line, so an update reads as a short diff."""
    calendars = lines(country["calendars"])
    days = lines(country["days"])
    return (
        f'{{\n  "code": "{country["code"]}",\n'
        f'  "calendars": [{calendars}],\n  "days": [{days}]\n}}\n'
    )


def lines(entries):
    if not entries:
        return ""
    return "\n    " + ",\n    ".join(json.dumps(e, ensure_ascii=False) for e in entries) + "\n  "


def plain(text):
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()


def read_json(file):
    return json.loads(file.read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
