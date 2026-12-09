import { t } from "@/i18n";

/** The person's fields the card's sentence reads. */
type CardPerson = {
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  department: { name: string } | null;
  location: { name: string } | null;
};

/** The card read as one sentence: name, job title, department, location, manager and report count, with missing parts left out. */
export function cardSentence(
  person: CardPerson,
  managerName: string | null,
  reportCount: number,
): string {
  const parts = [
    `${person.firstName} ${person.lastName}`,
    person.jobTitle,
    person.department?.name,
    person.location?.name,
    managerName === null ? null : t("people.orgChart.card.reportsTo", { name: managerName }),
    reportCount > 0 ? reportLabel(reportCount) : null,
  ];
  return parts.filter((part): part is string => Boolean(part)).join(", ");
}

/** The count beside the chart's title, in the singular for one person. */
export function peopleCountLabel(count: number): string {
  return t(count === 1 ? "people.orgChart.people.one" : "people.orgChart.people", {
    count: String(count),
  });
}

/** The chip's and the sentence's report count, in the singular for one report. */
export function reportLabel(reportCount: number): string {
  return t(reportCount === 1 ? "people.orgChart.reports.one" : "people.orgChart.reports", {
    count: String(reportCount),
  });
}
