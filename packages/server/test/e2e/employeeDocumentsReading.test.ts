import { type Browser, expect, signInEmployee, test, type TestEnv } from "#test/support";

const DOCUMENTS = `query($id: ID!) {
  employee(id: $id) {
    documents { categories { category { key } documents { name } } }
  }
}`;
const DOCUMENT_LIST = `{
  documentList {
    categories { key }
    documents { edges { node { name category { key } employee { id } } } }
  }
}`;

test("Ana sees her contract and payslips on My documents and no disciplinary note", async ({
  env,
}) => {
  const { owner, ana } = await ownerAndAna(env);
  await upload(owner, ana.id, "contract.pdf", "contract");
  await upload(owner, ana.id, "payslip.pdf", "payslips");
  await upload(owner, ana.id, "warning.pdf", "disciplinary");

  const response = await ana.browser.graphql(DOCUMENTS, { id: ana.id });

  const { data } = (await response.json()) as {
    data: {
      employee: {
        documents: {
          categories: { category: { key: string }; documents: { name: string }[] }[];
        };
      };
    };
  };
  const { categories } = data.employee.documents;
  expect(categories.map(({ category }) => category.key)).toEqual([
    "contract",
    "payslips",
    "fit_notes",
    "certificates",
    "performance_review",
    "other",
  ]);
  expect(categories.flatMap(({ documents }) => documents.map(({ name }) => name))).toEqual([
    "contract.pdf",
    "payslip.pdf",
  ]);
});

test("Ana's manager's People tab lists her performance review only", async ({ env }) => {
  const { owner, ana } = await ownerAndAna(env);
  const mia = await signInEmployee(env, "Mia");
  await env.seed.manager(ana.id, mia.id);
  await upload(owner, ana.id, "review.pdf", "performance_review");
  await upload(owner, ana.id, "payslip.pdf", "payslips");
  await upload(owner, ana.id, "fit note.pdf", "fit_notes");

  const response = await mia.browser.graphql(DOCUMENT_LIST);

  expect(await response.json()).toEqual({
    data: {
      documentList: {
        categories: [{ key: "certificates" }, { key: "performance_review" }],
        documents: {
          edges: [
            {
              node: {
                name: "review.pdf",
                category: { key: "performance_review" },
                employee: { id: ana.id },
              },
            },
          ],
        },
      },
    },
  });
});

test("Ana has no People tab", async ({ env }) => {
  const { ana } = await ownerAndAna(env);

  const response = await ana.browser.graphql(DOCUMENT_LIST);

  expect(await response.json()).toEqual({ data: { documentList: null } });
});

/** The signed-in owner's browser, and Ana Silva, who holds only Employee, signed in. */
async function ownerAndAna(env: TestEnv) {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  return { owner, ana };
}

async function upload(
  browser: Browser,
  employeeId: string,
  fileName: string,
  category: string,
): Promise<void> {
  const query = new URLSearchParams({ employeeId, category, fileName });
  const response = await browser.post(
    `/api/documents?${query.toString()}`,
    Buffer.from("%PDF-1.7\n"),
  );
  expect(response.status).toBe(201);
}
