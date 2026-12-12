import { chromium, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const ORIGIN = 'https://console.valmo.in';
const EXCEPTIONS = '/captain/inventory/exceptions';
const EXTENSION = resolve('.output/chrome-mv3');
const SCANNER = '#scanWaybillInput';
const FIXTURE = `<!doctype html><html><body>
  <input placeholder="Search Waybill">
  <input id="scanWaybillInput" placeholder="Enter/Scan Waybill Number">
  <button id="other">Other</button>
  <output id="scans"></output><div role="status"></div>
  <script>
    const id = 'scanWaybillInput';
    const scans = document.querySelector('#scans');
    document.addEventListener('keydown', (event) => {
      const input = event.target;
      if (event.key !== 'Enter' || input.id !== id || !input.value) return;
      scans.textContent += input.value + ' ';
      input.disabled = true;
      input.blur();
      setTimeout(() => {
        input.focus(); // Native attempt while the input is still disabled.
        const next = input.cloneNode();
        next.value = '';
        next.disabled = false;
        input.replaceWith(next);
        document.querySelector('[role="status"]').textContent = 'Scan failed';
      }, 50);
    });
    document.querySelector('#other').addEventListener('focus', (event) => event.target.blur());
  </script>
</body></html>`;

test('restores native scanner focus after each scan, not on arrival or after Tab', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  try {
    await context.route(`${ORIGIN}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: FIXTURE }),
    );
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${ORIGIN}${EXCEPTIONS}`);
    const scan = page.locator(SCANNER);
    await expect(scan).not.toBeFocused();
    await scan.click();
    for (const value of ['VL00000001', 'VL00000002', 'VL00000003']) {
      await page.keyboard.type(value);
      await page.keyboard.press('Enter');
      await expect(scan).toBeEnabled();
      await expect(scan).toHaveValue('');
      await expect(scan).toBeFocused();
    }
    await expect(page.locator('#scans')).toHaveText('VL00000001 VL00000002 VL00000003');
    await expect(page.locator('[role="status"]')).toHaveText('Scan failed');

    await page.keyboard.press('Tab');
    await expect(scan).not.toBeFocused();
    await page.keyboard.type('VL00000004');
    await page.keyboard.press('Enter');
    await expect(page.locator('#scans')).toHaveText('VL00000001 VL00000002 VL00000003');
  } finally {
    await context.close();
  }
});
