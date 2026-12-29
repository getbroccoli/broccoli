import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";

import {
  connectedToolAgent,
  databaseFor,
  downloadByLink,
  exampleTest as test,
  expect,
  fileLinkTicket,
  ITEM_TYPE,
  itemForSam,
  PNG,
  setUpHandbookDocument,
  signInEmployee,
  SLACK_PHOTO_URL,
  storedFileIds,
  uploadByLink,
  uploadPath,
  useFileLink,
} from "#test/support";

test("an agent adds a PDF to an item and downloads it through links", async ({ env }) => {
  const { ana, item } = await itemForSam(env);
  const agent = await connectedToolAgent(env, ana.browser);
  const pdf = Buffer.from("%PDF-1.7\n");

  const uploaded = await uploadByLink(
    env,
    agent,
    "run_write",
    {
      operation: "recordAttachments.add",
      values: { recordType: ITEM_TYPE, recordId: item },
      file: { name: "plan.pdf" },
    },
    pdf,
  );

  expect(uploaded.status).toBe(200);
  const { result } = (await uploaded.json()) as {
    result: { attachment: { id: string; name: string; sizeBytes: number; mimeType: string } };
  };
  expect(result.attachment).toMatchObject({
    name: "plan.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
  });
  const download = await downloadByLink(env, agent, "recordAttachments.download", {
    attachmentId: result.attachment.id,
  });
  expect(download.status).toBe(200);
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);
});

test("an agent uploads and downloads a company document through links", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await setUpHandbookDocument(browser);
  const agent = await connectedToolAgent(env, browser);
  const pdf = Buffer.from("%PDF-1.7\n");

  const uploaded = await uploadByLink(
    env,
    agent,
    "run_write",
    {
      operation: "documents.upload",
      values: { category: "handbook" },
      file: { name: "Employee handbook.pdf" },
    },
    pdf,
  );

  expect(uploaded.status).toBe(200);
  const { result } = (await uploaded.json()) as { result: { document: { id: string } } };
  expect(result.document).toMatchObject({
    employeeId: null,
    category: "handbook",
    name: "Employee handbook.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
  });
  const download = await downloadByLink(env, agent, "documents.download", {
    documentId: result.document.id,
  });
  expect(download.status).toBe(200);
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);
});

test("an agent sets the logo and an avatar and downloads both through links", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const employee = await env.seed.employee({ firstName: "Ana" });
  const agent = await connectedToolAgent(env, browser);

  const logo = await uploadByLink(
    env,
    agent,
    "run_write",
    { operation: "company.setLogo", values: {}, file: { name: "logo.png" } },
    PNG,
  );
  const logoUrl = ((await logo.json()) as { result: { logoUrl: string } }).result.logoUrl;
  const logoDownload = await downloadByLink(env, agent, "company.downloadLogo", {
    fileId: logoUrl.split("/").pop()!,
  });
  const webLogo = await browser.get(logoUrl);

  expect(logo.status).toBe(200);
  expect(logoUrl).toMatch(/^\/api\/company\/logo\//);
  expect(logoDownload.status).toBe(200);
  expect(Buffer.from(await logoDownload.arrayBuffer())).toEqual(
    Buffer.from(await webLogo.arrayBuffer()),
  );

  const avatar = await uploadByLink(
    env,
    agent,
    "run_write",
    {
      operation: "employees.setAvatar",
      values: { employeeId: employee.id },
      file: { name: "avatar.png" },
    },
    PNG,
  );
  const avatarUrl = ((await avatar.json()) as { result: { avatarUrl: string } }).result.avatarUrl;
  const avatarDownload = await downloadByLink(env, agent, "employees.downloadAvatar", {
    fileId: avatarUrl.split("/").pop()!,
  });
  const webAvatar = await browser.get(avatarUrl);

  expect(avatar.status).toBe(200);
  expect(avatarUrl).toMatch(/^\/api\/employees\/avatar\//);
  expect(avatarDownload.status).toBe(200);
  expect(Buffer.from(await avatarDownload.arrayBuffer())).toEqual(
    Buffer.from(await webAvatar.arrayBuffer()),
  );
});

test("an agent adds a staff file to Setup's import and downloads an import photo", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedToolAgent(env, browser);
  const csv = Buffer.from("Name,Email\nAvery Stone,avery@example.com\n");

  const uploaded = await uploadByLink(
    env,
    agent,
    "run_write",
    { operation: "imports.addFile", values: {}, file: { name: "staff.csv" } },
    csv,
  );
  const { sourceId } = ((await uploaded.json()) as { result: { sourceId: string } }).result;
  const source = await env.seed.importSource();
  const [record] = await env.seed.importEmployees(source.id, [
    { firstName: "Avery", photoUrl: SLACK_PHOTO_URL },
  ]);
  const fileId = await env.seed.importPhoto(record!.id, {
    photoUrl: SLACK_PHOTO_URL,
    content: PNG,
    mimeType: "image/png",
  });
  const photo = await downloadByLink(env, agent, "imports.downloadPhoto", { fileId });
  const sources = await browser.graphql(`query { import { sources { id kind name } } }`);

  expect(uploaded.status).toBe(200);
  expect(sourceId).toEqual(expect.any(String));
  expect(await sources.json()).toMatchObject({
    data: {
      import: {
        sources: expect.arrayContaining([
          { id: sourceId, kind: "FILE", name: "staff.csv" },
        ]) as unknown,
      },
    },
  });
  expect(photo.status).toBe(200);
  expect(Buffer.from(await photo.arrayBuffer())).toEqual(PNG);
});

test("a profile removed after the link was made refuses upload and download links", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const orm = databaseFor(env);
  const item = await seedItem(orm, {
    reference: "I-1",
    date: todayInLondon(),
    assigneeId: sam.id,
  });
  const agent = await connectedToolAgent(env, ana.browser);
  const pdf = Buffer.from("%PDF-1.7\n");
  const created = await ana.browser.post(uploadPath(item), pdf);
  const { attachment } = (await created.json()) as { attachment: { id: string } };
  const uploadTicket = await fileLinkTicket(agent, "run_write", {
    operation: "recordAttachments.add",
    values: { recordType: ITEM_TYPE, recordId: item },
    file: { name: "second.pdf" },
  });
  const downloadTicket = await fileLinkTicket(agent, "run_read", {
    operation: "recordAttachments.download",
    values: { attachmentId: attachment.id },
  });
  const removed = await owner.graphql(
    `mutation($input: EmployeeSetPermissionProfilesInput!) {
      employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
    }`,
    { input: { id: ana.id, profiles: [] } },
  );
  const filesBefore = await storedFileIds(orm);

  const upload = await useFileLink(env, uploadTicket, pdf);
  const download = await useFileLink(env, downloadTicket);

  expect(await removed.json()).toMatchObject({
    data: { employees: { setPermissionProfiles: { error: null } } },
  });
  expect(upload.status).toBe(404);
  expect(await upload.json()).toEqual({ error: "Record not found.", code: "NOT_FOUND" });
  expect(download.status).toBe(404);
  expect(await download.json()).toEqual({ error: "Attachment not found.", code: "NOT_FOUND" });
  expect(await storedFileIds(orm)).toEqual(filesBefore);
});
