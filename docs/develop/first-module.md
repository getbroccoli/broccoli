---
sidebar_position: 2
description: Get a first module running in a preview, by asking your agent or by hand.
---

# Build your first module

There are two ways, and both end with a module running in a preview. Most people should start with their agent. Go by hand if you want to see each step or write the code yourself.

Before you start:

- You need to be the **owner** of your Broccoli, the person who set it up. Only the owner's agent can start a preview and upload a module.
- Your agent must be able to run commands on a computer, as Claude Code and Codex can. It needs this to build and upload the module.
- If you host Broccoli yourself, give previews their own web address first: see [Sandbox run hosts](https://github.com/getbroccoli/broccoli/blob/main/docs/guides/setup-guide.md#sandbox-run-hosts). Without it, Broccoli refuses uploaded modules.

## Connect your agent

You need this for both ways. In Broccoli, open **Settings › Studio** and copy **Your Broccoli address**. It ends in `/api/mcp`, such as `https://broccoli.example.com/api/mcp`. If an agent is already connected, Studio no longer shows it, so add `/api/mcp` to your own Broccoli's address.

For Claude Code, run this with your address, then type `/mcp` in Claude Code and choose **Allow** in Broccoli:

```sh
claude mcp add --scope user --transport http broccoli <your Broccoli address>
```

For Codex, run these, choose **Allow** in Broccoli, then start a new Codex session:

```sh
codex mcp add broccoli --url <your Broccoli address>
codex mcp login broccoli
```

## With your agent

1. **Say what you need, in a sentence.** For example:

   > Add parking to Broccoli. Admins give each space to a person, that person confirms it, and everyone can see who has which space. Read Broccoli's module guide first, and show me a short design before you build.

2. **Answer its questions**, if it has any. "What you suggest" is a fine reply.
3. **Read its design and approve it.** The agent describes the records, the pages, who sees what, and the emails. Changing your mind is cheapest here. If it starts building without showing you a design, stop it and ask for one.
4. **Wait while it builds.** **Settings › Studio** shows that your agent is working. It builds the module, runs it in your preview, and tries it as different people.
5. **Open the preview.** Once the agent asks you to review, Studio shows **Ready to preview**. Press **Preview** and try the module yourself.

Something not right? Tell the agent in your own words; it changes the module and updates the preview. When you're happy with it, go to [From preview to live](sandbox-to-live.md).

## By hand

This builds the starter project, a working parking module.

### Install the tools

You need Node.js 24, [pnpm](https://pnpm.io/installation) and GNU tar. Linux normally has GNU tar already. On a Mac, run `brew install gnu-tar` and put its `gnubin` folder first on your `PATH`.

### Check the SDK versions

Open `/api/module-guide` on your Broccoli, such as `https://broccoli.example.com/api/module-guide`. Near the top it gives the versions of `@getbroccoli/sdk` and `@getbroccoli/web-sdk` that your Broccoli runs.

### Create and build the project

Replace `<sdk-version>` and `<web-sdk-version>` with those two versions, all three numbers of each:

```sh
npm create @getbroccoli/module@latest parking -- --sdk <sdk-version> --web-sdk <web-sdk-version>
cd parking
pnpm install
pnpm typecheck
pnpm package
```

The last command prints the path of your package, `dist/broccoli-module.tgz`, and its digest, a fingerprint of the file's contents.

### Run it in a preview

Uploads go through your connected agent. Start it in the `parking` folder and ask:

> Upload dist/broccoli-module.tgz to Broccoli and start my preview with it, on demo data. Then give me a link to sign in as Laura Simmons.

Laura is an admin in the demo company, so you can add spaces and give them to people. Open the link and choose **Spaces** in the menu.

### Change something

1. In `src/spacesPages.ts`, change the page title `"Parking spaces"` to your own words.
2. Raise `version` in both `broccoli-module.json` and `package.json`, say from `0.1.0` to `0.1.1`. Broccoli refuses different contents under a version it already has.
3. Run `pnpm typecheck` and `pnpm package`.
4. Ask your agent to upload the new package and update the preview. Your test data stays.

Next, see [what's in a module](anatomy.md).
