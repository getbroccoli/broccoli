import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { type RequestsQuery, SendRequestDocument } from "@/__generated__/graphql";
import { EmployeeField } from "@/features/employees";
import { t } from "@/i18n";

import { RequestField } from "./RequestField";

type Props = {
  form: RequestsQuery["processStartForms"][number];
  onSent: () => void;
};

/** A process's own questions; sending the answers starts it. */
export function RequestForm({ form, onSent }: Props) {
  const [employeeId, setEmployeeId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sendRequest, sending] = usePayloadMutation(SendRequestDocument);
  const choosesPerson = form.about === "CHOSEN_PERSON";
  const isComplete =
    (!choosesPerson || employeeId !== "") &&
    form.fields.every(({ key, required }) => !required || answers[key]?.trim());

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const input = {
      processKey: form.processKey,
      employeeId: choosesPerson ? employeeId : null,
      answersJson: answers,
    };
    const payload = await sendRequest({ variables: { input } }).catch(() => undefined);
    if (!payload?.runId) return;
    toast.success(t("requests.sent"));
    onSent();
  };

  return (
    <form onSubmit={(event) => void send(event)} className="flex max-w-xl flex-col gap-5">
      {choosesPerson && (
        <EmployeeField
          label={t("requests.about")}
          employeeId={employeeId}
          onChange={setEmployeeId}
        />
      )}
      {form.fields.map((field) => (
        <RequestField
          key={field.key}
          field={field}
          value={answers[field.key] ?? ""}
          onChange={(value) => setAnswers({ ...answers, [field.key]: value })}
        />
      ))}
      {sending.error && (
        <p role="alert" className="text-sm text-destructive">
          {t(FAILURES[sending.payloadError?.__typename ?? ""] ?? "requests.failed")}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={!isComplete || sending.loading}>
        {t("requests.send")}
      </Button>
    </form>
  );
}

const FAILURES: Partial<Record<string, "requests.refused" | "requests.nobody" | "requests.gone">> =
  {
    InvalidInputError: "requests.refused",
    ConflictError: "requests.nobody",
    NotFoundError: "requests.gone",
  };
