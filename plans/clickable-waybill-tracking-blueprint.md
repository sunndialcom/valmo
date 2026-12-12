# Clickable waybill tracking — Inventory and RTO

Clicking a waybill number in Inventory → Waybill or RTO → Waybill opens its tracking history over the current page. Closing returns focus to the list without losing filters, sort, or scroll position. No copy-paste, new tab, or route change. This is an implementation blueprint, not an extension change.

## Rule Compliance & Pattern Alignment

Follow [TypeScript agent rules](../AGENTS.md:3), including strict input narrowing, dependency injection, and small single-purpose functions. Mirror the existing POD layout: keep a domain-named tracking module in each of the models, ports, repositories, services and views layers. Do not introduce a new features directory. Follow [project scripts](../package.json:7) and the WXT lifecycle pattern in [`console.content.ts`](../src/entrypoints/console.content.ts:18). Use separate content scripts so the POD print path is not touched. No main-world hooks, vendor bundle rewrites, new dependencies or permissions.

The supplied RTO screenshot shows a Metabase report with a linked Waybill No column; the tracking screenshot shows a wide dialog with a waybill heading, copy and close controls, and a scrollable event timeline. [Report IDs](../../unofficial-valmo/src/unofficial_valmo/modules/console/metabase/constants.py:34) map 1953 to Inventory and 2008 to Pending RTO. The [recorded tracking request](../../unofficial-valmo/automatiq_sessions/clickable_waybill/workspace/session_dump/requests/295_GET_console.valmo.in/transaction.json:5) returned 200. Its [response](../../unofficial-valmo/automatiq_sessions/clickable_waybill/workspace/session_dump/requests/295_GET_console.valmo.in/res_body.jsonl:1) has a status envelope and event array, unlike the existing [Python schema](../../unofficial-valmo/src/unofficial_valmo/modules/console/schemas.py:634). No stable native opener was established. Use an extension-owned dialog; the first release does not reproduce native accordions, event expansion, or POD actions.

## Complete File & Directory Structure

Numbered ASCII tree leaves resolve to linked files in the next section. All are new. No existing extension files are modified or deleted.

```text
valmo/
|-- src/
|   |-- entrypoints/
|   |   |-- (+) 1
|   |   `-- (+) 2
|   |-- models/tracking/
|   |   `-- (+) 3
|   |-- ports/tracking/
|   |   `-- (+) 13
|   |-- repositories/tracking/
|   |   `-- (+) 5
|   |-- services/tracking/
|   |   `-- (+) 6
|   `-- views/tracking/
|       |-- (+) 4
|       |-- (+) 7
|       |-- (+) 8
|       `-- (+) 14
`-- tests/
    |-- unit/
    |   |-- models/tracking/ (+) 9
    |   |-- repositories/tracking/ (+) 10
    |   |-- views/tracking/ (+) 11
    |   `-- services/tracking/ (+) 15
    `-- e2e/entrypoints/
        `-- (+) 12
```

## System-Wide Impact Analysis

- Enable only the Inventory AWB and RTO Waybill Console routes; normalize trailing slash and ignore query/hash. RTO Manifest, Eligible, and Upload, other Inventory tabs, global search, sorting, refresh, downloads, and modified link clicks retain existing behavior. Reports still supply the row data and load independently.
- Scope the frame-side script to the existing Metabase origin and question embeds. Verify both signed-in report DOMs before finalizing selectors; evidence identifies report IDs but does not establish current heading markup, table roles, or link structure. If the report or column cannot be verified, do not intercept anything.
- Read tracking through the existing same-origin Console endpoint with the current session. Verify whether cookies suffice or the supported Console request needs application-managed auth. Reuse an existing extension auth boundary if required; never obtain credentials from the capture, pass them into the frame, or build a new login flow. A reproducible authorized lookup is a release gate.
- No report queries, tracking writes, database migrations, background service, persistence, or cache. The console never returns tracking data to Metabase. No changes to Python SDK or the native tracking page.

## File-by-File Logical Blueprint

1. [`tracking.content.ts`](../src/entrypoints/tracking.content.ts) — Export only the default WXT definition. As the top-frame composition root, inject document, window, bound fetch, scheduler, presenter, and clipboard. Register only connected iframe elements with the expected origin and embed path, scoped to the recognized report and active route. Revalidate for every incoming event. Use WXT route change/invalidation and scoped iframe observation. Reset registrations on load, removal and source change; close and abort if the selected frame is lost or the route leaves scope. Import dialog-scoped CSS here. Dispose listeners and observers once.
2. [`tracking-metabase.content.ts`](../src/entrypoints/tracking-metabase.content.ts) — Export only the default WXT definition for question embeds, including subframes. Skip standalone pages. Wait for a valid Console parent handshake and expected visible report identity before intercepting. Send only the waybill, session identifier and opener identifier. Restore focus to the same connected control, then a current matching control if replaced. Unbind and restore original behavior on disable or invalidation.
3. [`tracking.ts`](../src/models/tracking/tracking.ts) — Export immutable waybill, report, activation, bridge message, timeline row and lookup result types plus pure parsers from unknown. Waybill is a trimmed ASCII alphanumeric identifier, with interior hyphens allowed, 1–64 characters; preserve case and leading zeros, reject placeholders. Two report discriminants: Inventory and pending RTO. Messages have a tracking namespace, version and exact payload shape: child hello has no extra fields; parent enable carries report and session; parent disable carries session; child activate carries session, waybill and bounded opener identifier; parent restore carries the session and opener identifier. Reject malformed or unknown messages. Timeline row holds finite epoch milliseconds, event label and nullable location and user display strings. Result variants: ready with readonly rows, not found, unauthorized, timed out, unavailable, invalid response, and cancelled.
4. [`report-activation.ts`](../src/views/tracking/report-activation.ts) — Export pathname-string to report-or-null mapping and a binding operation accepting document, report and activation callback and returning a disposer. Require the verified report and semantic Waybill No, Waybill Number or AWB header in the matching table. Prefer native waybill links; add a native button with the same visible identifier and an accessible tracking label only to verified plain-text waybill cells. Use delegated activation; observe only the relevant table subtree if plain-text controls must be refreshed. Ignore headers, copy controls, invalid IDs, default-prevented, non-primary and modified gestures. Prevent native navigation only for claimed activations. Keep focus bookkeeping bounded to the current opener; clean up owned controls and handle recycled rows.
5. [`tracking.ts`](../src/repositories/tracking/tracking.ts) — Export a reader factory accepting fetch, Console origin and deadline scheduler; the reader takes a validated waybill and abort signal and returns a promise of lookup result. Build the known same-origin tracking URL with one encoded identifier segment, same-origin credentials and no redirects. Use a 12-second deadline; release timer and abort resources on every outcome. Map HTTP or envelope 401/403 to unauthorized, 404 to not found and other non-success responses or network errors to unavailable. Validate the envelope and tracking array before projection. Map valid event times and event labels, event-data location name and user display name; missing ancillary values stay null. Keep duplicate events, sort newest first, preserve input order for ties. An empty array is a valid empty history; missing array, malformed JSON or a nonempty array without valid events is invalid response. Never log identifiers or payloads or keep raw contact and event details.
6. [`tracking.ts`](../src/services/tracking/tracking.ts) — Export a controller factory accepting reader and presenter ports. Return open with activation and focus-restoration callback, plus argumentless close and dispose operations. Internal states: closed, loading, ready, failed. On open render heading and loading immediately; ignore duplicate in-flight selection, cancel when a different waybill supersedes it, and gate results by generation even when abort is ignored. Allow explicit retry for timeout, unavailable and invalid response only. User close aborts and restores focus; route teardown aborts without contacting a stale frame. Cancelled work never renders an error and promises settle without unhandled rejections.
7. [`tracking.ts`](../src/views/tracking/tracking.ts) — Export a presenter factory accepting document, injected clipboard writer and dismiss/retry callbacks, returning typed state-render and dispose operations. Use one named native modal dialog with initial close-button focus and Escape/close handling. Show waybill heading, copy with feedback, and responsive event table for Date, Time, Event, Location and User. Verify browser locale/timezone parity with Console; use a fixed test timezone. Show a dash for absent location/user. Distinguish empty, missing waybill, expired/denied, timeout and other read errors. Announce status without shifting focus on data arrival. Render remote strings as text. If clipboard write fails, show nonblocking feedback and keep the waybill selectable. Do not disturb source scroll or filters.
8. [`tracking.css`](../src/views/tracking/tracking.css) — No exports. Scope shell, backdrop, focus and responsive table styles to the owned root. Match the reference wide inset and independently scrolling history while keeping close reachable on narrow and zoomed viewports. No vendor layout overrides.
9. [`tracking.test.ts`](../tests/unit/models/tracking/tracking.test.ts) — No exports. Use table-driven synthetic inputs for exact messages, type and version rejection, whitespace, leading zeros, oversize and invalid IDs.
10. [`tracking.test.ts`](../tests/unit/repositories/tracking/tracking.test.ts) — No exports. Inject fake fetch and scheduler; assert request URL, credentials, one read per lookup, status mapping, timeout and abort cleanup, sorting, duplicates and minimal projection.
11. [`tracking.test.ts`](../tests/unit/views/tracking/tracking.test.ts) — No exports. Use synthetic DOM and clipboard. Cover route and report scoping, activation rules, updated rows, dispose/reinit and safe rendering. Test actual modal focus in Chromium.
12. [`tracking.content.spec.ts`](../tests/e2e/entrypoints/tracking.content.spec.ts) — No exports. Follow the existing [extension browser harness](../tests/e2e/entrypoints/console.content.spec.ts), supplying synthetic Console and Metabase pages and mocked tracking responses. No live requests in CI.
13. [`tracking.ts`](../src/ports/tracking/tracking.ts) — Type-only contracts. Depend on tracking models, never adapters. Reader takes validated waybill and abort signal, returning a promise of lookup result. Scheduler takes a zero-argument callback and delay in milliseconds, returning a zero-argument cancel callback. Presenter takes the discriminated dialog state and returns nothing; disposal returns nothing. Clipboard writer takes a waybill string and returns a promise with no value. Dialog state is closed, loading with waybill, ready with waybill and rows, or failed with waybill and a non-cancelled failure classification. These ports let tests inject fakes without patching internals.
14. [`tracking-css.d.ts`](../src/views/tracking/tracking-css.d.ts) — Type declaration only. Mirror the existing POD stylesheet declaration pattern for the dialog style side-effect import; no runtime API.
15. [`tracking.test.ts`](../tests/unit/services/tracking/tracking.test.ts) — No exports. Use a deferred read fake and presenter fake. Verify loading/result transitions, duplicate and superseding activations, retries, cancellation, stale resolution, disposal and focus-restoration rules.

### Cross-frame lifecycle

1. Allow both startup orders: child hello when ready; parent enable on discovery or reload. Use exact target origins. Child checks immediate parent window and expected Console origin. Parent checks Metabase origin, source-window equality to a currently registered connected iframe, active route and mapped report, and current session. Session identifiers correlate registrations and reject stale work; they never replace source validation.
2. Disable still-connected old sessions on route or report changes. Child honors disable only for its current session. Ignore stale, detached, sibling and mismatched frame messages. The child never receives tracking data or credentials.
3. On close, focus the registered iframe and request inner focus restoration. If no longer connected, focus a known current list control when available. Do not navigate to restore focus.

## Refactoring Plan

The existing [Console script](../src/entrypoints/console.content.ts:18) wires POD print only. Leave it and its regression tests unchanged. Wire the two tracking entrypoints independently. Keep value types and pure validation in models, adapter contracts in ports, HTTP in repositories, request state in services, and browser DOM in views. Only the composition root imports the concrete repository and service together. Both host permissions already appear in [`wxt.config.ts`](../wxt.config.ts:16); verify generated manifest match patterns and subframe settings, with no permission expansion.

## Comprehensive Testing Plan (MANDATORY)

- **Unit:** Cases in files 9–11 and 15, including wrong/missing waybill column, adjacent misleading value, misidentified report, ordinary/modified/default-prevented input, sorting and re-render, duplicate activation, second selection while first request is resolving, stale read even when cancellation is ignored, timeout versus dismissal, failed retry then success, and no stale timeline while loading.
- **Integration:** In file 12 use two distinct origins and both source routes. Click a row, then use keyboard on a row after list refresh. Assert one matching lookup, selected heading and history, same URL, no new tab, unchanged filters and scroll, and focus restoration after close/Escape. Verify unregistered frames and invalid sessions do not activate, nonmatching embeds preserve behavior, and route changes or frame replacement abort pending reads. Run the existing POD suite unchanged.
- **Edge cases:** Test 401/403/404, transport and envelope errors, malformed JSON, missing/empty histories, partial user/location data, duplicate events, timeout, clipboard rejection and narrow viewport. Assert sensitive response fields do not enter DOM, bridge or fixtures. Check accessible name, live announcements, visible focus and reachable close controls at zoom.
- **Release gate:** Verify report selectors and session auth in an ordinary signed-in Console session on both target routes and an out-of-scope RTO tab. Validate modal timeline and position restoration against the reference. Run the [project format check, lint, typecheck, Vitest and build scripts](../package.json:7) plus Chromium Playwright. Distinguish signed-in checks from synthetic coverage in the handoff.

## Assets & Environment

No new credentials, environment variables, dependencies, assets or permissions. AutomatiQ capture is local evidence only; tests use separately authored synthetic fixtures, and the extension never reads capture artifacts.

## Mermaid Diagrams

```mermaid
flowchart TD
  A[Activate waybill in verified report] --> B[Send selection to Console]
  B --> C{Frame route and session current}
  C -- No --> D[Ignore selection]
  C -- Yes --> E[Open dialog and request tracking]
  E --> F{Selection still current}
  F -- No --> G[Discard result]
  F -- Yes --> H[Show history empty state or error]
  H --> I[Close and restore focus]
```

## Coding-Agent Checklist

- [ ] Verify both signed-in report DOMs and the tracking auth contract.
- [ ] Implement the typed bridge and scoped row activation.
- [ ] Implement the tracking reader, cancel-safe controller and accessible dialog.
- [ ] Write all unit and cross-origin browser tests described above.
- [ ] Pass format, lint, typecheck, Vitest, build, Playwright and signed-in smoke checks.
