<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project status

Read [the project status](docs/PROJECT_STATUS.md) before starting a major feature. Whenever you build or substantially extend a major feature, update the tracker in the same change. Add or revise a dated milestone with its status, what works, and any important limitations. Distinguish previews and scaffolding from working functionality. Skip routine fixes unless they change a milestone's status or scope.

## Local Graphify

Use the `graphify_local` MCP server for questions about this repository’s structure, relationships, and dependencies when the server is available. The graph in `graphify-out/graph.json` is a local snapshot. Verify relevant files in the working tree before editing or relying on graph results about current behavior. If the local server is unavailable or misses relevant code, use the working tree directly.
