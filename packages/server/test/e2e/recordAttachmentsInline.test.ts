import { expect, exampleTest as test, itemForSam, uploadPath } from "#test/support";

const list = `query($id: ID!) {
  recordAttachments(recordType: "acme.example.Item", recordId: $id) {
    attachments { edges { node { id opensInline } } }
  }
}`;

test.for([
  {
    name: "plan.png",
    bytes: Buffer.from("89504e470d0a1a0a", "hex"),
    opensInline: true,
    disposition: "inline",
  },
  {
    name: "plan.txt",
    bytes: Buffer.from("Review the plan."),
    opensInline: false,
    disposition: "attachment",
  },
])(
  "reports opensInline as $opensInline and serves $name as $disposition",
  async ({ name, bytes, opensInline, disposition }, { env }) => {
    const { ana, sam, item } = await itemForSam(env);
    const created = await ana.browser.post(uploadPath(item, name), bytes);
    expect(created.status).toBe(201);
    const { attachment } = (await created.json()) as { attachment: { id: string; url: string } };

    const response = await sam.browser.graphql(list, { id: item });
    expect(await response.json()).toMatchObject({
      data: {
        recordAttachments: {
          attachments: { edges: [{ node: { id: attachment.id, opensInline } }] },
        },
      },
    });

    const download = await sam.browser.get(attachment.url);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toBe(`${disposition}; filename="${name}"`);
  },
);
