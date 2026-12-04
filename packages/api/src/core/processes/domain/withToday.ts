import type { CalendarDate } from "@broccoli/sdk/dates";
import type { PageSpec, RecordListFilter } from "@broccoli/web-sdk/pages";

/** The token a page's list condition holds for the day it opens, filled in by the server. */
const TODAY = "$today";

/** The page with every `$today` in its record lists' conditions replaced by `today`. */
export function withToday(spec: PageSpec, today: CalendarDate): PageSpec {
  const fill = (value: unknown) => (value === TODAY ? today : value);
  const elements = Object.fromEntries(
    Object.entries(spec.elements).map(([key, element]) => [
      key,
      element.type === "RecordList" && element.props.filter
        ? {
            ...element,
            props: {
              ...element.props,
              filter: element.props.filter.map(
                (condition): RecordListFilter => ({
                  ...condition,
                  ...("equals" in condition && { equals: fill(condition.equals) }),
                  ...("from" in condition && { from: fill(condition.from) }),
                  ...("to" in condition && { to: fill(condition.to) }),
                  ...(condition.in && { in: condition.in.map(fill) }),
                }),
              ),
            },
          }
        : element,
    ]),
  );
  return { ...spec, elements };
}
