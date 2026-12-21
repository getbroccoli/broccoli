import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Input, Skeleton } from "@getbroccoli/web-sdk/ui";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { PerDiemRatesDocument, SavePerDiemRatesDocument } from "../__generated__/graphql";
import { amountText } from "../ExpensePage/expenseValues";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";

import { PerDiemFormErrors } from "./PerDiemFormErrors";
import { PerDiemPlaceRow, placeName, type Place, type PlaceDraft } from "./PerDiemPlaceRow";
import { typedMinor } from "./perDiemValues";

/** The row being edited and its typed amounts. */
type Editing = { id: string; draft: PlaceDraft } | null;

/** Places abroad, found by country or city, with the company's day rates beside HMRC's; one row edits at a time. */
export function PerDiemAbroadRates() {
  const [text, setText] = useState("");
  const search = text.trim();
  const { data, previousData, error } = useQuery(PerDiemRatesDocument, { variables: { search } });
  // The last list stays while the next search loads, so the table does not flash.
  const places = (data ?? previousData)?.perDiemRates;
  const [editing, setEditing] = useState<Editing>(null);
  const [invalid, setInvalid] = useState(false);
  const [save, saved] = usePayloadMutation(SavePerDiemRatesDocument);
  const failure = saveFailureText(saved.payloadError) ?? saved.error?.message;

  const stopEditing = () => {
    setEditing(null);
    setInvalid(false);
    saved.reset();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const place = places?.find(({ id }) => id === editing?.id);
    const rate = place && editing && rateInput(place, editing.draft);
    if (!place || !rate) {
      setInvalid(true);
      return;
    }
    try {
      await save({ variables: { input: { rates: [rate] } } });
      stopEditing();
      toast(t("settings.perDiem.abroad.saved", { place: placeName(place) }));
    } catch {
      // The form shows the failure.
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{t("settings.perDiem.abroad.title")}</h2>
        <label className="relative w-full sm:w-60">
          <span className="sr-only">{t("settings.perDiem.abroad.search")}</span>
          <MagnifyingGlass
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={text}
            placeholder={t("settings.perDiem.abroad.search")}
            className="rounded-full pl-9"
            onChange={(event) => setText(event.target.value)}
            // The search sits in the rates form; Enter would save the row being edited.
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
          />
        </label>
      </div>
      {places ? (
        // 167 places: the table scrolls inside its card so Meals provided stays close.
        <div className="max-h-[32rem] overflow-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-background text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("settings.perDiem.abroad.place")}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t("settings.perDiem.abroad.over5h")}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t("settings.perDiem.abroad.over10h")}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t("settings.perDiem.abroad.fullDay")}
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">{t("settings.perDiem.abroad.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {places.map((place) => (
                <PerDiemPlaceRow
                  key={place.id}
                  place={place}
                  draft={editing?.id === place.id ? editing.draft : null}
                  saving={saved.loading}
                  invalid={invalid}
                  onEdit={() => {
                    setInvalid(false);
                    saved.reset();
                    setEditing({ id: place.id, draft: draftOf(place) });
                  }}
                  onCancel={stopEditing}
                  onChange={(draft) => setEditing({ id: place.id, draft })}
                />
              ))}
            </tbody>
          </table>
          {places.length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">
              {t("settings.perDiem.abroad.none", { search })}
            </p>
          )}
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.perDiem.loadFailed")}
        </p>
      ) : (
        <Skeleton className="h-64 rounded-xl" />
      )}
      <PerDiemFormErrors
        invalidText={invalid ? t("settings.perDiem.amountInvalid") : null}
        failure={failure}
      />
      <p className="text-sm text-muted-foreground">{t("settings.perDiem.abroad.hint")}</p>
    </form>
  );
}

function draftOf(place: Place): PlaceDraft {
  return {
    over5h: amountText(place.companyOver5h),
    over10h: amountText(place.companyOver10h),
    fullDay: amountText(place.companyFullDay),
  };
}

function rateInput(place: Place, draft: PlaceDraft) {
  const over5hMinor = typedMinor(draft.over5h, place.currency);
  const over10hMinor = typedMinor(draft.over10h, place.currency);
  const fullDayMinor = typedMinor(draft.fullDay, place.currency);
  if (!over5hMinor || !over10hMinor || !fullDayMinor) return null;
  return { id: place.id, over5hMinor, over10hMinor, fullDayMinor };
}
