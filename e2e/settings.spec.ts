import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('importuje i eksportuje prywatną konfigurację Google Sheets na urządzenie', async ({ page }) => {
  await page.addInitScript(() => {
    let authorizationAttempts = 0;
    Object.assign(window, {
      google: { accounts: { oauth2: { initTokenClient: () => ({ requestAccessToken: () => { authorizationAttempts++; } }) } } },
      fitTestAuthorizationAttempts: () => authorizationAttempts,
    });
  });
  let googleRequests = 0;
  await page.route('https://accounts.google.com/**', async route => {
    googleRequests++;
    await route.fulfill({ status: 204, body: '' });
  });
  await page.route('https://sheets.googleapis.com/**', async route => {
    googleRequests++;
    await route.fulfill({ status: 204, body: '' });
  });

  await page.goto('./#/ustawienia');
  await page.getByRole('button', { name: 'Google Sheets', exact: true }).click();

  const config = {
    version: 1,
    clientId: 'synthetic.apps.googleusercontent.com',
    book: 'https://docs.google.com/spreadsheets/d/demo-book-source-001/edit?gid=0',
    diary: 'https://docs.google.com/spreadsheets/d/demo-diary-source-002/edit',
    tracker: 'https://docs.google.com/spreadsheets/d/demo-tracker-source-003/edit',
    ignored: 'should not be exported',
  };
  const configFile = (name: string, value: unknown) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  });
  const fileInput = page.getByLabel('Plik konfiguracji Fit');
  await fileInput.setInputFiles(configFile('fit-konfiguracja.json', config));

  await expect(page.getByText('Konfiguracja została wczytana.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Identyfikator klienta Google OAuth')).toHaveValue(config.clientId);
  await expect(page.getByLabel('Książka przepisów', { exact: true })).toHaveValue('demo-book-source-001');
  await expect(page.getByLabel('Dziennik żywieniowy', { exact: true })).toHaveValue('demo-diary-source-002');
  await expect(page.getByLabel('Tracker treningu i wagi', { exact: true })).toHaveValue('demo-tracker-source-003');

  await fileInput.setInputFiles(configFile('invalid.json', { version: 2, clientId: 'should-not-apply' }));
  await expect(page.getByText('Nieprawidłowy plik konfiguracji Fit.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Identyfikator klienta Google OAuth')).toHaveValue(config.clientId);
  await expect(page.getByLabel('Książka przepisów', { exact: true })).toHaveValue('demo-book-source-001');
  await expect(page.getByLabel('Dziennik żywieniowy', { exact: true })).toHaveValue('demo-diary-source-002');
  await expect(page.getByLabel('Tracker treningu i wagi', { exact: true })).toHaveValue('demo-tracker-source-003');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Pobierz konfigurację', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('fit-konfiguracja.json');
  const downloadedConfig = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(downloadedConfig).toEqual({
    version: 1,
    clientId: config.clientId,
    book: 'demo-book-source-001',
    diary: 'demo-diary-source-002',
    tracker: 'demo-tracker-source-003',
  });
  expect(googleRequests).toBe(0);
  expect(await page.evaluate(() => (window as Window & { fitTestAuthorizationAttempts?: () => number }).fitTestAuthorizationAttempts?.())).toBe(0);
});
