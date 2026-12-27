import { chromium, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const CONSOLE_ORIGIN = 'https://console.valmo.in';
const METABASE_ORIGIN = 'https://valmo-metabase.meeshogcp.in';
const EXTENSION = resolve('.output/chrome-mv3');

const AUDIT_FORM_HTML = `<!doctype html><html><body>
  <main>
    <div>AUD-5926948-271226065255633</div>
    <button id="finish-btn" type="button">Finish Audit</button>
  </main>
  <script>
    document.getElementById('finish-btn').addEventListener('click', () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.innerHTML =
        '<h2>CONFIRM CLOSE AUDIT</h2>' +
        '<div><p>Do you want to close the audit without scanning any shipments? This will discard the current audit.</p></div>' +
        '<button type="button">No, Continue Audit</button>' +
        '<button id="confirm-close" type="button">Discard Audit</button>';
      document.body.append(dialog);
    });
  </script>
</body></html>`;

function createMockContext() {
  return chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
}

test('auto-scans inventory and RTO waybills and mutates Discard Audit to Submit Audit', async () => {
  const context = await createMockContext();
  const scanned: string[] = [];

  try {
    await context.route(`${CONSOLE_ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/captain/inventory/form/audit/2428230') {
        await route.fulfill({ contentType: 'text/html', body: AUDIT_FORM_HTML });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/audit/2428230/records') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ scanList: [], pageSize: 50, pageNo: 1, totalCount: 0 }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/reports/embed-url-generic') {
        const body = route.request().postDataJSON() as {
          embedUrlGeneric: { resource: { question: number } };
        };
        const q = body.embedUrlGeneric.resource.question;
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            response: {
              embedUrl: `${METABASE_ORIGIN}/embed/question/tok-${q}#titled=true`,
            },
            status: { code: 200, message: 'SUCCESS' },
          }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/audit/scan') {
        const body = route.request().postDataJSON() as { waybillNo: string };
        scanned.push(body.waybillNo);
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ waybillNo: body.waybillNo }),
        });
        return;
      }
      await route.fulfill({ status: 404, body: '' });
    });

    await context.route(`${METABASE_ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      const rows = url.pathname.includes('tok-1953')
        ? [{ waybill_no: 'VL101' }, { waybill_no: 'VL102' }]
        : [{ waybill_no: 'VL102' }, { waybill_no: 'VL103' }];
      await route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': CONSOLE_ORIGIN },
        body: JSON.stringify(rows),
      });
    });

    const page = await context.newPage();
    await page.goto(`${CONSOLE_ORIGIN}/captain/inventory/form/audit/2428230`);
    await expect.poll(() => scanned).toEqual(['VL101', 'VL102', 'VL103']);
    await expect(page.locator('.valmo-inventory-audit-toast')).toHaveCount(0);

    await page.click('#finish-btn');
    const confirmBtn = page.locator('#confirm-close');
    await expect(confirmBtn).toHaveText('Submit Audit');
    await expect(confirmBtn).toBeEnabled();
  } finally {
    await context.close();
  }
});

test('keeps Discard Audit when inventory and RTO reports return zero waybills', async () => {
  const context = await createMockContext();

  try {
    await context.route(`${CONSOLE_ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/captain/inventory/form/audit/2428232') {
        await route.fulfill({ contentType: 'text/html', body: AUDIT_FORM_HTML });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/audit/2428232/records') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ scanList: [], pageSize: 50, pageNo: 1, totalCount: 0 }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/reports/embed-url-generic') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            response: { embedUrl: `${METABASE_ORIGIN}/embed/question/tok-empty` },
            status: { code: 200, message: 'SUCCESS' },
          }),
        });
        return;
      }
      await route.fulfill({ status: 404, body: '' });
    });

    await context.route(`${METABASE_ORIGIN}/**`, async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': CONSOLE_ORIGIN },
        body: JSON.stringify([]),
      });
    });

    const page = await context.newPage();
    await page.goto(`${CONSOLE_ORIGIN}/captain/inventory/form/audit/2428232`);
    await page.click('#finish-btn');
    await expect(page.locator('#confirm-close')).toHaveText('Discard Audit');
  } finally {
    await context.close();
  }
});
