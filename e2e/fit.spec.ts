import { expect, test } from '@playwright/test';

test('przepisy, gotowanie i lista zakupów', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Co dziś gotujemy?' })).toBeVisible();
  await expect(page.locator('.featured img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.featured img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('przepisy.png'), fullPage: true });
  await page.getByRole('button', { name: 'Filtry' }).click();
  await expect(page.getByText('Filtry makro na 100 g')).toBeVisible();
  await page.getByRole('button', { name: 'Filtry' }).click();
  await page.getByRole('link', { name: /Makaron z pomidorami i ziołami/ }).click();
  await expect(page.getByRole('heading', { name: 'Makaron z pomidorami i ziołami' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Razem dla 2 porcji' })).toBeVisible();
  await expect(page.locator('.macro-tile').filter({ hasText: 'Kalorie' })).toContainText('962,86 kcal');
  await expect(page.getByText(/^481,43 kcal · B/)).toBeVisible();
  await page.getByRole('link', { name: 'Dodaj zjedzoną porcję' }).click();
  await expect(page.getByLabel('Zjedzone porcje')).toHaveValue('1');
  await expect(page.locator('.macro-tile').filter({ hasText: 'Kalorie' })).toContainText('481,43 kcal');
  await page.getByRole('link', { name: 'Wróć', exact: true }).click();
  await page.getByRole('button', { name: 'Zwiększ: Liczba porcji' }).click();
  await expect(page.getByLabel('Liczba porcji', { exact: true })).toHaveText('3');
  await page.screenshot({ path: test.info().outputPath('przepis.png'), fullPage: true });
  await page.getByRole('link', { name: 'Rozpocznij gotowanie' }).click();
  await expect(page.getByRole('heading', { name: 'Krok 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Następny krok' }).click();
  await expect(page.getByRole('heading', { name: 'Krok 2' })).toBeVisible();
  await page.getByRole('link', { name: 'Przepis', exact: true }).click();
  await page.getByRole('button', { name: 'Dodaj do listy zakupów' }).click();
  await expect(page.getByRole('heading', { name: 'Lista zakupów' })).toBeVisible();
  const tomato = page.getByRole('checkbox', { name: /Pomidory/ });
  await tomato.click();
  await expect(tomato).toBeChecked();
  await page.reload();
  await expect(tomato).toBeChecked();
});

test('masa gotowego dania przelicza porcję i makro w dzienniku', async ({ page }) => {
  await page.goto('./#/przepis/demo-yoghurt');
  await expect(page.getByText('Na 100 g gotowego dania (szacunek)')).toBeVisible();
  await expect(page.getByText('Szacunkowa masa porcji · 300 g')).toBeVisible();
  await page.getByRole('link', { name: 'Dodaj zjedzoną porcję' }).click();
  await page.getByLabel('Zjedzona masa (g)').fill('150');
  await expect(page.getByLabel('Zjedzone porcje')).toHaveValue('0,5');
  await expect(page.getByText('93,5 kcal', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Dodaj do dziennika' }).click();
  await expect(page.getByRole('heading', { name: 'Jogurt z borówkami' })).toBeVisible();
  await page.getByRole('link', { name: /Jogurt z borówkami/ }).click();
  await expect(page.getByLabel('Zjedzona masa (g)')).toHaveValue('150');
});

test('zjedzona porcja ma niezależny snapshot, a szablon da się ponownie wykorzystać', async ({ page }) => {
  await page.goto('./#/przepis/demo-oat-bowl');
  await page.getByRole('link', { name: 'Dodaj zjedzoną porcję' }).click();
  await page.getByLabel('Zjedzone porcje').fill('0,5');
  await page.getByLabel('Ilość: Jogurt naturalny').fill('90');
  await expect(page.getByText('Zmieniony składnik').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('edycja-posilku.png'), fullPage: true });
  await page.getByRole('button', { name: 'Dodaj do dziennika' }).click();
  await expect(page.getByRole('heading', { name: 'Dziennik' })).toBeVisible();
  await expect(page.getByText('zmieniony skład')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('dziennik.png'), fullPage: true });
  await page.goto('./#/przepis/demo-oat-bowl');
  await expect(page.getByText('150 g', { exact: true })).toBeVisible();
  await page.goto('./#/szablony/nowy');
  await page.getByLabel('Nazwa', { exact: true }).fill('Moja przekąska');
  await page.getByRole('button', { name: 'Z bazy' }).click();
  await page.getByRole('button', { name: /Borówki/ }).click();
  await page.getByRole('button', { name: 'Zapisz szablon' }).click();
  await expect(page.getByRole('link', { name: /Moja przekąska/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('wlasne-posilki.png'), fullPage: true });
  await page.getByRole('link', { name: /Moja przekąska/ }).click();
  await page.getByRole('button', { name: 'Dodaj do dziennika' }).click();
  await expect(page.getByRole('heading', { name: 'Moja przekąska' })).toBeVisible();
});

test('trening zapisuje się po świadomym zakończeniu i tylko raz tego dnia', async ({ page }) => {
  await page.goto('./#/trening');
  await page.getByLabel('Dzień planu').selectOption('Upper');
  await page.screenshot({ path: test.info().outputPath('trening.png'), fullPage: true });
  await page.getByRole('button', { name: 'Rozpocznij trening' }).click();
  const first = page.locator('.workout-layout section').first();
  await expect(first.getByRole('button', { name: 'Edytuj serię 3' })).toBeVisible();
  await expect(first.getByLabel('Ustawienia', { exact: true })).toBeVisible();
  await expect(first.getByLabel('RIR (opcjonalnie)')).toHaveCount(0);
  await first.getByLabel('Ciężar (kg)', { exact: true }).fill('18,75');
  await first.getByLabel('Powtórzenia', { exact: true }).fill('9');
  await first.getByLabel('Powtórzenia', { exact: true }).blur();
  await first.getByLabel('Uwagi do ćwiczenia').fill('Pełna kontrola');
  await first.getByLabel('Uwagi do ćwiczenia').blur();
  await page.reload();
  await expect(first.getByLabel('Ciężar (kg)', { exact: true })).toHaveValue('18,75');
  await expect(first.getByLabel('Uwagi do ćwiczenia')).toHaveValue('Pełna kontrola');
  await first.getByRole('button', { name: 'Zwiększ Powtórzenia' }).click();
  await expect(first.getByLabel('Powtórzenia', { exact: true })).toHaveValue('10');
  await first.getByRole('button', { name: 'Potwierdź serię 1' }).click();
  for (const index of [2, 3]) {
    await first.getByLabel('Ciężar (kg)', { exact: true }).fill('18,75');
    await first.getByRole('button', { name: 'Potwierdź serię ' + index }).click();
  }
  await expect(first.getByRole('button', { name: 'Rozwiń' })).toBeVisible();
  await expect(page.getByText('Wykonane pozycje: 1 z 2')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('serie-i-wariant.png'), fullPage: true });
  await page.getByRole('button', { name: 'Podsumowanie treningu' }).last().click();
  await expect(page.getByRole('button', { name: 'Zakończ trening' })).toBeDisabled();
  await page.getByRole('button', { name: 'Pomiń ćwiczenia bez potwierdzonych serii' }).click();
  await page.getByRole('button', { name: 'Zakończ trening' }).click();
  await expect(page.getByRole('heading', { name: 'Historia treningów' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('historia-sesji.png'), fullPage: true });
  await page.goto('./#/trening');
  await expect(page.getByRole('button', { name: 'Rozpocznij trening' })).toBeDisabled();
  await page.goto('./#/plan');
  await expect(page.getByRole('heading', { name: 'Plan treningowy' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('zarzadzanie-planem.png'), fullPage: true });
  await page.goto('./#/progres/upper-row-0');
  await expect(page.getByRole('img', { name: 'Maksymalny ciężar roboczy w czasie' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('progres.png'), fullPage: true });
});

test('waga pozwala poprawić jedyny pomiar dnia i używać sześciu zakresów', async ({ page }) => {
  await page.goto('./#/waga');
  await expect(page.getByRole('img', { name: 'Wykres masy ciała w kilogramach' })).toBeVisible();
  for (const range of ['7 dni', 'Miesiąc', 'Kwartał', 'Pół roku', 'Rok', '5 lat']) {
    await page.getByRole('button', { name: range, exact: true }).click();
    await expect(page.getByRole('button', { name: range, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await page.screenshot({ path: test.info().outputPath('waga.png'), fullPage: true });
  await page.getByRole('link', { name: 'Dodaj pomiar' }).click();
  await page.getByLabel('Masa (kg)').fill('71,25');
  await page.getByRole('button', { name: 'Zapisz pomiar' }).click();
  await page.getByRole('link', { name: 'Wróć do wagi' }).click();
  await page.getByRole('link', { name: 'Dodaj pomiar' }).click();
  await expect(page.getByLabel('Masa (kg)')).toHaveValue('71,25');
  await page.getByLabel('Masa (kg)').fill('71,5');
  await page.getByRole('button', { name: 'Zapisz pomiar' }).click();
  await page.getByRole('link', { name: 'Wróć do wagi' }).click();
  await expect(page.getByRole('link', { name: /71,5 kg/ })).toHaveCount(1);
});

test('nowy wariant można zapisać i zmienić jego nazwę podczas sesji', async ({ page }) => {
  await page.goto('./#/trening');
  await page.getByLabel('Dzień planu').selectOption('Upper');
  await page.getByRole('button', { name: 'Rozpocznij trening' }).click();
  const first = page.locator('.workout-layout section').first();
  await first.getByRole('button', { name: 'Nowy wariant' }).click();
  await first.getByLabel('Nazwa wariantu').fill('Wiosłowanie na ławce');
  await first.getByLabel('Ustawienia nowego wariantu').fill('Podparcie 2');
  await page.screenshot({ path: test.info().outputPath('nowy-wariant.png'), fullPage: true });
  await first.getByRole('button', { name: 'Dodaj wariant' }).click();
  const selected = first.getByRole('combobox', { name: 'Wariant', exact: true }).locator('option:checked');
  await expect(selected).toHaveText('Wiosłowanie na ławce');
  const id = await selected.getAttribute('value');
  await first.getByRole('button', { name: 'Zmień nazwę' }).click();
  await first.getByLabel('Nazwa wariantu').fill('Wiosłowanie hantlami na ławce');
  await first.getByRole('button', { name: 'Zapisz nazwę' }).click();
  await expect(selected).toHaveText('Wiosłowanie hantlami na ławce');
  await expect(selected).toHaveAttribute('value', id!);
  const sessionUrl = page.url();
  await page.goto('./#/plan');
  await expect(page.getByText('Wiosłowanie hantlami na ławce', { exact: false })).toBeVisible();
  await page.goto(sessionUrl);
  await first.getByLabel('Ciężar (kg)', { exact: true }).fill('27,5');
  await first.getByLabel('Powtórzenia', { exact: true }).fill('12');
  await first.getByRole('button', { name: 'Potwierdź serię 1' }).click();
  await page.getByRole('button', { name: 'Podsumowanie treningu' }).last().click();
  await expect(page.getByText('1 z 3 serii · 27,5 kg × 12')).toBeVisible();
  await page.getByRole('button', { name: 'Pomiń ćwiczenia bez potwierdzonych serii' }).click();
  await page.getByRole('button', { name: 'Zakończ trening' }).click();
  await expect(page.getByText('1 ćwiczenie · Wiosłowanie hantlami na ławce')).toBeVisible();
  await page.getByRole('link', { name: /Wiosłowanie hantlami na ławce/ }).click();
  await expect(page.getByText(/27,5 × 12/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('szczegoly-sesji.png'), fullPage: true });
});

test('powłoka instalowalna pozwala wrócić do lokalnych danych offline', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Co dziś gotujemy?' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const manifest = await page.request.get('./manifest.webmanifest');
  expect(await manifest.json()).toMatchObject({ name: 'Fit', display: 'standalone' });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Offline', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Dziennik', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dziennik' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('offline.png'), fullPage: true });
});
