import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { RvpShipmentPrintLabelData } from '../../../src/models/pod/drs-closure';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const ORIGIN = 'https://console.valmo.in';
const PAGE = `${ORIGIN}/captain/pod/drs-closure`;
const API = '/api/valmo-captain';

function pdfText(path: string): string {
  return execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
}

function normalizePdfText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function goldenInput(text: string): RvpShipmentPrintLabelData {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const field = (name: string): string => lines[lines.indexOf(name) + 1] ?? '';
  return {
    waybillNo: field('AWB:'),
    orderId: field('Order ID:'),
    returnCode: field('Return Code:'),
    packetId: field('Packet ID:'),
    sellerName: field('Ship To:'),
    shipperAddress: lines.slice(lines.indexOf('Ship To:') + 2).join(' '),
  };
}
const TOOLBAR = `
  <div class="flex items-center gap-3">
    <input placeholder="Select Delivery Executive" readonly value="Test Executive">
    <button class="font-button rounded-sm border-brand-primary-border bg-white text-brand-primary-text font-semibold h-10 px-4 text-xl" type="button">Validate FE</button>
    <button type="button" aria-label="Re-sync Data">↻</button>
  </div>
  <button>Native Print</button><input placeholder="Scan Waybill or Packet ID">`;

// Model the host's layered utility classes so unlayered extension overrides fail this check.
const TOOLBAR_STYLES = `@layer utilities {
  .flex { display: flex; } .items-center { align-items: center; } .gap-3 { gap: 12px; }
  .font-button { font-family: Arial, sans-serif; } .rounded-sm { border-radius: 3px; }
  .border-brand-primary-border { border: 1px solid #003cb3; } .bg-white { background: white; }
  .text-brand-primary-text { color: #00356f; } .font-semibold { font-weight: 600; }
  .h-10 { height: 40px; } .px-4 { padding-inline: 16px; } .text-xl { font-size: 14px; }
}`;

type PickerFixture = 'legacy' | 'duplicate' | 'committed';

const COMMITTED_PICKER = `<script>
  const picker = document.querySelector('input[placeholder="Select Delivery Executive"]');
  const wrapper = picker.parentElement;
  const options = [{ value: '41', label: picker.value }, { value: '42', label: picker.value }];
  const stateNode = {};
  function branch(value) {
    const root = { tag: 3, stateNode };
    const owner = { return: root, child: { stateNode: wrapper }, memoizedProps: {
      placeholder: picker.placeholder, options, value,
    } };
    root.child = owner;
    return { root, host: { return: owner } };
  }
  const previous = branch('41');
  const committed = branch('42');
  stateNode.current = committed.root;
  previous.root.alternate = committed.root;
  committed.root.alternate = previous.root;
  previous.host.alternate = committed.host;
  picker.__reactFiber$fixture = previous.host;
</script>`;

function toolbarHtml(picker: PickerFixture): string {
  if (picker !== 'committed') return TOOLBAR;
  const legacyInput =
    '<input placeholder="Select Delivery Executive" readonly value="Test Executive">';
  const currentInput =
    '<div><input type="text" placeholder="Select Delivery Executive" value="Test Executive"></div>';
  return TOOLBAR.replace(legacyInput, currentInput) + COMMITTED_PICKER;
}

async function fixture(
  extensionPath: string,
  shouldFail: boolean,
  csp?: string,
  labels?: readonly RvpShipmentPrintLabelData[],
  picker: PickerFixture = 'legacy',
): Promise<{
  context: BrowserContext;
  page: Page;
  calls: Array<{ method: string; path: string }>;
}> {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const calls: Array<{ method: string; path: string }> = [];
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/captain/pod/drs-closure') {
      await route.fulfill({
        contentType: 'text/html',
        headers: csp ? { 'content-security-policy': csp } : {},
        body: `<!doctype html><body>${toolbarHtml(picker)}</body>`,
      });
      return;
    }
    calls.push({ method: route.request().method(), path: url.pathname + url.search });
    if (url.pathname === `${API}/fefmlm/riders`) {
      const userDetails = [{ id: 42, name: 'Test Executive' }];
      if (picker !== 'legacy') userDetails.unshift({ id: 41, name: 'Test Executive' });
      await route.fulfill({ json: { userDetails } });
    } else if (url.pathname === `${API}/lm/v1/closure/user/42`) {
      await route.fulfill({
        json: {
          rvpConsignments: [{ waybillNumber: labels?.[0]?.waybillNo ?? 'VLR083283925070' }],
          rvpMissedConsignmentList: labels
            ? labels.slice(1).map(({ waybillNo }) => ({ waybillNo }))
            : [{ waybillNo: 'VLR083292429265' }],
        },
      });
    } else {
      const awb = /\/waybill\/([^/]+)\/print$/.exec(url.pathname)?.[1];
      const label = labels?.find((candidate) => candidate.waybillNo === awb);
      if (!awb || (shouldFail && awb === 'VLR083292429265')) await route.fulfill({ status: 503 });
      else
        await route.fulfill({
          json: label ?? {
            waybillNo: awb,
            sellerName: 'Fixture Seller',
            shipperAddress: 'Fixture Address',
          },
        });
    }
  });
  const page = await context.newPage();
  await page.goto(PAGE);
  return { context, page, calls };
}

test.describe('RvpShipmentPrintLabel Console entrypoint', () => {
  const extension = resolve('.output/chrome-mv3');

  test('matches the native Validate FE button styling and toolbar spacing', async () => {
    const { context, page } = await fixture(extension, false);
    try {
      await page.addStyleTag({ content: TOOLBAR_STYLES });
      const print = page.getByRole('button', { name: 'Print Label' });
      await expect(print).toBeVisible();
      const appearance = await print.evaluate((button) => {
        const reference = button.previousElementSibling;
        if (!reference) throw new Error('Missing Validate FE button');
        const properties = [
          'height',
          'margin-inline-start',
          'padding-inline-start',
          'border-radius',
          'border-color',
          'background-color',
          'color',
          'font-family',
          'font-size',
          'font-weight',
        ];
        const styles = (element: Element): string[] => {
          const computed = getComputedStyle(element);
          return properties.map((property) => computed.getPropertyValue(property));
        };
        return {
          print: styles(button),
          native: styles(reference),
          gap: button.getBoundingClientRect().left - reference.getBoundingClientRect().right,
        };
      });
      expect(appearance.print).toEqual(appearance.native);
      expect(appearance.gap).toBeCloseTo(12);
    } finally {
      await context.close();
    }
  });

  test('mounts once, reads both arrays, and prepares one ordered print frame', async () => {
    const { context, page, calls } = await fixture(extension, false);
    try {
      const button = page.getByRole('button', { name: 'Print Label' });
      await expect(button).toHaveCount(1);
      expect(await button.evaluate((el) => el.previousElementSibling?.textContent)).toBe(
        'Validate FE',
      );
      await button.click();
      const frame = page.frameLocator('.valmo-rvp-print-frame');
      await expect(frame.locator('body > .label')).toHaveCount(2);
      await expect(frame.locator('body > .label').nth(0)).toContainText('VLR083283925070');
      await expect(frame.locator('body > .label').nth(1)).toContainText('VLR083292429265');
      expect(calls).toHaveLength(4);
      expect(calls.every((call) => call.method === 'GET')).toBe(true);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Native Print' })).toBeEnabled();
      await expect(page.getByPlaceholder('Scan Waybill or Packet ID')).toHaveValue('');
      await expect(page.getByRole('button', { name: 'Preparing labels…' })).toBeDisabled();
      await page.evaluate(() => {
        const frame = document.querySelector<HTMLIFrameElement>('.valmo-rvp-print-frame');
        frame?.contentWindow?.dispatchEvent(new Event('afterprint'));
      });
      await expect(page.locator('.valmo-rvp-print-frame')).toHaveCount(0);
      await expect(button).toBeEnabled();
      expect(calls).toHaveLength(4);
    } finally {
      await context.close();
    }
  });

  test('uses the committed rider ID even when both React renders show the same name', async () => {
    const { context, page, calls } = await fixture(
      extension,
      false,
      undefined,
      undefined,
      'committed',
    );
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      await expect(
        page.frameLocator('.valmo-rvp-print-frame').locator('body > .label'),
      ).toHaveCount(2);
      expect(calls.map(({ path }) => path)).toEqual([
        `${API}/lm/v1/closure/user/42`,
        `${API}/lm/pickup/manage/waybill/VLR083283925070/print`,
        `${API}/lm/pickup/manage/waybill/VLR083292429265/print`,
      ]);
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('refuses a duplicate name when no committed rider ID can be verified', async () => {
    const { context, page, calls } = await fixture(
      extension,
      false,
      undefined,
      undefined,
      'duplicate',
    );
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      await expect(page.getByRole('alert')).toContainText(
        'Multiple delivery executives share this name',
      );
      await expect(page.locator('.valmo-rvp-print-frame')).toHaveCount(0);
      expect(calls).toEqual([{ method: 'GET', path: `${API}/fefmlm/riders?source=drsClosure` }]);
    } finally {
      await context.close();
    }
  });

  test('shows one dismissible native-style error and never stages a partial frame', async () => {
    const { context, page } = await fixture(extension, true);
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      await expect(page.getByRole('alert')).toContainText('Could not load shipments');
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expect(page.locator('.valmo-rvp-print-frame')).toHaveCount(0);
      const toast = page.locator('.valmo-rvp-print-toast');
      await expect(toast).toHaveCSS('background-color', 'rgb(250, 62, 62)');
      await toast.screenshot({ path: test.info().outputPath('native-style-error.png') });
      const close = page.getByRole('button', { name: 'Dismiss error' });
      await close.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Print Label' })).toBeEnabled();
    } finally {
      await context.close();
    }
  });

  for (const order of ['forward', 'reverse']) {
    test(`prints golden label text and geometry in ${order} order`, async () => {
      const ids = ['SSPN09267670721', 'SSPN09267668595'];
      if (order === 'reverse') ids.reverse();
      const paths = ids.map((id) => resolve('data', `${id}.pdf`));
      const hasTools = ['pdftotext', 'pdfinfo'].every((tool) => {
        try {
          execFileSync(tool, ['-v'], { stdio: 'ignore' });
          return true;
        } catch {
          return false;
        }
      });
      test.skip(
        !hasTools || !paths.every((path) => existsSync(path)),
        'Requires the local golden PDFs and Poppler',
      );
      const references = paths.map((path) => pdfText(path));
      const { context, page } = await fixture(
        extension,
        false,
        undefined,
        references.map(goldenInput),
      );
      try {
        await page.getByRole('button', { name: 'Print Label' }).click();
        const frame = page.frameLocator('.valmo-rvp-print-frame');
        await expect(frame.locator('body > .label')).toHaveCount(2);
        const html = await frame.locator('html').evaluate((element) => element.outerHTML);
        const pdfPage = await context.newPage();
        await pdfPage.setContent(`<!doctype html>${html}`);
        const path = test.info().outputPath('golden-batch.pdf');
        await pdfPage.pdf({ path, preferCSSPageSize: true, printBackground: true });
        const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
        expect(info).toMatch(/Pages:\s+2\b/);
        expect(info).toMatch(/Page size:\s+216 x 288 pts/);
        const rendered = pdfText(path)
          .split('\f')
          .map((pageText) => pageText.trim())
          .filter(Boolean);
        expect(rendered.map(normalizePdfText)).toEqual(references.map(normalizePdfText));
      } finally {
        await context.close();
      }
    });
  }

  test('does not reject subpixel content overflow from rounded scroll dimensions', async () => {
    const labels = [
      {
        waybillNo: 'VLR083291898847',
        sellerName: 'Fixture Seller',
        shipperAddress: 'Fixture Address',
      },
    ];
    const { context, page } = await fixture(extension, false, undefined, labels);
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      await expect(
        page.frameLocator('.valmo-rvp-print-frame').locator('body > .label'),
      ).toHaveCount(1);
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('clips only the overflowing address in a mixed batch', async () => {
    const address = Array.from({ length: 45 }, (_, index) => `Line ${index + 1}`).join('\n');
    const labels = [
      { waybillNo: 'VLR083283925070', sellerName: 'First Seller', shipperAddress: 'Short address' },
      { waybillNo: 'VLR083292429265', sellerName: 'Second Seller', shipperAddress: address },
    ];
    const { context, page } = await fixture(extension, false, undefined, labels);
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      const frame = page.frameLocator('.valmo-rvp-print-frame');
      const addresses = frame.locator('[data-rvp-ship-to-address]');
      await expect(addresses.first()).toHaveText('Short address');
      await expect(addresses.last()).toHaveText(/^Line 1\s.*…$/s);
      await expect(addresses.last()).not.toContainText('Line 45');
      await expect(frame.locator('.label').last()).toContainText('Second Seller');
      await expect(frame.locator('.label').last()).toContainText('VLR083292429265');
      await expect(page.getByRole('alert')).toHaveCount(0);
      const html = await frame.locator('html').evaluate((element) => element.outerHTML);
      const pdfPage = await context.newPage();
      await pdfPage.setContent(`<!doctype html>${html}`);
      const pdf = await pdfPage.pdf({ preferCSSPageSize: true });
      // Chromium emits one Page dictionary per sheet in its Skia PDF output.
      expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(labels.length);
    } finally {
      await context.close();
    }
  });

  test('prepares seven labels in one frame without shrinking the print stock', async () => {
    const labels = Array.from({ length: 7 }, (_, index) => ({
      waybillNo: `VLR08328392507${index}`,
      sellerName: 'Fixture Seller',
      shipperAddress: 'Fixture Address',
    }));
    const { context, page } = await fixture(extension, false, undefined, labels);
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      const frame = page.frameLocator('.valmo-rvp-print-frame');
      await expect(frame.locator('body > .label')).toHaveCount(7);
      await expect(page.getByRole('button', { name: 'Preparing labels…' })).toBeDisabled();
      await expect(page.getByRole('alert')).toHaveCount(0);
      const width = await frame
        .locator('body > .label')
        .first()
        .evaluate((label) => label.getBoundingClientRect().width);
      expect(width).toBeCloseTo(268, 0);
    } finally {
      await context.close();
    }
  });

  test('fails closed when Console CSP blocks the renderer styles', async () => {
    const { context, page } = await fixture(
      extension,
      false,
      "default-src 'self'; style-src 'self'",
    );
    try {
      await page.getByRole('button', { name: 'Print Label' }).click();
      await expect(page.getByRole('alert')).toContainText('The label print styles did not load');
      await expect(page.locator('.valmo-rvp-print-frame')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
