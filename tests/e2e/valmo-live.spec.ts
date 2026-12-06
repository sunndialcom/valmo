import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const PROFILE_DIRECTORY = path.resolve(
  process.env.VALMO_E2E_PROFILE ?? '.playwright/valmo-e2e-profile',
);
const EXTENSION_DIRECTORY = path.resolve('.output/chrome-mv3');
const DRS_URL = 'https://console.valmo.in/captain/pod/drs-closure';
const RVP_MODE = 'Scan RVP Shipments';
const PRINT_LABEL = 'Print Label';
const PRINT_BUTTON_SELECTOR = '[data-valmo-extension="print-label-button"]';
const PRINT_FRAME_SELECTOR = '[data-valmo-print-iframe]';

const isAuthenticationPage = async (page: Page): Promise<boolean> => {
  const pathname = new URL(page.url()).pathname.toLowerCase();
  if (/\/(login|otp)(\/|$)/.test(pathname)) return true;
  return page.getByText(/send otp|verify otp|enter otp/i).count()
    .then((count) => count > 0);
};

const authenticateIfNeeded = async (page: Page): Promise<void> => {
  if (!(await isAuthenticationPage(page))) return;
  console.info('Complete Valmo login in the headed browser; the test will resume automatically.');
  await expect.poll(async () => {
    const drsTabCount = await page.getByRole('tab', {
      name: 'DRS Closure',
      exact: true,
    }).count().catch(() => 0);
    return !await isAuthenticationPage(page) && drsTabCount > 0;
  }, {
    message: 'Waiting for the authenticated Valmo DRS Closure shell.',
    timeout: 240_000,
  }).toBe(true);
};

const selectRiderAndRvpMode = async (page: Page): Promise<void> => {
  const drsTab = page.getByRole('tab', { name: 'DRS Closure', exact: true });
  await expect(drsTab).toBeVisible({ timeout: 60_000 });
  await drsTab.click();
  const riderInput = page.getByRole('textbox', {
    name: 'Select Delivery Executive',
  }).first();
  await expect(riderInput).toBeVisible({ timeout: 30_000 });
  const rider = process.env.VALMO_E2E_RIDER?.trim() || 'Deepak Kumar';
  await riderInput.fill(rider);
  const riderOption = page.getByRole('option', { name: rider, exact: true }).first();
  await expect(riderOption).toBeVisible({ timeout: 30_000 });
  await riderOption.click();
  const modeInputs = page.getByPlaceholder('Select Delivery Executive');
  if (await modeInputs.count() > 1) {
    const modeInput = modeInputs.nth(1);
    const currentMode = (await modeInput.inputValue()).trim();
    if (currentMode !== RVP_MODE) {
      await modeInput.click();
      await page.getByRole('option', { name: RVP_MODE, exact: true }).click();
    }
    await expect(modeInput).toHaveValue(RVP_MODE, { timeout: 30_000 });
  } else {
    const option = page.getByRole('option', { name: RVP_MODE, exact: true }).first();
    const trigger = page.locator('[role="combobox"], select').locator(':visible').first();
    await trigger.click();
    await expect(option).toBeVisible({ timeout: 15_000 });
    await option.click();
    await expect(page.getByText(RVP_MODE, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  }
};

const getExpectedRvpWaybills = async (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const values = [...document.querySelectorAll<HTMLElement>(
      'tr, [role="row"], [data-waybill], [data-waybill-no]',
    )].map((row) => {
      const explicit = row.dataset.waybill ?? row.dataset.waybillNo;
      const text = explicit ?? row.textContent ?? '';
      return [...text.matchAll(/\bVLR[A-Z0-9]+\b/gi)].map(([waybill]) => waybill.toUpperCase());
    }).flat();
    return [...new Set(values)];
  });

const getPrintInvocationCount = async (page: Page): Promise<number> => {
  const frame = page.locator(PRINT_FRAME_SELECTOR);
  return frame.evaluate((iframe) => {
    const frameWindow = (iframe as HTMLIFrameElement).contentWindow as
      (Window & { __valmoPrintCalls?: number }) | null;
    return frameWindow?.__valmoPrintCalls ?? 0;
  });
};

const installPrintSpy = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const originalPrint = window.print.bind(window);
    const state = window as Window & { __valmoPrintCalls?: number };
    state.__valmoPrintCalls = 0;
    window.print = (): void => {
      state.__valmoPrintCalls = (state.__valmoPrintCalls ?? 0) + 1;
      originalPrint();
    };
  });
};

const launchExtensionContext = async (): Promise<BrowserContext> => {
  if (!existsSync(path.join(EXTENSION_DIRECTORY, 'manifest.json'))) {
    throw new Error('Built extension not found. Run `pnpm run test:e2e` to build first.');
  }
  mkdirSync(PROFILE_DIRECTORY, { recursive: true });
  return chromium.launchPersistentContext(PROFILE_DIRECTORY, {
    headless: false,
    viewport: { width: 1600, height: 1000 },
    args: [
      `--disable-extensions-except=${EXTENSION_DIRECTORY}`,
      `--load-extension=${EXTENSION_DIRECTORY}`,
    ],
  });
};

test('scan-free RVP batch Print Label prints every selected rider label once', async () => {
  test.setTimeout(900_000);
  const context = await launchExtensionContext();
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await installPrintSpy(page);
    await page.goto(DRS_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 })
      .catch(() => undefined);
    await authenticateIfNeeded(page);
    if (!new URL(page.url()).pathname.endsWith('/captain/pod/drs-closure')) {
      await page.goto(DRS_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    }

    await selectRiderAndRvpMode(page);
    const extensionButton = page.locator(PRINT_BUTTON_SELECTOR);
    await expect(extensionButton).toBeVisible({ timeout: 30_000 });
    await expect(extensionButton).toHaveText(PRINT_LABEL);
    const expectedWaybills = await getExpectedRvpWaybills(page);
    expect(expectedWaybills.length, 'Selected rider must have RVP shipments').toBeGreaterThan(0);

    const printError = page.getByRole('alert');
    const printFrame = page.locator(PRINT_FRAME_SELECTOR);
    await extensionButton.click();
    await expect.poll(async () =>
      await printFrame.count() > 0 || await printError.count() > 0,
    {
      message: 'Waiting for complete batch print output or an explicit print error.',
      timeout: 180_000,
    }).toBe(true);
    if (await printError.count()) {
      throw new Error(`Print pipeline failed: ${await printError.innerText()}`);
    }

    const frame = printFrame.contentFrame();
    const labels = frame.locator('[data-valmo-native-label][data-waybill]');
    await expect(labels).toHaveCount(expectedWaybills.length, { timeout: 60_000 });
    const outputWaybills = await labels.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-waybill')?.trim().toUpperCase() ?? ''),
    );
    expect([...outputWaybills].sort()).toEqual([...expectedWaybills].sort());
    for (const waybill of expectedWaybills) {
      await expect(labels.filter({ has: page.locator(`[data-waybill="${waybill}"]`) }))
        .toHaveCount(1);
    }
    await expect.poll(() => getPrintInvocationCount(page), {
      message: 'Expected exactly one native print invocation for the whole batch.',
      timeout: 30_000,
    }).toBe(1);

    console.info(
      `Batch output verified for ${expectedWaybills.length} RVP shipments. Inspect and cancel the single native print dialog.`,
    );
    await page.pause();
  } catch (error) {
    const page = context.pages()[0];
    if (page) {
      await test.info().attach('scan-free-batch-print-diagnostics.json', {
        body: JSON.stringify({
          url: page.url(),
          visibleInputs: await page.locator('input:visible').evaluateAll((inputs) =>
            inputs.map((input) => ({
              placeholder: (input as HTMLInputElement).placeholder,
              value: (input as HTMLInputElement).value,
            })),
          ).catch(() => []),
          printCalls: await getPrintInvocationCount(page).catch(() => 0),
        }, null, 2),
        contentType: 'application/json',
      });
    }
    throw error;
  } finally {
    await context.close();
  }
});
