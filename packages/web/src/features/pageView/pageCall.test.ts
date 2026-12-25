import { expect, it, vi } from "vitest";

import { createPageForms } from "./pageCall";

it("attributes only actions started during submit to the submitting form", () => {
  const forms = createPageForms();
  const form = {};
  let submitted: object | null = null;

  forms.submit(form, () => {
    submitted = forms.startAction();
  });

  expect(submitted).toBe(form);
  expect(forms.startAction()).toBeNull();
});

it("blocks submission when the form reports an invalid value", () => {
  const forms = createPageForms();
  const form = {};
  forms.mount(form, "/claim", ["month"], () => false);
  const emit = vi.fn();

  forms.submit(form, emit);

  expect(emit).not.toHaveBeenCalled();
});
