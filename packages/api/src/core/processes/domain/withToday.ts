import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { PageSpec, RecordListFilter } from "@getbroccoli/web-sdk/pages";

/** The page with every `$today` in its record lists' conditions replaced by `today`. */
export function withToday(spec: PageSpec, today: CalendarDate): PageSpec {
  const fill = (condition: RecordListFilter) => conditionWithToday(condition, today);
  const elements = Object.fromEntries(
    Object.entries(spec.elements).map(([key, element]) => [
      key,
      element.type === "RecordList"
        ? {
            ...element,
            props: {
              ...element.props,
              ...(element.props.filter && { filter: element.props.filter.map(fill) }),
              ...(element.props.views && {
                views: element.props.views.map((view) =>
                  view.filter ? { ...view, filter: view.filter.map(fill) } : view,
                ),
              }),
            },
          }
        : element,
    ]),
  );
  return { ...spec, elements };
}

/** The list condition with each `$today` among its values replaced by `today`. */
export function conditionWithToday(
  condition: RecordListFilter,
  today: CalendarDate,
): RecordListFilter {
  const fill = (value: unknown) => (value === TODAY ? today : value);
  return {
    ...condition,
    ...("equals" in condition && { equals: fill(condition.equals) }),
    ...("from" in condition && { from: fill(condition.from) }),
    ...("to" in condition && { to: fill(condition.to) }),
    ...(condition.in && { in: condition.in.map(fill) }),
    ...(condition.notIn && { notIn: condition.notIn.map(fill) }),
  };
}

/** Whether the list condition names `$today` among its values. */
export function usesToday({
  equals,
  from,
  to,
  in: inValues,
  notIn: notInValues,
}: RecordListFilter): boolean {
  return [equals, from, to, ...(inValues ?? []), ...(notInValues ?? [])].includes(TODAY);
}

/** The token a page's list condition holds for the day it opens, filled in by the server. */
const TODAY = "$today";
