import { chromium, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const ORIGIN = 'https://console.valmo.in';
const EXCEPTIONS = '/captain/inventory/exceptions';
const EXTENSION = resolve('.output/chrome-mv3');
const SCANNER = '#scanWaybillInput';
const FIXTURE = `<!doctype html><html><body>
  <input placeholder="Search Waybill">
  <select aria-label="Scan Type"><option>Misrouted</option><option>Wrong Facility</option></select>
  <div>
    <div><input id="scanWaybillInput" placeholder="Enter/Scan Waybill Number"></div>
    <button id="submit"><span>Scan</span></button>
  </div>
  <output id="scans"></output><div role="status"></div>
  <script>
    const id = 'scanWaybillInput';
    const scans = document.querySelector('#scans');
    const scanner = () => document.getElementById(id);
    const submit = () => {
      const input = scanner();
      if (input.disabled || !input.value) return;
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
    };
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target === scanner()) submit();
    });
    document.querySelector('#submit').addEventListener('click', submit);
    document.querySelector('select').addEventListener('change', () => scanner().focus());
    // Simulate a host render dropping focus before any scan has been submitted.
    const loseInitialFocus = () => setTimeout(() => {
      scanner().blur();
      document.body.dataset.initialBlur = 'done';
    }, 50);
    scanner().addEventListener('click', loseInitialFocus, { once: true });
    document.querySelector('select').addEventListener('change', loseInitialFocus, { once: true });
  </script>
</body></html>`;

for (const start of ['input click', 'Scan Type selection']) {
  test(`retains focus from ${start}, before the first scan`, async () => {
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
      if (start === 'input click') await scan.click();
      else await page.getByLabel('Scan Type').selectOption('Wrong Facility');
      await expect(page.locator('body')).toHaveAttribute('data-initial-blur', 'done');
      await expect(scan).toBeFocused();
      for (const value of ['VL00000001', 'VL00000002', 'VL00000003']) {
        await page.keyboard.type(value);
        if (value === 'VL00000001' && start === 'input click') {
          await page.getByRole('button', { name: 'Scan', exact: true }).click();
        } else {
          await page.keyboard.press('Enter');
        }
        await expect(scan).toBeEnabled();
        await expect(scan).toHaveValue('');
        await expect(scan).toBeFocused();
      }
      await expect(page.locator('#scans')).toHaveText('VL00000001 VL00000002 VL00000003');
      await expect(page.locator('[role="status"]')).toHaveText('Scan failed');

      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Scan', exact: true })).toBeFocused();
      await page.locator('#submit').evaluate((button) => button.blur());
      await expect(scan).not.toBeFocused();
      await page.keyboard.type('VL00000004');
      await page.keyboard.press('Enter');
      await expect(page.locator('#scans')).toHaveText('VL00000001 VL00000002 VL00000003');
    } finally {
      await context.close();
    }
  });
}
