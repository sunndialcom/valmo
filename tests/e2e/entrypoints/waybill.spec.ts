import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';

const CONSOLE_ORIGIN = 'https://console.valmo.in';
const METABASE_ORIGIN = 'https://valmo-metabase.meeshogcp.in';

function metabasePageHtml(headerText: string, waybillNo: string): string {
  const rows = Array.from({ length: 20 }, (_, i) => {
    const id = i === 12 ? waybillNo : `VL00864280644${String(i).padStart(2, '0')}`;
    return `<tr><td>${id}</td><td>E1/PTS/7/U3Z</td><td>MEESHO</td></tr>`;
  }).join('');

  return `<!doctype html>
  <html>
    <head>
      <style>
        #scroll-box { height: 220px; overflow-y: auto; }
        td { padding: 12px; }
      </style>
    </head>
    <body>
      <input id="filter-input" value="">
      <div id="scroll-box">
        <table>
          <thead><tr><th>${headerText}</th><th>Location</th><th>Customer</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </body>
  </html>`;
}

function consoleShellHtml(): string {
  return `<!doctype html>
  <body>
    <header>
      <div><input id="native-search" placeholder="Search Waybill" value=""></div>
      <button id="native-search-btn" type="button">Search</button>
    </header>
    <iframe id="mb-frame" src="${METABASE_ORIGIN}/embed/question/token123#bordered=true"></iframe>
    <script>
      const input = document.getElementById('native-search');
      const btn = document.getElementById('native-search-btn');
      btn.addEventListener('click', async () => {
        const awb = input.value.trim();
        if (!awb) return;
        const res = await fetch('/api/valmo-captain/tracking/consignment/v1/' + encodeURIComponent(awb));
        const data = await res.json();
        const modal = document.createElement('div');
        modal.id = 'native-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.innerHTML = '<h2>Waybill Number - ' + awb + '</h2>' +
          '<p>' + data.response.tracking[0].eventType + '</p>' +
          '<button id="native-close" type="button">Close</button>';
        document.body.appendChild(modal);
        document.getElementById('native-close').addEventListener('click', () => modal.remove());
        window.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') modal.remove();
        }, { once: true });
      });
    </script>
  </body>`;
}

async function launchHarness(
  extensionPath: string,
  routePath: '/captain/inventory/awb' | '/captain/rto/waybill',
  headerText: string,
  waybillNo: string,
): Promise<{
  context: BrowserContext;
  page: Page;
  apiCalls: string[];
}> {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const apiCalls: string[] = [];

  await context.route(`${CONSOLE_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === routePath) {
      await route.fulfill({
        contentType: 'text/html',
        body: consoleShellHtml(),
      });
      return;
    }
    if (url.pathname === `/api/valmo-captain/tracking/consignment/v1/${waybillNo}`) {
      apiCalls.push(url.pathname);
      await route.fulfill({
        json: {
          status: { code: 200, message: 'SUCCESS' },
          response: {
            tracking: [
              {
                eventTime: 1797829423000,
                eventType: 'AUDIT_SCAN',
                user: { name: 'Aryan Singh', location: { name: 'E1/PTS/7/U3Z' } },
                data: { status: 'OK' },
              },
            ],
            consignment: {
              consigneeDetails: { name: 'Synthetic Customer', pincode: '844102' },
            },
          },
        },
      });
      return;
    }
    await route.fulfill({ status: 404, body: '' });
  });

  await context.route(`${METABASE_ORIGIN}/**`, async (route) => {
    await route.fulfill({
      contentType: 'text/html',
      body: metabasePageHtml(headerText, waybillNo),
    });
  });

  const page = await context.newPage();
  await page.goto(`${CONSOLE_ORIGIN}${routePath}`);
  return { context, page, apiCalls };
}

test.describe('Clickable Waybill Tracking via Native Console Modal', () => {
  const extensionPath = resolve(process.cwd(), '.output/chrome-mv3');

  test('opens native modal on Inventory -> Waybill and preserves filter, scroll, and focus on close', async () => {
    test.skip(!existsSync(extensionPath), 'Built extension required at .output/chrome-mv3');
    const targetWaybill = 'VL0086428064436';
    const { context, page, apiCalls } = await launchHarness(
      extensionPath,
      '/captain/inventory/awb',
      'waybill_no',
      targetWaybill,
    );

    try {
      const frame = page.frameLocator('#mb-frame');
      const filterInput = frame.locator('#filter-input');
      await filterInput.fill('MEESHO');

      const waybillCell = frame.locator(`td[data-valmo-waybill-value="${targetWaybill}"]`);
      await waybillCell.scrollIntoViewIfNeeded();
      await expect(waybillCell).toBeVisible();

      const scrollBox = frame.locator('#scroll-box');
      const initialScrollTop = await scrollBox.evaluate((el) => el.scrollTop);
      expect(initialScrollTop).toBeGreaterThan(0);

      await waybillCell.click();

      await expect(page).toHaveURL(`${CONSOLE_ORIGIN}/captain/inventory/awb`);
      const dialog = page.locator('#native-modal');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(`Waybill Number - ${targetWaybill}`);
      await expect(dialog).toContainText('AUDIT_SCAN');
      expect(apiCalls).toEqual([`/api/valmo-captain/tracking/consignment/v1/${targetWaybill}`]);

      await page.locator('#native-close').focus();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      await expect(filterInput).toHaveValue('MEESHO');
      expect(await scrollBox.evaluate((el) => el.scrollTop)).toBe(initialScrollTop);
      await expect(waybillCell).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test('opens native modal on RTO -> Waybill and returns focus on close button click', async () => {
    test.skip(!existsSync(extensionPath), 'Built extension required at .output/chrome-mv3');
    const targetWaybill = 'VL0086410143370';
    const { context, page, apiCalls } = await launchHarness(
      extensionPath,
      '/captain/rto/waybill',
      'Waybill No',
      targetWaybill,
    );

    try {
      const frame = page.frameLocator('#mb-frame');
      const waybillCell = frame.locator(`td[data-valmo-waybill-value="${targetWaybill}"]`);
      await waybillCell.scrollIntoViewIfNeeded();
      await expect(waybillCell).toBeVisible();
      await waybillCell.click();

      await expect(page).toHaveURL(`${CONSOLE_ORIGIN}/captain/rto/waybill`);
      const dialog = page.locator('#native-modal');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(`Waybill Number - ${targetWaybill}`);
      expect(apiCalls).toEqual([`/api/valmo-captain/tracking/consignment/v1/${targetWaybill}`]);

      await page.locator('#native-close').click();
      await expect(dialog).toBeHidden();
      await expect(waybillCell).toBeFocused();
    } finally {
      await context.close();
    }
  });
});
