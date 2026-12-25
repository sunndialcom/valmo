import { chromium, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const ORIGIN = 'https://console.valmo.in';
const PAGE = `${ORIGIN}/captain/trips/inbound`;
const EXTENSION = resolve('.output/chrome-mv3');

const INBOUND_TRIPS_HTML = `<!doctype html><html><body>
  <table>
    <thead>
      <tr>
        <th>Trip No.</th>
        <th>Vehicle Number</th>
        <th>Route</th>
        <th>Origin</th>
        <th>Trip Status</th>
        <th>Action</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>TR-36890136-7214</td>
        <td>UP44CT4820</td>
        <td>PTS-E1/PTS/7/V6A</td>
        <td>PTS</td>
        <td>Completed</td>
        <td>
          <div class="flex gap-2">
            <button type="button" class="outline-btn">Print</button>
            <button type="button" class="primary-btn">Convert to outbound</button>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</body></html>`;

test('dispatches completed inbound trip with all pending connections and opens print_information in a new tab', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  const calls: string[] = [];

  try {
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/captain/trips/inbound') {
        await route.fulfill({ contentType: 'text/html', body: INBOUND_TRIPS_HTML });
        return;
      }
      if (url.pathname === '/captain/print_information') {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html><body><h1>Trip Sheet</h1></body></html>',
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/TR-36890136-7214/convert-to-outbound') {
        calls.push('convert');
        await route.fulfill({ status: 200, body: '' });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/connection-list') {
        calls.push('connections');
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            currentPageNo: 1,
            maxPage: 1,
            connectionDetails: [{ connectionCode: '840985470' }, { connectionCode: '154108943' }],
          }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/link/connection') {
        const body = route.request().postDataJSON() as { connectionCode: string };
        calls.push(`link:${body.connectionCode}`);
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ connectionStatus: 'LINKED' }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/TR-36890136-7214/load') {
        calls.push('load');
        await route.fulfill({ status: 200, body: '' });
        return;
      }
      if (url.pathname === '/api/valmo-captain/log10/common/upload') {
        calls.push('upload');
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            fileUrl: 'https://storage.googleapis.com/bucket/dispatch.png',
            success: true,
          }),
        });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/TR-36890136-7214/dispatch') {
        calls.push('dispatch');
        await route.fulfill({ status: 200, body: '' });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/outbound-trips') {
        calls.push('outbound');
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            tripData: [{ tripCode: 'TR-36890136-7214', trlsId: 27804463 }],
          }),
        });
        return;
      }
      await route.abort();
    });

    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(PAGE);

    const dispatchButton = page.locator('button.valmo-inbound-dispatch-button');
    await expect(dispatchButton).toBeVisible();

    const newPagePromise = context.waitForEvent('page');
    await dispatchButton.click();
    const printPage = await newPagePromise;
    await printPage.waitForLoadState();

    expect(printPage.url()).toBe(
      `${ORIGIN}/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=27804463`,
    );
    expect(calls).toEqual([
      'convert',
      'connections',
      'link:840985470',
      'link:154108943',
      'load',
      'upload',
      'dispatch',
      'outbound',
    ]);
  } finally {
    await context.close();
  }
});

test('shows error toast when no pending connections exist for the trip', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });

  try {
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/captain/trips/inbound') {
        await route.fulfill({ contentType: 'text/html', body: INBOUND_TRIPS_HTML });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/TR-36890136-7214/convert-to-outbound') {
        await route.fulfill({ status: 200, body: '' });
        return;
      }
      if (url.pathname === '/api/valmo-captain/hub/trip/connection-list') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ currentPageNo: 1, maxPage: 0, connectionDetails: [] }),
        });
        return;
      }
      await route.abort();
    });

    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(PAGE);
    await page.locator('button.valmo-inbound-dispatch-button').click();

    await expect(page.getByRole('alert')).toContainText(
      'No pending connection sheets found for this trip.',
    );
  } finally {
    await context.close();
  }
});
