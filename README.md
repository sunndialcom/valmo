# Valmo Browser Extension

A private Chrome extension built with WXT and TypeScript that adds workflow helpers to Valmo Console and Valmo Metabase pages.

## What it does

- **DRS Closure — native-rendered batch RVP label printing (experimental):** adds Print All RVP Labels beside Re-sync Data. It fetches the selected FE's full RVP consignment lists through Valmo's authenticated same-origin riders and closure APIs (not the paginated table), then uses Valmo's scan input and native per-shipment Print Label action. The page-world bridge captures Valmo-rendered documents and requests one combined multi-page print dialog. Live capture, fidelity, and full-batch behavior still require controlled acceptance testing; do not use operationally until that passes.
- **Inventory — waybill tracking:** enhances the Valmo Inventory AWB view with tracking details.
- **Metabase — track waybill:** makes detected waybill values clickable and asks the Valmo Console tab to open tracking for that waybill.

The extension runs on `console.valmo.in` and `valmo-metabase.meeshogcp.in`. It relies on the authenticated Valmo browser session and declares host permissions for those hosts without additional Chrome permissions.

## Print-label status

The batch feature is experimental and not production-ready. It uses the Valmo riders endpoint and selected FE closure endpoint to enumerate the full RVP set, validating the response at runtime. Scans and label rendering are still performed through Valmo's page UI; API calls are used only for rider and shipment enumeration. The selected FE is read from the scoped native picker and must resolve to exactly one rider directory entry. Bridge readiness is retried independently from RVP mode setup. It fails closed when API data, scan acceptance, native label capture, or print handoff cannot be verified. A failure after accepted scans leaves those scans in Valmo; there is no rollback, and a partial batch must never be printed.

The acceptance target is one print dialog containing exactly one Valmo-rendered label page per shipment, in batch order, with no missing or duplicate labels. Valmo does not group individual print actions into one job; the extension captures each native-rendered print document and composes those documents into one multi-page job. It must never recreate label content or request label data from the print endpoint. Validate capture timing, styles/resources, page count, and ordering in a controlled live run.

Batch errors currently appear in an accessible inline status beside the extension button. The requested Valmo-native toast integration is not implemented; the extension does not inject a fake toast or call private React internals. Failure statuses preserve the underlying reason and disclose when scans were already accepted.

## Requirements

- Node.js compatible with the installed WXT/Vite toolchain
- pnpm
- Chrome/Chromium for building and testing
- An authenticated Valmo Console browser session for live E2E

## Install

From this directory:

```sh
pnpm install
```

## Develop and build

```sh
pnpm dev
pnpm build
pnpm zip
```

`pnpm dev` starts WXT development mode. `pnpm build` creates the unpacked Chrome extension under `.output/chrome-mv3`. `pnpm zip` packages the production extension.

For local installation, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `.output/chrome-mv3` after building.

## OTA Distribution (`ExtensionInstallForcelist`) & Releases

Releases are automated via [`.github/workflows/tag-release.yaml`](.github/workflows/tag-release.yaml) and [`.github/workflows/build.yaml`](.github/workflows/build.yaml):

1. Pushing to `main` triggers `tag-release.yaml`, which runs `aurumorcom/.github`'s `tag-release.yaml`, bumps [`package.json`](package.json) and [`bumpversion.toml`](bumpversion.toml) via `bump-my-version`, updates [`CHANGELOG.md`](CHANGELOG.md), pushes the semver tag, and creates a GitHub Release.
2. `build.yaml` runs `pnpm test`, `typecheck`, `lint`, `format:check`, and `wxt build` (embedding `manifest.update_url` in [`wxt.config.ts`](wxt.config.ts)), then packs `valmo-<version>.crx`, `valmo.crx`, and `update.xml` with `crx3` and attaches them to the GitHub Release.

### Required GitHub Secrets

- `CRX_PRIVATE_KEY`: RSA-2048 private key PEM used to sign every `.crx` release so the Chrome Extension ID remains constant across updates. Generate once locally:

  ```sh
  openssl genrsa -out valmo-crx.pem 2048
  ```

- `GEMINI_API_KEY`: Used by `tag-release.yaml` for automated semantic version and changelog generation.

### Chrome Enterprise Policy (`ExtensionInstallForcelist`)

Derive the 32-character Extension ID from your `update.xml` (`appid` attribute) or from the first `.crx` build, then configure Chrome's `ExtensionInstallForcelist` policy with:

```text
<EXTENSION_ID>;https://github.com/sunndialcom/valmo/releases/latest/download/update.xml
```

Windows Registry example (`.reg`):

```reg
Windows Registry Editor Version 5.00

[HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist]
"1"="<EXTENSION_ID>;https://github.com/sunndialcom/valmo/releases/latest/download/update.xml"
```

## Validation

```sh
pnpm test
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run build
```

The unit tests are offline and use Vitest. They do not prove that the live Valmo closure API, scan workflow, print-frame capture, or combined document behaves correctly. Verify page count and shipment order in a controlled live acceptance test.

## Live validation

The obsolete live Playwright test was removed. Start controlled manual validation by checking scanner detection without entering a shipment code. Batch printing requires one visible, editable scanner beside the selected RVP mode. On a hardware-only scanner, use Valmo's native scanner and each packet's **Print Label** action; the extension does not interact with the hidden scanner input.

The extension submits packet identifiers only. Confirmed packet counts refer to observed native packet cards, not inbound waybill scans. Label fidelity, order, and combined print preview still require separate manual verification.

## Architecture

- `src/entrypoints/` defines WXT entrypoints; `src/features/print-label/` contains the native batch-print vertical slice.
- [`plans/rvp-native-batch-print-blueprint.md`](plans/rvp-native-batch-print-blueprint.md) documents the implementation decisions and acceptance gates.

## Data handling

Shipment and label data are sensitive. Keep API responses and rendered label documents transient in memory for the active print operation. Pino events must contain only stage, safe reason, counts, and status codes—never rider names, waybills, packet IDs, addresses, response bodies, cookies, or auth tokens. Do not add raw session dumps, real label JSON, or unredacted print screenshots to source control, tests, logs, or diagnostics.
