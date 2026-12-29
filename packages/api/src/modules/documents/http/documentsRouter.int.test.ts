import express from "express";
import { onTestFinished } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createBrowser,
  createLogger,
  documentService,
  expect,
  PNG,
  signedIn,
  startSimpleHttpServer,
  storedFileIds,
  test,
  type TestSeed,
} from "#test/support";

import { documentsRouter } from "./documentsRouter";

const PDF = Buffer.from("%PDF-1.7");
const ZIP = Buffer.from("504b0304", "hex");
const TWELVE_MB = 12 * 1024 * 1024;

test("refuses an upload without a session with 401", async ({ orm, seed }) => {
  const { ana } = await employees(orm, seed);
  const browser = await serve(orm, null);

  const response = await browser.post(uploadPath(ana, "contract.pdf"), PDF);

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Sign in to continue.", code: "unauthenticated" });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses an upload without the create grant with 403 before reading the body", async ({
  orm,
  seed,
}) => {
  const { ana } = await employees(orm, seed);
  const browser = await serve(orm, signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] }));

  // The body is never sent: only an answer before reading it arrives.
  const response = await browser.postWithOpenBody(uploadPath(ana, "contract.pdf"), TWELVE_MB);

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "You cannot change this employee's documents.",
    code: "forbidden",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses Content-Length over 10 MB with 413 too_large before reading the body", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.postWithOpenBody(uploadPath(ana, "contract.pdf"), TWELVE_MB);

  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({
    error: "This file is larger than 10 MB.",
    code: "too_large",
  });
});

test("refuses a chunked body over 10 MB with 413", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const url = await serveUrl(orm, admin);
  const megabyte = Buffer.alloc(1024 * 1024, "a");
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull: (controller) => {
      if (sent++ < 11) controller.enqueue(megabyte);
      else controller.close();
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body,
    duplex: "half",
  };

  const response = await fetch(url + uploadPath(ana, "notes.txt"), init);

  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ code: "too_large" });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses .exe with 400 unsupported_file on field file", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.post(uploadPath(ana, "tool.exe"), Buffer.from("MZ"));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file.",
    code: "unsupported_file",
    field: "file",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses a PNG named .pdf with 400 file_content_mismatch", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.post(uploadPath(ana, "scan.pdf"), PNG);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "The file content does not match its type.",
    code: "file_content_mismatch",
    field: "file",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses unknown_category on field category", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.post(uploadPath(ana, "policy.pdf", "policies"), PDF);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "Choose a category.",
    code: "unknown_category",
    field: "category",
  });
});

test("a company upload without employeeId answers 201 with employeeId null", async ({
  orm,
  seed,
}) => {
  const { admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.post(companyUploadPath("Employee handbook.pdf"), PDF);

  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({
    document: {
      id: expect.any(String) as unknown,
      employeeId: null,
      category: "handbook",
      folderId: null,
      name: "Employee handbook.pdf",
      sizeBytes: PDF.length,
      mimeType: "application/pdf",
      addedAt: expect.any(String) as unknown,
    },
  });
});

test("an employee's company upload answers 403 before reading the body", async ({ orm, seed }) => {
  const { ana } = await employees(orm, seed);
  const browser = await serve(orm, signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] }));

  // The body is never sent: only an answer before reading it arrives.
  const response = await browser.postWithOpenBody(
    companyUploadPath("Employee handbook.pdf"),
    TWELVE_MB,
  );

  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "forbidden" });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("an upload with a malformed employeeId still answers 400 invalid_query", async ({
  orm,
  seed,
}) => {
  const { admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);

  const response = await browser.post(uploadPath("not-a-uuid", "handbook.pdf", "handbook"), PDF);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "The upload address is incomplete.",
    code: "invalid_query",
    field: "query",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("the download answers the same 404 body for a missing, an unreachable-category and an out-of-scope document", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const disciplinary = await documents.add(admin, {
    ...contract(ana, "warning.pdf", PDF),
    category: "disciplinary",
  });
  const bens = await documents.add(admin, contract(ben, "contract.pdf", PDF));
  const browser = await serve(orm, signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] }));

  const responses = [
    await browser.get("/api/documents/00000000-0000-4000-8000-000000000001"),
    await browser.get("/api/documents/not-a-document"),
    await browser.get(`/api/documents/${disciplinary.id}`),
    await browser.get(`/api/documents/${bens.id}`),
  ];

  for (const response of responses) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Document not found.", code: "not_found" });
  }
});

test("ignores an employeeId on the download URL", async ({ orm, seed }) => {
  const { ana, ben, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const own = await documents.add(admin, contract(ana, "contract.pdf", PDF));
  const other = await documents.add(admin, contract(ben, "contract.pdf", PDF));
  const readsOwn = signedIn(orm, {
    employeeId: ana,
    grants: [{ key: "document.read.self", object: "document", actions: ["read"], scope: "self" }],
  });
  const browser = await serve(orm, readsOwn);

  const otherResponse = await browser.get(`/api/documents/${other.id}?employeeId=${ana}`);
  const ownResponse = await browser.get(`/api/documents/${own.id}?employeeId=${ben}`);

  expect(otherResponse.status).toBe(404);
  expect(ownResponse.status).toBe(200);
});

test("serves a PDF inline with private, no-store, nosniff and the sandbox CSP with frame-ancestors 'self'", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  const { id } = await documentService(orm).add(admin, contract(ana, "contract.pdf", PDF));
  const browser = await serve(orm, admin);

  const response = await browser.get(`/api/documents/${id}`);

  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": 'inline; filename="contract.pdf"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'self'",
    "cross-origin-resource-policy": "same-origin",
  });
  expect(Buffer.from(await response.arrayBuffer())).toEqual(PDF);
});

test("serves a DOCX and a HEIC as attachment with the plain sandbox CSP", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const docx = await documents.add(admin, contract(ana, "offer.docx", ZIP));
  const heic = await documents.add(
    admin,
    contract(ana, "passport.heic", Buffer.from("0000ftypheic")),
  );
  const browser = await serve(orm, admin);

  const docxResponse = await browser.get(`/api/documents/${docx.id}`);
  const heicResponse = await browser.get(`/api/documents/${heic.id}`);

  expect(Object.fromEntries(docxResponse.headers)).toMatchObject({
    "content-disposition": 'attachment; filename="offer.docx"',
    "content-security-policy": "default-src 'none'; sandbox",
  });
  expect(Object.fromEntries(heicResponse.headers)).toMatchObject({
    "content-type": "image/heic",
    "content-disposition": 'attachment; filename="passport.heic"',
    "content-security-policy": "default-src 'none'; sandbox",
  });
});

test("encodes a name with quotes, a semicolon and non-ASCII characters in Content-Disposition without breaking the header", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  const browser = await serve(orm, admin);
  const uploaded = await browser.post(uploadPath(ana, 'Ana "Silva"; 契約.pdf'), PDF);
  const { document } = (await uploaded.json()) as { document: { id: string } };

  const response = await browser.get(`/api/documents/${document.id}`);

  expect(response.headers.get("content-disposition")).toBe(
    `inline; filename="Ana \\"Silva\\"; ??.pdf"; filename*=UTF-8''Ana%20%22Silva%22%3B%20%E5%A5%91%E7%B4%84.pdf`,
  );
});

function uploadPath(employeeId: string, fileName: string, category = "contract"): string {
  return `/api/documents?${new URLSearchParams({ employeeId, category, fileName }).toString()}`;
}

function companyUploadPath(fileName: string, category = "handbook"): string {
  return `/api/documents?${new URLSearchParams({ category, fileName }).toString()}`;
}

function contract(employeeId: string, fileName: string, bytes: Buffer) {
  return { employeeId, category: "contract", fileName, bytes };
}

/** The router under `/api`, with every request signed in as `ctx`, or none for null. */
async function serveUrl(orm: Orm, ctx: SecurityContext | null): Promise<string> {
  const app = express().use(
    "/api",
    documentsRouter(
      documentService(orm),
      () => Promise.resolve({ security: ctx, renewedCookies: [] }),
      createLogger("silent"),
    ),
  );
  const server = await startSimpleHttpServer(app);
  onTestFinished(server.stop);
  return server.url;
}

async function serve(orm: Orm, ctx: SecurityContext | null) {
  return createBrowser(await serveUrl(orm, ctx));
}

/** Ana holds only Employee; Ben is an admin, signed in as himself. */
async function employees(orm: Orm, seed: TestSeed) {
  const ana = (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id;
  const ben = (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id;
  const admin = signedIn(orm, { employeeId: ben, profiles: ["EMPLOYEE", "ADMIN"] });
  return { ana, ben, admin };
}
