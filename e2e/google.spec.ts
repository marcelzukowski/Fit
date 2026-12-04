import { expect, test } from '@playwright/test';
import { diaryHeaders } from '../src/diary';

test('autoryzacja, zapis oczekujący i bezpieczne ponowienie po niejednoznacznej odpowiedzi', async ({ page }) => {
  const sources = ['demo-book-source-001', 'demo-diary-source-002', 'demo-tracker-source-003'];
  let meals: unknown[][] = [diaryHeaders.Posiłki.split(',')];
  let didWrite = 0;
  let unreadable = false;
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.google={accounts:{oauth2:{initTokenClient(c){return {requestAccessToken(){c.callback({access_token:"test-only",expires_in:3600,scope:c.scope})}}}}}};',
  }));
  await page.route('https://sheets.googleapis.com/v4/spreadsheets/**', async route => {
    const url = new URL(route.request().url()), request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, POST, OPTIONS' } });
    const role = sources.findIndex(id => url.pathname.includes(id));
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status, headers });
    if (url.pathname.endsWith(':batchUpdate')) {
      expect(role).toBe(1);
      const payload = request.postDataJSON() as { requests: { appendCells: { rows: { values: { userEnteredValue?: Record<string, unknown> }[] }[] } }[] };
      didWrite++;
      meals = [...meals, ...payload.requests[0].appendCells.rows.map(row => row.values.map(cell =>
        cell.userEnteredValue ? Object.values(cell.userEnteredValue)[0] : null))];
      unreadable = true;
      return reply({ error: 'Test error after accepting batch' }, 503);
    }
    const names = role === 0 ? ['Spis przepisów', 'Baza składników', 'Karta'] : role === 1 ? Object.keys(diaryHeaders) : ['Plan', 'Warianty', 'Historia siłowa', 'Masa ciała'];
    if (!url.pathname.endsWith('/values:batchGet')) return reply({ sheets: names.map((title, i) => ({ properties: { title, sheetId: i + 1, gridProperties: { rowCount: 100, columnCount: 26 } } })) });
    if (unreadable && role === 1) return reply({}, 503);
    const rows = url.searchParams.getAll('ranges').map(range => {
      const title = range.slice(1).split("'!")[0];
      if (title === 'Posiłki') return meals;
      if (title in diaryHeaders) return [diaryHeaders[title as keyof typeof diaryHeaders].split(',')];
      if (title === 'Spis przepisów') return [[], [], ['Danie', '', '', '', '', '', '', 'Kategoria'],
        [url.searchParams.get('valueRenderOption') === 'FORMULA' ? '=HYPERLINK("#gid=3";"Makaron testowy")' : 'Makaron testowy', '1 porcja', 150, 6, 15, 3, '1 porcja', 'Obiady']];
      if (title === 'Karta') return [['Karta'], ['', '', '', '', '', '', '', 1], [], [], ['Opis'],
        ['Składnik', 'Ilość batch', 'Jednostka'], ['Testowy składnik', 100, 'g', 100, '', '', 'i1'], [], ['Przygotowanie'], [1, 'Wymieszaj.']];
      if (title === 'Baza składników') return [[], [], ['ID', 'Produkt', '', '', 'Baza makro', '', '', '', '', '', '', 'Dzielnik'], ['i1', 'Testowy składnik', '', '', '100 g', 150, 6, 15, 3, '', '', 100]];
      const heading = title === 'Plan' ? ['', '', '', '', '', '', '', 'ID wariantu'] : title === 'Warianty' ? ['ID wariantu'] :
        title === 'Historia siłowa' ? ['', '', 'Sesja'] : ['Data', 'Masa (kg)'];
      return [[], [], [], [], [], heading];
    });
    return reply({ valueRanges: rows.map(values => ({ values })) });
  });

  await page.goto('./#/ustawienia');
  await page.getByRole('button', { name: 'Google Sheets', exact: true }).click();
  await page.getByLabel('Identyfikator klienta Google OAuth').fill('synthetic.apps.googleusercontent.com');
  await page.getByLabel('Książka przepisów', { exact: true }).fill(sources[0]);
  await page.getByLabel('Dziennik żywieniowy', { exact: true }).fill(sources[1]);
  await page.getByLabel('Tracker treningu i wagi', { exact: true }).fill(sources[2]);
  await page.getByRole('button', { name: 'Połącz z Google' }).click();
  await expect(page.getByText('Odczyt trzech arkuszy potwierdzony.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Dziennik', exact: true }).click();
  await page.getByRole('link', { name: 'Dodaj posiłek' }).first().click();
  await page.getByRole('button', { name: 'Wpis ręczny', exact: true }).click();
  await page.getByLabel('Nazwa', { exact: true }).fill('Prywatny test syntetyczny');
  for (const [label, value] of [['Kalorie (kcal)', '420'], ['Białko (g)', '25'], ['Węglowodany (g)', '35'], ['Tłuszcz (g)', '12']]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Dodaj do dziennika' }).click();
  await expect(page.getByText('1 zapis oczekuje')).toBeVisible();
  await expect(page.getByText(/Google Sheets zwrócił błąd 503/)).toBeVisible();
  await expect(page.getByText('Zapis potwierdzony w Google Sheets.')).toHaveCount(0);
  expect(didWrite).toBe(1);
  await page.getByRole('link', { name: 'Sprawdź kolejkę' }).click();
  unreadable = false;
  await page.getByRole('button', { name: 'Ponów zapis' }).click();
  await expect(page.getByText('Zapis potwierdzony w Google Sheets.')).toBeVisible();
  expect(didWrite).toBe(1);
  await page.getByRole('link', { name: 'Dziennik', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prywatny test syntetyczny' })).toBeVisible();
});
