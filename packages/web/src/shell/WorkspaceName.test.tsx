import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { WorkspaceName } from "./WorkspaceName";

it("shows a placeholder, not Broccoli's own name, until the company is read", () => {
  const markup = renderToStaticMarkup(<WorkspaceName company={undefined} />);

  expect(markup).toContain('data-slot="skeleton"');
  expect(markup).not.toContain("Broccoli");
});

it("shows the company's name once it is read", () => {
  expect(renderToStaticMarkup(<WorkspaceName company={{ name: "Acme Corp" }} />)).toContain(
    "Acme Corp",
  );
});
