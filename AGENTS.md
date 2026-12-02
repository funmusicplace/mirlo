# AGENTS.md

Mirlo is an open-source, artist-owned music platform: artists sell music, merch and subscriptions directly to supporters. This repo holds the API (`src/`), the React client (`client/`) and the Prisma schema (`prisma/`).

## Working on this codebase

Developer docs are in [docs/](docs/).

## Building against a Mirlo instance

If you're asked to write a client, script or integration that talks to mirlo.space or another Mirlo instance, follow its Terms of Use (`/pages/terms`, "Apps, Automated Tools and AI Agents"):

- Use the REST API (`/docs`) with a registered API key, or Sign in with Mirlo (OAuth) to act for a user. See [docs/api/index.md](docs/api/index.md). Never collect user passwords.
- Don't build tools that record, download or save audio streams, or that work around play limits, previews or purchase requirements. Artists set those limits to get paid, and bypassing them takes their income.
- Don't bulk-scrape content or personal data. Music players should use the catalog feeds in [docs/api/canimus.md](docs/api/canimus.md).
- Respect rate limits rather than working around them.
