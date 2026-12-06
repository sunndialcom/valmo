# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: valmo-live.spec.ts >> scan-free RVP batch Print Label prints every selected rider label once
- Location: tests\e2e\valmo-live.spec.ts:117:1

# Error details

```
Error: locator.click: Target page, context or browser has been closed
Call log:
  - waiting for locator('[role="combobox"], select').locator(':visible').first()

```

# Test source

```ts
  1   | import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
  2   | import { existsSync, mkdirSync } from 'node:fs';
  3   | import path from 'node:path';
  4   | 
  5   | const PROFILE_DIRECTORY = path.resolve(
  6   |   process.env.VALMO_E2E_PROFILE ?? '.playwright/valmo-e2e-profile',
  7   | );
  8   | const EXTENSION_DIRECTORY = path.resolve('.output/chrome-mv3');
  9   | const DRS_URL = 'https://console.valmo.in/captain/pod/drs-closure';
  10  | const RVP_MODE = 'Scan RVP Shipments';
  11  | const PRINT_LABEL = 'Print Label';
  12  | const PRINT_BUTTON_SELECTOR = '[data-valmo-extension="print-label-button"]';
  13  | const PRINT_FRAME_SELECTOR = '[data-valmo-print-iframe]';
  14  | 
  15  | const isAuthenticationPage = async (page: Page): Promise<boolean> => {
  16  |   const pathname = new URL(page.url()).pathname.toLowerCase();
  17  |   if (/\/(login|otp)(\/|$)/.test(pathname)) return true;
  18  |   return page.getByText(/send otp|verify otp|enter otp/i).count()
  19  |     .then((count) => count > 0);
  20  | };
  21  | 
  22  | const authenticateIfNeeded = async (page: Page): Promise<void> => {
  23  |   if (!(await isAuthenticationPage(page))) return;
  24  |   console.info('Complete Valmo login in the headed browser; the test will resume automatically.');
  25  |   await expect.poll(async () => {
  26  |     const drsTabCount = await page.getByRole('tab', {
  27  |       name: 'DRS Closure',
  28  |       exact: true,
  29  |     }).count().catch(() => 0);
  30  |     return !await isAuthenticationPage(page) && drsTabCount > 0;
  31  |   }, {
  32  |     message: 'Waiting for the authenticated Valmo DRS Closure shell.',
  33  |     timeout: 240_000,
  34  |   }).toBe(true);
  35  | };
  36  | 
  37  | const selectRiderAndRvpMode = async (page: Page): Promise<void> => {
  38  |   const drsTab = page.getByRole('tab', { name: 'DRS Closure', exact: true });
  39  |   await expect(drsTab).toBeVisible({ timeout: 60_000 });
  40  |   await drsTab.click();
  41  |   const riderInput = page.getByRole('textbox', {
  42  |     name: 'Select Delivery Executive',
  43  |   }).first();
  44  |   await expect(riderInput).toBeVisible({ timeout: 30_000 });
  45  |   const rider = process.env.VALMO_E2E_RIDER?.trim() || 'Deepak Kumar';
  46  |   await riderInput.fill(rider);
  47  |   const riderOption = page.getByRole('option', { name: rider, exact: true }).first();
  48  |   await expect(riderOption).toBeVisible({ timeout: 30_000 });
  49  |   await riderOption.click();
  50  |   const modeInputs = page.getByPlaceholder('Select Delivery Executive');
  51  |   if (await modeInputs.count() > 1) {
  52  |     const modeInput = modeInputs.nth(1);
  53  |     const currentMode = (await modeInput.inputValue()).trim();
  54  |     if (currentMode !== RVP_MODE) {
  55  |       await modeInput.click();
  56  |       await page.getByRole('option', { name: RVP_MODE, exact: true }).click();
  57  |     }
  58  |     await expect(modeInput).toHaveValue(RVP_MODE, { timeout: 30_000 });
  59  |   } else {
  60  |     const option = page.getByRole('option', { name: RVP_MODE, exact: true }).first();
  61  |     const trigger = page.locator('[role="combobox"], select').locator(':visible').first();
> 62  |     await trigger.click();
      |                   ^ Error: locator.click: Target page, context or browser has been closed
  63  |     await expect(option).toBeVisible({ timeout: 15_000 });
  64  |     await option.click();
  65  |     await expect(page.getByText(RVP_MODE, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  66  |   }
  67  | };
  68  | 
  69  | const getExpectedRvpWaybills = async (page: Page): Promise<string[]> =>
  70  |   page.evaluate(() => {
  71  |     const values = [...document.querySelectorAll<HTMLElement>(
  72  |       'tr, [role="row"], [data-waybill], [data-waybill-no]',
  73  |     )].map((row) => {
  74  |       const explicit = row.dataset.waybill ?? row.dataset.waybillNo;
  75  |       const text = explicit ?? row.textContent ?? '';
  76  |       return [...text.matchAll(/\bVLR[A-Z0-9]+\b/gi)].map(([waybill]) => waybill.toUpperCase());
  77  |     }).flat();
  78  |     return [...new Set(values)];
  79  |   });
  80  | 
  81  | const getPrintInvocationCount = async (page: Page): Promise<number> => {
  82  |   const frame = page.locator(PRINT_FRAME_SELECTOR);
  83  |   return frame.evaluate((iframe) => {
  84  |     const frameWindow = (iframe as HTMLIFrameElement).contentWindow as
  85  |       (Window & { __valmoPrintCalls?: number }) | null;
  86  |     return frameWindow?.__valmoPrintCalls ?? 0;
  87  |   });
  88  | };
  89  | 
  90  | const installPrintSpy = async (page: Page): Promise<void> => {
  91  |   await page.addInitScript(() => {
  92  |     const originalPrint = window.print.bind(window);
  93  |     const state = window as Window & { __valmoPrintCalls?: number };
  94  |     state.__valmoPrintCalls = 0;
  95  |     window.print = (): void => {
  96  |       state.__valmoPrintCalls = (state.__valmoPrintCalls ?? 0) + 1;
  97  |       originalPrint();
  98  |     };
  99  |   });
  100 | };
  101 | 
  102 | const launchExtensionContext = async (): Promise<BrowserContext> => {
  103 |   if (!existsSync(path.join(EXTENSION_DIRECTORY, 'manifest.json'))) {
  104 |     throw new Error('Built extension not found. Run `pnpm run test:e2e` to build first.');
  105 |   }
  106 |   mkdirSync(PROFILE_DIRECTORY, { recursive: true });
  107 |   return chromium.launchPersistentContext(PROFILE_DIRECTORY, {
  108 |     headless: false,
  109 |     viewport: { width: 1600, height: 1000 },
  110 |     args: [
  111 |       `--disable-extensions-except=${EXTENSION_DIRECTORY}`,
  112 |       `--load-extension=${EXTENSION_DIRECTORY}`,
  113 |     ],
  114 |   });
  115 | };
  116 | 
  117 | test('scan-free RVP batch Print Label prints every selected rider label once', async () => {
  118 |   test.setTimeout(900_000);
  119 |   const context = await launchExtensionContext();
  120 |   try {
  121 |     const page = context.pages()[0] ?? await context.newPage();
  122 |     await installPrintSpy(page);
  123 |     await page.goto(DRS_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  124 |       .catch(() => undefined);
  125 |     await authenticateIfNeeded(page);
  126 |     if (!new URL(page.url()).pathname.endsWith('/captain/pod/drs-closure')) {
  127 |       await page.goto(DRS_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  128 |     }
  129 | 
  130 |     await selectRiderAndRvpMode(page);
  131 |     const extensionButton = page.locator(PRINT_BUTTON_SELECTOR);
  132 |     await expect(extensionButton).toBeVisible({ timeout: 30_000 });
  133 |     await expect(extensionButton).toHaveText(PRINT_LABEL);
  134 |     const expectedWaybills = await getExpectedRvpWaybills(page);
  135 |     expect(expectedWaybills.length, 'Selected rider must have RVP shipments').toBeGreaterThan(0);
  136 | 
  137 |     const printError = page.getByRole('alert');
  138 |     const printFrame = page.locator(PRINT_FRAME_SELECTOR);
  139 |     await extensionButton.click();
  140 |     await expect.poll(async () =>
  141 |       await printFrame.count() > 0 || await printError.count() > 0,
  142 |     {
  143 |       message: 'Waiting for complete batch print output or an explicit print error.',
  144 |       timeout: 180_000,
  145 |     }).toBe(true);
  146 |     if (await printError.count()) {
  147 |       throw new Error(`Print pipeline failed: ${await printError.innerText()}`);
  148 |     }
  149 | 
  150 |     const frame = printFrame.contentFrame();
  151 |     const labels = frame.locator('[data-valmo-native-label][data-waybill]');
  152 |     await expect(labels).toHaveCount(expectedWaybills.length, { timeout: 60_000 });
  153 |     const outputWaybills = await labels.evaluateAll((elements) =>
  154 |       elements.map((element) => element.getAttribute('data-waybill')?.trim().toUpperCase() ?? ''),
  155 |     );
  156 |     expect([...outputWaybills].sort()).toEqual([...expectedWaybills].sort());
  157 |     for (const waybill of expectedWaybills) {
  158 |       await expect(labels.filter({ has: page.locator(`[data-waybill="${waybill}"]`) }))
  159 |         .toHaveCount(1);
  160 |     }
  161 |     await expect.poll(() => getPrintInvocationCount(page), {
  162 |       message: 'Expected exactly one native print invocation for the whole batch.',
```