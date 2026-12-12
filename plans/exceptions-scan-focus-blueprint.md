# Restore continuous Scan Waybill focus on Inventory Exceptions

**Outcome:** Opening Inventory Exceptions never moves focus. Focus **Scan Waybill** once and submit the first scan normally; from then on, scan the next parcel as soon as the console is ready, without clicking again. Deliberately moving away ends the scan session. The extension does not take focus from another control or a dialog.

## Rule Compliance & Pattern Alignment

- Follow the extension's [TypeScript rules](../AGENTS.md:3): strict types, explicit return types, guard clauses, small functions, named constants, and TSDoc for the public controller. Apply the repository's [ESLint](../eslint.config.mjs) and [Prettier](../.prettierrc) settings. Use the established [WXT composition root](../src/entrypoints/console.content.ts:18), DOM view modules, Vitest/jsdom, and persistent Chromium extension testing.
- The operator reports the website used to autofocus before a site update. The [capture](../../unofficial-valmo/automatiq_sessions/losing_cursor/workspace/session_dump/timeline.json:4257) confirms this is Inventory Exceptions, not POD/DRS Closure: native scan requests and Enter events are followed by clicks on the same scan control. Both recorded requests returned HTTP 419; the capture does not show an active-element trace or prove what caused focus loss, or how a successful scan behaves. Do not infer a React remount or assume 419 means any particular session state.
- Baseline before coding: compare extension off and on with an authenticated, authorized test workflow. Record only focus target categories, scanner-node identity, empty/nonempty state, visible/disabled/read-only state, modal state, and submission/settlement times. Observe initial mount, success, rejection and the first subsequent keystroke. Determine whether the host blurs synchronously, disables/re-enables, replaces the node, or intentionally moves focus elsewhere. Use observations to build the browser fixture; keep capture bodies, real waybills and headers out of the extension and test suite.

## Complete File & Directory Structure

Projected tree in Valmo (ASCII branches, clickable leaves):

- src/
  - entrypoints/
    - |-- (M) [`console.content.ts`](../src/entrypoints/console.content.ts)
  - views/inventory/
    - |-- (+) [`exceptions.ts`](../src/views/inventory/exceptions.ts)
- tests/
  - unit/views/inventory/
    - |-- (+) [`exceptions.test.ts`](../tests/unit/views/inventory/exceptions.test.ts)
  - e2e/entrypoints/
    - |-- (+) [`exceptions.spec.ts`](../tests/e2e/entrypoints/exceptions.spec.ts)

No deletions. This plan is documentation only; the files marked above are implementation handoff targets.

## System-Wide Impact Analysis

| Surface | Impact |
| --- | --- |
| Inventory Exceptions | Leave initial focus untouched. Once the focused scanner receives a nonempty Enter-terminated scan, recover involuntary focus loss when the host is ready. Never change field contents or selection, synthesize input, replay characters, or submit. |
| Console route lifecycle | Attach on direct visits or SPA entry without moving focus. Stop on route exit and extension invalidation; re-entry starts inactive until a new scan. Query or hash changes on the same screen do not reset scan intent. |
| DRS Closure / printing | Preserve existing print and identity wiring; its similarly labeled scan field is not a target. Existing browser and unit regressions must pass unchanged. |
| APIs, auth, storage | No new calls, retries, auth handling, settings, database work, or persistence. Native console owns scan processing and errors. An input that is not ready cannot be made ready by focusing it. |
| Accessibility | Preserve native tab order, focus ring, viewport position, modal focus, and deliberate keyboard or pointer navigation. No global interception of scanner characters. |

## File-by-File Logical Blueprint

### (M) [`console.content.ts`](../src/entrypoints/console.content.ts:18)

- **Purpose and dependencies:** Import the Exceptions view factory and instantiate it with the same document as the existing print view. Preserve the console origin match, isolated content-script world, run timing, and the existing default WXT export and print composition.
- **Contract:** No new entrypoint exports; WXT main still accepts its content-script context and returns void. Add an independent listener to call scan refresh on the existing WXT location-change event, and a separate invalidation callback for scan disposal. Factory performs initial refresh; do not schedule another initial refresh. Disposal must not stop the print view.
- **Edge cases:** Direct load, route replacement prior to DOM mount, repeated events and content-script teardown. Do not change extension permissions or add a page-world script.

### (+) [`exceptions.ts`](../src/views/inventory/exceptions.ts)

- **Purpose:** Own a single route-scoped DOM focus lifecycle. **Dependencies:** Inject a Document. Use its associated Window for observer/timing and document focus/visibility. No imports from DRS, transport, or domain layers.
- **Public contract at planned module entry:** [`createExceptionsScanFocus()`](../src/views/inventory/exceptions.ts:1) accepts a Document and returns a readonly controller with refresh and dispose callbacks, each taking no arguments and returning void. No public mutable state. A document without an associated Window returns an inert controller.
- **Private state:** Lifecycle is outside route, active route, or permanently disposed. Active route starts waiting for first scan and becomes armed only when the focused native scanner receives qualifying Enter. It holds the last reconciled scanner (optional HTML input), optional active MutationObserver, one pending reconciliation handle (optional number), and route-local listener teardown. Store no barcode content. Only the active route holds DOM references or listeners.
- **Route gate:** Compare the live pathname with the exact Exceptions pathname, optionally with one trailing slash. Ignore search and fragment; reject siblings and prefix matches. On first entry, attach route listeners without moving focus or starting recovery. A same-route refresh may reconcile when armed but never resets intent or duplicates listeners. On exit, disconnect, cancel queued work, remove all listeners and drop state. Dispose performs the same cleanup and prevents subsequent refreshes. Every callback rechecks the live pathname and active-session identity before acting.
- **Resolver:** Match exactly one connected text input with the captured ID documented in the [timeline](../../unofficial-valmo/automatiq_sessions/losing_cursor/workspace/session_dump/timeline.json:4670). An input with the right placeholder but no exact ID is not a match. Missing or duplicate matches fail closed and may recover on the next relevant mutation. Re-read the live node rather than caching it across a submission. Require visible/rendered, enabled including inherited form disablement, writable, and no hidden, inert, or accessibility-hidden ancestor. Do not focus from a background or unfocused document or while a native/modal-role dialog is open and visible. Use browser layout checks in Chromium; in jsdom explicitly model the relevant browser capability results.
- **Arm on first scan:** In a passive capture listener, recognize plain, non-repeating, non-composing Enter from the current eligible scanner while it is the active element and contains non-whitespace input. Observe it before the native handler can blur or replace the node. Do not save its value. This event arms recovery and starts observation; the host still owns whether the scan is accepted. A click, keyboard focus, typing without the suffix, empty Enter, Enter in another control, and delayed mount do not arm. Manual entry followed by Enter uses the same native path; no timing heuristic distinguishes it from the keyboard-wedge scanner.
- **Reconciliation:** Read focus after the host event/default behavior has run. If the scanner is already active or another connected control owns focus, do nothing. Only while armed, with an eligible field and neutral document focus (body/document root), focus the field without scrolling. Remember the latest candidate for detecting removal and recognizing scanner focus-out; do not spin if focus does not take.
- **Recovery triggers:** Coalesce bursts into at most one zero-delay window task so recovery runs after the native handler/default behavior. While armed, schedule on qualifying Enter, scanner focus-out, relevant DOM changes, foreground window focus, and visibility becoming visible. Observe child-list changes and bounded attribute names affecting identity or eligibility (ID, type, disabled, readonly, hidden, inert, ARIA hidden/modal, role, open, class, style). Use a document-root subtree during the scan session to survive host panel replacement; filter changes to scanner discovery, scanner ancestors, active control removal, or blocker appearance/disappearance. A disable/re-enable, remount, passive modal dismissal or later blur must re-trigger discovery without another scan. No interval, focus loop or network hook. Measure delay from host readiness to restored focus in Chromium.
- **Intentional focus release:** Tab/Shift+Tab from the scanner (or while neutral), pointer-down outside the scanner, or focus landing on a non-scanner interactive control outside a host modal returns to waiting for first scan. Cancel pending work and disconnect the observer on release. Refocusing alone does not re-arm; the next qualifying Enter does. Treat passive host modal focus as a temporary blocker, not a release, and recover after passive dismissal only if still armed and focus is neutral. Deliberate pointer/Tab navigation still wins. Deferred callbacks must recheck intent. Never prevent default, stop propagation, or blur on exit.
- **Host readiness boundary:** If the host disables the scanner for a request or retains a prior value, do not force enable or clear it. If the baseline shows a visibly enabled field still retains and appends to the previous submitted value after losing focus, verify a native ready signal before claiming continuous scanning; defer recovery to that signal if it is exposed. If the host does not expose a usable ready state, report it as a separate host workflow limitation. Focus-only recovery does not buffer scans during native loading or dismiss a modal to keep scanning.

### (+) [`exceptions.test.ts`](../tests/unit/views/inventory/exceptions.test.ts)

- **Purpose and dependencies:** Exercise the public controller with fresh jsdom markup, explicit browser readiness fakes, deterministic scheduling and the real observer where practical. Use matching route history and fake timers; flush mutation delivery before advancing scheduled reconciliation. **Exports:** None; runner callbacks accept no arguments and return void or a promise of void. Clear the DOM, reset history and restore timers/capability fakes after disposal. See matrix below.

### (+) [`exceptions.spec.ts`](../tests/e2e/entrypoints/exceptions.spec.ts)

- **Purpose and dependencies:** Verify the built WXT extension in persistent Chromium using the launch/interception pattern from the [print browser suite](../tests/e2e/entrypoints/console.content.spec.ts:84). Use a fresh context per test and a synthetic Console page under the actual route and origin. Fulfill all origin requests locally; explicitly stub the host's scan request and collect ordered submitted values. No PDF fixture or live Console requests. Use a typed local fixture returning the page/context and a readonly snapshot of scan submissions, and close the context in a guaranteed teardown. **Exports:** None; scenario callbacks resolve to void.
- **Logic and edge cases:** Use a baseline fixture with the same host DOM and keyboard interaction but no extension to demonstrate loss of focus after the first scan. Model confirmed blur, disable/enable and replacement variants with controllable host completion. Assert no focus on arrival, focus the scanner once through a normal click or Tab, then send barcodes with browser keyboard events (characters then suffix), not locator fill or another focus/click. Assert focus and readiness through non-interacting assertions before each subsequent scan. Verify scan count and exact ordered synthetic values; detect any extension-originated scan or extra traffic.

## Refactoring Plan

- **Current state:** The extension's shared console entrypoint composes only the DRS print feature. The native Inventory Exceptions scan field lost the old autofocus behavior according to the operator; two re-clicks are visible in the session trace. The recording does not establish the DOM cause.
- **Required refactor:** Extend the existing composition root with a separate lifecycle controller and test it through public behavior. Do not move shared code to a new abstraction or refactor DRS. Keep scanner logic in the inventory view, independent of React internals and print adapters.
- **Impact and rollback:** The production change is additive. Revert the new composition wiring to disable the behavior immediately without changing native scanning, manifest scope, or print code. No migration or state cleanup after upgrade is required.

## Comprehensive Testing Plan

### Unit Tests

- Exact route with and without trailing slash; query/hash retain intent; prefix siblings and DRS never focus even with matching markup. Immediate and delayed mount leave focus untouched. Manual focus and blur before the first scan do not recover. Empty Enter, composing or repeating Enter, modifier combinations, and Enter on another control do not arm. After a qualifying scan, repeated refresh does not duplicate recovery; blur and replacement refocus only the current eligible node.
- Missing, wrong-type, duplicate, hidden ancestor, inert ancestor, disabled fieldset, readonly, and late-ready scanner. Assert no focus until exactly one eligible candidate is present; no retries if focusing is refused until a new qualifying event.
- Tab and Shift+Tab, pointer-away racing pending recovery, deliberate focus on another field, scanner re-selection without re-arming until the next qualifying scan, modal open/dismissal, background tab then foreground, and no scroll/focus change when already active. Assert Enter is not canceled and composition/modifier inputs are never submitted or altered by the controller.
- Route exit, return, and invalidation during a pending task. Flush both observers and timers after teardown; no callbacks may pull focus back. Repeat navigation to expose lifecycle leaks. Verify partially typed content and selection remain unchanged when not moved by the host.

### Integration Tests

- Baseline fixture without extension: manually focus once, submit the first scan, and show that the next burst misses the scanner after native blur. Enabled build: prove neither direct entry nor SPA entry moves focus, including delayed mount. Then manually focus once and send at least three distinct sequential scanner-style bursts with no further pointer interaction. At least one response replaces the scanner and another disables and later re-enables it. Include an immediate next burst when the field becomes host-ready; do not hide a scheduling race with a fixed sleep.
- Verify the native scan handler observes exactly one submission per burst and unchanged payloads. Parameterize successful and rejected stub responses, including recorded 419 behavior, making no claim that 419 is fixed. Test an error that leaves the native field usable and one that shows a blocking dialog; the latter must retain its focus.
- Verify Tab and click controls remain usable with the extension present; no focus stolen from a dialog or after SPA exit. On return, no automatic focus until the operator focuses the scanner and starts a new scan. Run the unchanged DRS print regression suite, including existing external test tooling required by that suite.

### Edge Cases & Error Handling Tests

- Deferred/never-resolving host response: disabled scan field remains untouched; no extension submit or retry; resolve the fixture and check recovery after host readiness. Modal or newer control owning focus wins even if an old recovery task is queued. Invalid/blank scans retain the host's normal validation and value handling.
- Hardware acceptance on the updated Console using a keyboard-wedge scanner: load Exceptions and confirm the extension does not move the caret. Focus the field once and scan at least five distinct test parcels at normal working cadence. Count exactly one native result per parcel and zero clicks between scans. Repeat after a recoverable rejection; after navigating away/back, confirm a new manual focus and scan are needed. Verify Tab out, manual interaction, modal confirmation, and switching tabs still work. Record any host-imposed wait as a separate finding, not evidence of a focus-retention failure.
- Gates: run the [package scripts](../package.json:7) for formatting check, lint, type check, unit tests and build, then execute the target Playwright spec and the full existing browser regressions under the [Playwright config](../playwright.config.ts:3). Browser tests must exercise the rebuilt extension, not a stale output directory.

## Assets & Environment

Existing pnpm/Node workspace, TypeScript, WXT, Vitest/jsdom and Playwright Chromium. No new assets, packages, environment variables, permissions, credentials or feature flags. Use synthetic local fixture values, not captured waybills. Hardware acceptance requires an updated Console test session and the operator's Enter-suffix scanner.

## Mermaid Diagrams

```mermaid
flowchart TD
  A[Load or navigate] --> B{Inventory Exceptions route}
  B -- No --> C[Cancel tasks and release route resources]
  B -- Yes --> D[Wait without moving focus]
  D --> L[Operator focuses scanner and submits first scan]
  L --> M[Arm and observe host changes]
  M --> E{Armed and scanner eligible with neutral focus}
  E -- Yes --> F[Focus scanner without scrolling]
  E -- No --> G[Wait for a relevant state change]
  F --> H[Console submits the scan normally]
  H --> I[Native blur or form update]
  I --> E
  G --> E
  F --> J[Operator deliberately leaves scanner]
  J --> K[Disarm and cancel pending recovery]
  K --> D
```
