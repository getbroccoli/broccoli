import { CalendarBlank, Envelope, Hourglass } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { calendarDayOf, formatCalendarDate } from "@getbroccoli/web-sdk/format";
import { cn } from "@getbroccoli/web-sdk/ui";

import type { SignInStatusFragment } from "@/__generated__/graphql";
import { InviteButton, SignInLine } from "@/features/invites";
import { t } from "@/i18n";
import { tenureOf } from "@/lib/tenure";

type Props = {
  startDate: string | null;
  /** Tenure stops counting on it. */
  endDate: string | null;
  /** The work email, edited in place by those who may change it. */
  email: ReactNode;
  /** An unsaved or refused email marks its card as the panel marks its other fields. */
  emailMark: "changed" | "invalid" | null;
  /** Shown to admins only, on the work email with its invite action; none while acting as someone. */
  signIn: { status: SignInStatusFragment; onInvite: (() => void) | null } | null;
};

/** The facts at the top of a person's panel: start date, tenure and work email with sign-in. */
export function KeyFacts({ startDate, endDate, email, emailMark, signIn }: Props) {
  const tenure = tenureOf(startDate, calendarDayOf(new Date()), endDate);
  const facts: {
    icon: Icon;
    label: string;
    value: ReactNode;
    /** Beside the label, such as the sign-in state. */
    status?: ReactNode;
    /** Beside the value, such as the invite action. */
    action?: ReactNode;
    mark?: "changed" | "invalid" | null;
  }[] = [
    ...(startDate
      ? [
          {
            icon: CalendarBlank,
            label: t("people.panel.fact.startDate"),
            value: formatCalendarDate(startDate)!,
          },
        ]
      : []),
    ...(tenure ? [{ icon: Hourglass, label: t("people.panel.fact.tenure"), value: tenure }] : []),
    {
      icon: Envelope,
      label: t("people.panel.fact.email"),
      // The field pads its value for its hover and focus ring; this lines the text up with the label.
      value: <div className="-mx-1.5">{email}</div>,
      mark: emailMark,
      status: signIn && <SignInLine status={signIn.status} />,
      action: signIn?.onInvite && (
        <InviteButton status={signIn.status} onInvite={signIn.onInvite} />
      ),
    },
  ];

  return (
    // Dates are short; the work email, last, takes the rest of the row.
    <dl className="flex flex-wrap gap-3">
      {facts.map(({ icon: FactIcon, label, value, status, action, mark }) => (
        <div
          key={label}
          className={cn(
            "min-w-0 flex-[0_1_10rem] rounded-xl border border-border px-3 py-2.5 last:flex-[1_1_18rem]",
            mark && "border-l-2 bg-brand-soft/40",
            mark === "changed" && "border-l-brand",
            mark === "invalid" && "border-l-destructive",
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider whitespace-nowrap text-muted-foreground uppercase">
            <FactIcon aria-hidden className="size-3.5 shrink-0" />
            {label}
            {status && (
              <span className="ml-auto font-normal tracking-normal text-foreground normal-case">
                {status}
              </span>
            )}
          </dt>
          <dd className="flex items-center gap-2 pt-1 text-sm font-medium">
            <div className="min-w-0 flex-1">{value}</div>
            {action}
          </dd>
        </div>
      ))}
    </dl>
  );
}
