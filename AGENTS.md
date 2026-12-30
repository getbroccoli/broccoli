# Instructions for coding agents

- Check every change against the rules in `docs/code-quality.md`, and cite a rule by its ID.
- Follow `docs/architecture.md`.
- Follow `docs/product-constitution.md` when designing or changing something in product.
- `docs/develop/` explains modules to the people who build them and is copied to the knowledge base; when a change makes one of its pages or snippets wrong, fix the page in the same PR.
- Follow `docs/testing.md` when writing or changing tests.
- Use the words of `docs/thesaurus.md`.
- Write Markdown without tables; use lists.
- Check a change as "Running integration and end-to-end tests" in `docs/testing.md` describes, and a UI change with the checklists in `docs/qa/`, starting from `docs/qa/setup.md`.
- Design contracts (APIs, GraphQL types, interfaces) simple for today's use and extendable without breaking.
- A change to what `packages/sdk` (its guide and recipes too), `packages/web-sdk` or `packages/create-module` publishes raises that package's version above `origin/main`'s and adds that version's entry to the package's `CHANGELOG.md` (Added, Changed, What to change in your module) in the same PR. When another PR merges with your version first, commit your work and run `pnpm sdk:renumber` instead of merging `main` by hand. After an SDK change, run `pnpm build`, then `api:update` in that SDK to refresh its API report, and raise the SDK ranges in `packages/create-module/template` when the template needs the new version.
- Commit titles use Conventional Commits. Pull requests are squash-merged.
