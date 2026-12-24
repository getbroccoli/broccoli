import { createContext, use, useEffect, useState } from "react";

/** A field an input shows, and the form instance showing it. */
export type MountedField = { form: object; field: string };

/** The fields the page's forms show now, and the latest action's number. */
export type PageFormsSnapshot = {
  fields: readonly MountedField[];
  action: number;
};

/** The page's forms, as a refusal reads them: which fields they show, and which one submitted. */
export type PageForms = {
  /** Checks the form, then gives the action its form instance while it starts. */
  submit: (form: object | null, emit: () => void) => void;
  /** Advances the action number and returns the form that started this mutation, if any. */
  startAction: () => object | null;
  /** What the page's forms show, and the most recent action's number. */
  snapshot: () => PageFormsSnapshot;
  /** Registers the fields of a form instance until the returned function runs. */
  mount: (
    form: object,
    statePath: string | undefined,
    fields: readonly string[],
    reportValidity?: () => boolean,
  ) => () => void;
  /** The mounted form instance whose state path leads to one of `paths`, if one does. */
  formOf: (paths: readonly string[]) => object | null;
  /** Calls `listener` when `snapshot` changes. */
  subscribe: (listener: () => void) => () => void;
};

/** A field a RecordForm's `change` saves through `saveField`, as the form's `recordType` and value name it. */
export type FieldWrite = {
  recordType: string;
  recordId: string;
  field: string;
  value: unknown;
};

/** The field a form is saving right now: set only while its `change` event runs, so the app page's `saveField` handler reads it. */
export const PageFieldWrite = createContext<{ current: FieldWrite | null }>({ current: null });

/** The state path of the form a dialog's actions submit, so its buttons find that form; unset outside a dialog. */
export const DialogForm = createContext<string | undefined>(undefined);

/** A field a page action refused, as the action's schema named it. */
export type PageFieldError = { field: string; code: string; message?: string | null };

/** How a call a part tracked ended: saved, or refused with why, as the page would say it, and the fields it named. */
export type TrackedCallOutcome =
  | { status: "saved" }
  | {
      status: "refused";
      reason: string;
      /** The refused fields the submitting form shows under them, and none another form shows. */
      fieldErrors: readonly PageFieldError[];
      /** Whether a refused field is not shown inline, so the part says the reason too. */
      alert: boolean;
    };

/** What a page's calls are doing, as a dialog over it reads them. */
export type PageCallState = {
  /** A call runs, and the page reads again before another may start. */
  busy: boolean;
  /** Why the last call was refused, as the page shows it; null when it was not. */
  refusal: string | null;
  /** The latest refusal's field errors that `form` shows inline, and none for another form. */
  fieldErrorsOf: (form: object) => readonly PageFieldError[];
  /** How many calls succeeded on this page, so a dialog sees each new one. */
  saves: number;
  /** An open dialog shows the refusal in place of the page, from none; the returned function gives it back. */
  takeRefusal: () => () => void;
  /**
   * Runs `emit` and follows the `call` it starts without disabling the page or filling its alert;
   * null when `emit` started no call, or the viewer left before it ended. A refusal resolves, never rejects.
   */
  callFrom: (emit: () => void, options: CallOptions) => Promise<TrackedCallOutcome | null>;
  /** Runs a normal page call and follows its success without changing its busy or refusal state. */
  emitWithSuccess: (emit: () => void, onSaved: () => void) => void;
  /** The page's forms, which a refusal reaches. */
  forms: PageForms;
  /** Reads the page's lists, records and history again after a write outside its calls; absent off an app page. */
  refresh?: () => Promise<void>;
};

/** How a tracked call ends: whether it toasts, and the page title it changes, if one. */
export type CallOptions = {
  toast: boolean;
  /** The only field a save as you go can show a refusal for. */
  field?: string;
  /** A page whose address reads the old title `from` follows it to `to`. */
  change?: { from: unknown; to: unknown };
};

/** No field errors, as one value, so a form sees a refused call that named no field. */
export const NO_FIELD_ERRORS: readonly PageFieldError[] = [];

/** The page's calls; idle by default, as on a page that makes none. */
export const PageCall = createContext<PageCallState>({
  busy: false,
  refusal: null,
  fieldErrorsOf: () => NO_FIELD_ERRORS,
  saves: 0,
  takeRefusal: () => () => undefined,
  emitWithSuccess: (emit) => emit(),
  callFrom: (emit) => {
    emit();
    return Promise.resolve(null);
  },
  // A page that makes no calls also shows no fields of its own, so nothing reaches this registry.
  forms: createPageForms(),
});

/** The page's forms: which fields they show now, and which one the latest action started from. */
export function createPageForms(): PageForms {
  const forms = new Map<
    object,
    { statePath: string | undefined; fields: readonly string[]; reportValidity?: () => boolean }
  >();
  let submittingForm: object | null = null;
  let snapshot: PageFormsSnapshot = { fields: [], action: 0 };
  const listeners = new Set<() => void>();
  const fieldsNow = (): readonly MountedField[] =>
    [...forms].flatMap(([form, { fields }]) => fields.map((field) => ({ form, field })));
  const publish = (next: PageFormsSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  return {
    submit: (form, emit) => {
      if (form && forms.get(form)?.reportValidity?.() === false) return;
      const previous = submittingForm;
      submittingForm = form;
      try {
        emit();
      } finally {
        submittingForm = previous;
      }
    },
    startAction: () => {
      publish({ ...snapshot, action: snapshot.action + 1 });
      return submittingForm;
    },
    snapshot: () => snapshot,
    mount: (form, statePath, fields, reportValidity) => {
      forms.set(form, { statePath, fields, reportValidity });
      publish({ ...snapshot, fields: fieldsNow() });
      return () => {
        if (!forms.delete(form)) return;
        publish({ ...snapshot, fields: fieldsNow() });
      };
    },
    formOf: (paths) => {
      let found: object | null = null;
      let longest = -1;
      for (const [form, { statePath }] of forms) {
        const base = statePath?.replace(/\/+$/, "");
        if (!base) continue;
        const leads = (path: string) =>
          base === "/" || path === base || path.startsWith(`${base}/`);
        if (!paths.some(leads) || base.length <= longest) continue;
        longest = base.length;
        found = form;
      }
      return found;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** An object naming this form instance, so a refusal shows in this form and nowhere else. */
export function useFormInstance(): object {
  const [form] = useState<object>(() => ({}));
  return form;
}

/** The page's forms for this visit, shared by its parts and its refusal. */
export function usePageForms(): PageForms {
  const [forms] = useState(createPageForms);
  return forms;
}

/** Registers the fields a form shows while it stays mounted, which a refusal may reach. */
export function useMountFields(
  form: object,
  statePath: string | undefined,
  fields: readonly string[],
  reportValidity?: () => boolean,
): void {
  const { mount } = use(PageCall).forms;
  // A joined key watches the names, since the list itself is built anew on each render.
  const names = fields.join("\u0000");
  useEffect(
    () => mount(form, statePath, names ? names.split("\u0000") : [], reportValidity),
    [form, mount, names, statePath, reportValidity],
  );
}
