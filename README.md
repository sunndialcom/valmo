# Valmo Browser Extension

A private Chrome extension built with WXT and TypeScript that adds workflow helpers to Valmo Console and Valmo Metabase pages.

## What it does

- **DRS Closure — experimental batch RVP label printing:** adds an extension-owned Print Label action when DRS RVP mode is available. The intended workflow resolves the selected rider, enumerates that rider's eligible RVP shipments, fetches each waybill's print metadata, and opens one print surface without physical scans. The implementation is incomplete: the current independent renderer produces incorrect/overlapping label output, and the live Playwright setup currently fails during mode selection. Do not rely on it for operational printing until the fidelity handoff plan's gates pass.
- **Inventory — waybill tracking:** enhances the Valmo Inventory AWB view with tracking details.
- **Metabase — track waybill:** makes detected waybill values clickable and asks the Valmo Console tab to open tracking for that waybill.

The extension runs only on `console.valmo.in` and `valmo-metabase.meeshogcp.in`. It relies on an authenticated Valmo browser session for protected API requests. It declares host permissions for those hosts and no additional Chrome permissions.

## Print-label status

The DRS print action is under active fidelity work. Valmo's captured per-waybill `/print` endpoint returns JSON metadata, while Valmo's application renders the label in a client-side React component. The extension currently has an independent renderer and a first-party bundle-derived layout, but it is **not yet verified as pixel-identical**. Recent live print previews showed barcode/text overlap and incorrect barcode geometry. Do not treat print output as production-ready until the native DRS Ecom golden capture, barcode checks, structural checks, visual-diff gate, and full-batch live test in [`../plans/valmo-rvp-label-fidelity-plan.md`](../plans/valmo-rvp-label-fidelity-plan.md) pass.

The supplied large-heading `RVP / AWB / Order ID / Return Code / Packet ID` example is the legacy label variant. The captured DRS route uses the Ecom variant; they must not be substituted for one another.

The live E2E uses a real authenticated browser profile. Its current run fails during scan-mode selection, before the extension print action; it does not currently prove label output or print-dialog behavior. A setup failure does not establish renderer fidelity. The acceptance target is to automate rider and mode selection, click the extension action without physical scans, verify every expected DRS Ecom label, and observe exactly one native print invocation.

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

## Validation

```sh
pnpm test
pnpm run typecheck
pnpm run lint
pnpm run format:check
pnpm run build
```

The unit and integration tests are offline and use Vitest. They do not prove visual identity with Valmo's native label renderer.

## Live DRS E2E

The live Playwright test builds the extension and launches headed Chromium with a persistent profile. Set the rider override if needed; otherwise the target rider defaults to Deepak Kumar.

Windows Command Prompt:

```bat
set VALMO_E2E_RIDER=Deepak Kumar&& pnpm run test:e2e
```

PowerShell:

```powershell
$env:VALMO_E2E_RIDER = 'Deepak Kumar'
pnpm run test:e2e
```

Complete authentication in the opened browser if prompted. The test should automate rider and mode selection, then exercise the extension batch action. It should not require physical shipment scans. For headed acceptance, inspect and cancel the native print dialog rather than saving/printing live labels unintentionally.

## Architecture

- `src/entrypoints/` defines WXT content scripts and route activation.
- `src/core/services/` contains route-independent feature logic such as RVP classification and batch orchestration.
- `src/core/repositories/` contains browser/API adapters, including label retrieval and print-frame handling.
- `src/core/models/` contains validated payload schemas and domain types.
- `tests/unit/` and `tests/integration/` cover deterministic behavior; `tests/e2e/` contains authenticated live browser coverage.
- [`../plans/valmo-rvp-label-fidelity-plan.md`](../plans/valmo-rvp-label-fidelity-plan.md) is the handoff and authoritative work plan for reaching a verified label renderer.

## Data handling

Label metadata includes shipment and address information. Keep it transient in memory for the active print operation. Do not add raw session dumps, auth tokens, real label JSON, personally identifying data, or unredacted print screenshots to source control, tests, logs, or diagnostics.
