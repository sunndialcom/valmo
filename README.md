# Valmo Browser Extension

A Chrome Manifest V3 extension built with [WXT](https://wxt.dev/) and TypeScript that streamlines daily warehouse and hub operations on Valmo Console (`console.valmo.in`) and embedded Valmo Metabase reports (`valmo-metabase.meeshogcp.in`).

## Features

- **DRS Closure — Batch RVP Label Printing:** Adds a **Print All RVP Labels** action on DRS Closure. Fetches the selected field executive's full RVP consignment set via Valmo's authenticated same-origin riders and closure APIs, renders compliant Code-128 and DataMatrix labels with `bwip-js`, and opens a single combined multi-page print dialog.
- **Inbound Trips — One-Click Dispatch:** Adds a dispatch workflow on Inbound Trips using Valmo's authenticated trip APIs, opening the resulting dispatch view cleanly while surfacing inline toast feedback on failure.
- **Inventory Exceptions — Scanner Focus Management:** Keeps the barcode scanner input armed during exception scanning while yielding cleanly when the operator interacts with Scan Type controls or non-scan inputs.
- **Metabase & Console — Clickable Waybill Tracking Bridge:** Enhances `VL...` waybill cells inside embedded Metabase Inventory and RTO tables (`valmo-metabase.meeshogcp.in/embed/question/*`) so clicking or pressing Enter opens Valmo Console's native waybill tracking modal without leaving the table or losing filters, sort order, pagination, or scroll position, and restores focus to the originating cell on close.

## Permissions & Security Boundary

- **Host permissions:** `https://console.valmo.in/*` and `https://valmo-metabase.meeshogcp.in/*` (declared in [`wxt.config.ts`](wxt.config.ts)).
- **Extension permissions:** `scripting` only.
- **Cross-origin isolation:** The Metabase content script never calls `console.valmo.in` APIs directly; it communicates with the parent Console frame via origin-verified `postMessage` events.
- **Data handling:** Shipment, rider, and label payloads remain transient in memory for the active operation. Structured `pino` logs record only safe stage/reason metadata and never emit waybills, rider names, addresses, cookies, or auth tokens.

## Requirements

- Node.js 22+
- `pnpm`
- Chromium / Chrome for local loading and Playwright E2E tests

## Quick Start

Install dependencies:

```sh
pnpm install
```

Run in development mode or produce a production build:

```sh
pnpm dev
pnpm build
pnpm zip
```

`pnpm build` outputs the unpacked MV3 extension to `.output/chrome-mv3`. To load it locally, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `.output/chrome-mv3`.

## Validation

```sh
pnpm test
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run build
```

- **Unit tests (`pnpm test`):** Offline Vitest suite covering domain models, repository Zod schemas, label rendering services, and JSDOM views.
- **E2E tests:** Playwright specs under `tests/e2e/entrypoints/` test extension content-script behavior in Chromium.

## Architecture

The codebase follows a vertical-sliced, dependency-inverted layout under `src/`:

```text
src/
├── entrypoints/    # WXT content-script entrypoints (console.content.ts, metabase.content.ts)
├── models/         # Value objects, Zod boundary schemas, and discriminated Result types
├── ports/          # Port interfaces for APIs, bridges, and schedulers
├── repositories/   # Same-origin authenticated fetch adapters
├── services/       # Pure business logic and label rendering
└── views/          # DOM observers, event handlers, and scoped UI components
```

Design blueprints live in `plans/`:

- [`plans/clickable-waybill-tracking-blueprint.md`](plans/clickable-waybill-tracking-blueprint.md)
- [`plans/exceptions-scan-focus-blueprint.md`](plans/exceptions-scan-focus-blueprint.md)
- [`plans/tracking-print-label-blueprint.md`](plans/tracking-print-label-blueprint.md)
- [`plans/ota-extension-install-forcelist-blueprint.md`](plans/ota-extension-install-forcelist-blueprint.md)

## OTA Distribution & Automated Releases

This repository distributes signed `.crx` packages and an Omaha v2.0 `update.xml` via public GitHub Releases so managed Chrome browsers stay up to date automatically through `ExtensionInstallForcelist`.

### Release & Build Pipeline

- **[`.github/workflows/tag-release.yaml`](.github/workflows/tag-release.yaml):** Runs on pushes to `main` (ignoring `chore: release` commits), invokes `aurumorcom/.github`'s `tag-release.yaml` to compute the next semantic version, updates [`package.json`](package.json) and [`bumpversion.toml`](bumpversion.toml) via `bump-my-version`, updates [`CHANGELOG.md`](CHANGELOG.md), pushes the tag, creates the GitHub Release, and chains `build.yaml`.
- **[`.github/workflows/build.yaml`](.github/workflows/build.yaml):** Runs `pnpm test`, `typecheck`, `lint`, `format:check`, and `wxt build` (embedding `manifest.update_url` from [`wxt.config.ts`](wxt.config.ts)), packages `valmo-<version>.zip`, packs `valmo-<version>.crx` and `update.xml` with `crx3`, verifies the `Cr24` v3 binary header and XML metadata, uploads workflow artifacts, and attaches the assets to the GitHub Release.

### Repository Secrets

| Secret | Purpose |
| --- | --- |
| `CRX_PRIVATE_KEY` | RSA-2048 PEM private key used to sign every `.crx` release so the Chrome Extension ID remains constant across updates. |
| `GEMINI_API_KEY` | Used by `tag-release.yaml` for automated semantic version analysis and `CHANGELOG.md` generation. |

### Chrome Enterprise Policy (`ExtensionInstallForcelist`)

- **Extension ID:** `licadmalkgppeoldbphlfkpddcmjhjhc`
- **Update Manifest URL:** `https://github.com/sunndialcom/valmo/releases/latest/download/update.xml`

Configure Chrome's `ExtensionInstallForcelist` policy with:

```text
licadmalkgppeoldbphlfkpddcmjhjhc;https://github.com/sunndialcom/valmo/releases/latest/download/update.xml
```

Windows Registry example (`.reg`):

```reg
Windows Registry Editor Version 5.00

[HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist]
"1"="licadmalkgppeoldbphlfkpddcmjhjhc;https://github.com/sunndialcom/valmo/releases/latest/download/update.xml"
```
