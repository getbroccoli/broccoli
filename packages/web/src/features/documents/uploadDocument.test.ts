import { afterEach, expect, it, vi } from "vitest";

import { uploadDocument } from "./uploadDocument";

const UPLOAD = {
  employee: null,
  category: "policies",
  folderId: null,
  name: "policy.pdf",
  file: new File(["x"], "policy.pdf"),
};

afterEach(() => vi.restoreAllMocks());

it("counts a file as stored when the answer that says so cannot be read", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"document":', { status: 201 }));

  expect(await uploadDocument(UPLOAD)).toEqual({ documentId: null });
});
