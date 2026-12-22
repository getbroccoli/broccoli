import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { Button, cn, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import {
  PermissionCheckDocument,
  type PermissionCheckQuery,
  type PermissionSettingsQuery,
} from "@/__generated__/graphql";
import { EmployeeSearch, type PersonOption, personName } from "@/features/employees";
import { hasMessage, t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { type CatalogField, fieldLabel, selectableFields } from "../fieldsLabel";
import { fullObjectLabel, objectInWords } from "../objectLabel";
import { ACTION_LABELS, SCOPE_LABELS } from "../profileCoverage";
import { ACTIONS, type RecordAction, type Scope } from "../profileGrid";
import { checkAnswerText, type CheckAnswerWords, lowerFirst } from "./permissionCheckAnswer";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type Answer = NonNullable<PermissionCheckQuery["permissionCheck"]>;
type About = NonNullable<PermissionCheckQuery["employee"]>;
type Grant = PermissionProfile["codeGrants"][number];

/** The action a newly picked object opens with; every object in the catalog supports viewing. */
const DEFAULT_ACTION = "read";

/** The line starts on People, the object every person is about. */
const DEFAULT_OBJECT = "employee";

/** A control's frame, the one the settings forms use. */
const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:w-auto";

type Props = {
  /** The person whose access the line explains. */
  person: { id: string; firstName: string | null; lastName: string | null };
  /** The catalog the card already loaded: every object, with its actions and fields. */
  objects: readonly ObjectEntry[];
  /** The profiles the card already loaded, for the profile and grant labels. */
  profiles: readonly PermissionProfile[];
};

/** Settings → Permissions → Test permissions: "Can [person] [action] [object] of [person]?", answered by the real check. */
export function PermissionCheck({ person, objects, profiles }: Props) {
  const [action, setAction] = useState<RecordAction>(DEFAULT_ACTION);
  const [object, setObject] = useState(DEFAULT_OBJECT);
  const [field, setField] = useState("");
  const [subject, setSubject] = useState<PersonOption | null>(null);
  const [picking, setPicking] = useState(false);
  const entry = objects.find((one) => one.object === object);
  const subjectId = subject?.id ?? person.id;
  const fieldOffered = offersField(action, entry);
  // The question can be about anyone, so the list is Everyone's, which withholds no field.
  const fields = fieldOffered && entry ? selectableFields("all", entry.fields) : [];
  const fieldChoice = fields.find((one) => one.name === field);
  const { data, error } = useQuery(PermissionCheckDocument, {
    variables: {
      input: { personId: person.id, action, object, field: fieldChoice?.name ?? null, subjectId },
      subjectId,
    },
    // Computed on the server from profiles and people, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  const check = data?.permissionCheck ?? null;
  const about = data?.employee ?? null;
  const answer =
    !error && check && about
      ? checkAnswerText(
          check,
          wordsOf(check, about, profiles, { action, object, person, fieldChoice, subjectId }),
        )
      : null;

  const changeObject = (next: string) => {
    const nextEntry = objects.find((one) => one.object === next);
    const actionHeld = nextEntry?.actions.includes(action) === true;
    const nextAction = actionHeld
      ? action
      : (nextEntry?.actions.find(isRecordAction) ?? DEFAULT_ACTION);
    setObject(next);
    setAction(nextAction);
    if (!offersField(nextAction, nextEntry) || !hasField(nextEntry, field)) setField("");
  };
  const changeAction = (next: string) => {
    if (isRecordAction(next)) setAction(next);
  };

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span>
          {t("settings.permissions.check.can", { name: person.firstName ?? personName(person) })}
        </span>
        <select
          aria-label={t("settings.permissions.check.action")}
          className={SELECT_CLASS}
          value={action}
          onChange={(event) => changeAction(event.target.value)}
        >
          {(entry?.actions ?? []).map((one) => (
            <option key={one} value={one}>
              {actionLabel(one)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("settings.permissions.check.object")}
          className={SELECT_CLASS}
          value={object}
          onChange={(event) => changeObject(event.target.value)}
        >
          {objects.map((one) => (
            <option key={one.object} value={one.object}>
              {fullObjectLabel(one.object)}
            </option>
          ))}
        </select>
        {fieldOffered && (
          <select
            aria-label={t("settings.permissions.check.field")}
            className={SELECT_CLASS}
            value={field}
            onChange={(event) => setField(event.target.value)}
          >
            <option value="">{t("settings.permissions.check.anyField")}</option>
            {fields.map((one) => (
              <option key={one.name} value={one.name}>
                {fieldLabel(one)}
              </option>
            ))}
          </select>
        )}
        <span>{t("settings.permissions.check.of")}</span>
        <span className="flex w-full items-center sm:w-auto">
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  className="min-w-0 flex-1 justify-start sm:flex-none"
                />
              }
            >
              {subject ? personName(subject) : personName(person)}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0">
              <EmployeeSearch
                label={t("settings.permissions.check.subject")}
                selectedId={subject?.id ?? ""}
                noneLabel={t("settings.permissions.check.themselves", {
                  name: personName(person),
                })}
                onPick={(picked) => {
                  setSubject(picked);
                  setPicking(false);
                }}
              />
            </PopoverContent>
          </Popover>
          <span>{t("settings.permissions.check.questionMark")}</span>
        </span>
        <span aria-live="polite" className="basis-full sm:basis-auto">
          {answer && check && (
            <AnswerChip text={answer} allowed={check.reason.startsWith("ALLOWED")} />
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {t("settings.permissions.check.loadFailed")}
        </p>
      )}
    </div>
  );
}

/** The answer as a tinted chip, its verdict ("Yes," or "No.") in bold. */
function AnswerChip({ text, allowed }: { text: string; allowed: boolean }) {
  // shortcut: the verdict is the answer's first word and its punctuation, which holds for English only; split the copy when a second language arrives.
  const [, verdict = "", rest = text] = /^(\S+?[,.:])(.*)$/s.exec(text) ?? [];
  return (
    <span
      className={cn(
        "inline-block rounded-md px-2 py-1",
        allowed ? "bg-green-100 text-green-900" : "bg-muted text-foreground",
      )}
    >
      <strong className="font-semibold">{verdict}</strong>
      {rest}
    </span>
  );
}

/** The question's picks, as the answer takes them. */
type Question = {
  action: RecordAction;
  object: string;
  person: Props["person"];
  fieldChoice: CatalogField | undefined;
  subjectId: string;
};

/** The answer's words: labels for what the check names, and the people and field it is about. */
function wordsOf(
  check: Answer,
  about: About,
  profiles: readonly PermissionProfile[],
  question: Question,
): CheckAnswerWords {
  return {
    person: question.person.firstName ?? "",
    profile: profileLabel(check.profile, profiles),
    scopes: check.scopes.map(scopeLabel),
    action: actionLabel(question.action).toLowerCase(),
    object: objectInWords(question.object),
    field: question.fieldChoice ? fieldWords(question.fieldChoice) : null,
    subject: about.firstName,
    manager: about.manager?.firstName ?? null,
    grant: grantWords(check.removedGrant, check.profile, profiles),
    self: question.subjectId === question.person.id,
  };
}

/** Whether the question offers a field: reading or updating an object that has fields. */
function offersField(action: RecordAction, entry: ObjectEntry | undefined): boolean {
  return (action === "read" || action === "update") && (entry?.fields.length ?? 0) > 0;
}

function hasField(entry: ObjectEntry | undefined, name: string): boolean {
  return entry?.fields.some((field) => field.name === name) === true;
}

function isRecordAction(value: string): value is RecordAction {
  return ACTIONS.includes(value as RecordAction);
}

/** A field as the sentence says it: "the job title", or a custom field's label as its admin wrote it. */
function fieldWords(field: CatalogField): string {
  const label = fieldLabel(field);
  return t("settings.permissions.check.fieldNamed", {
    field: field.label === null ? lowerFirst(label) : label,
  });
}

function actionLabel(action: string): string {
  const label = ACTION_LABELS[action as RecordAction];
  return label ? t(label) : action;
}

function scopeLabel(scope: string): string {
  const label = SCOPE_LABELS[scope as Scope];
  return label ? t(label) : scope;
}

function profileLabel(key: string | null, profiles: readonly PermissionProfile[]): string {
  if (key === null) return "";
  return profiles.find((profile) => profile.key === key)?.label ?? key;
}

/** The words for the built-in grant a profile switched off: its own label, else its key's parts. */
function grantWords(
  key: string | null,
  profileKey: string | null,
  profiles: readonly PermissionProfile[],
): string | null {
  if (key === null) return null;
  const message = `settings.permissions.check.grant.${key}`;
  if (hasMessage(message)) return t(message);
  const grant = codeGrantOf(key, profileKey, profiles);
  return grant ? grantPartsWords(grant) : null;
}

function codeGrantOf(
  key: string,
  profileKey: string | null,
  profiles: readonly PermissionProfile[],
): Grant | null {
  const profile = profiles.find((one) => one.key === profileKey);
  return profile?.codeGrants.find((grant) => grant.key === key) ?? null;
}

function grantPartsWords(grant: Grant): string {
  return t("settings.permissions.check.grantParts", {
    action: actionLabel(grant.actions[0] ?? ""),
    object: lowerFirst(objectInWords(grant.object)),
    scope: scopeLabel(grant.scope),
  });
}
