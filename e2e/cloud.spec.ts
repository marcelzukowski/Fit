import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import type { CloudSnapshot, RecordChange } from '../src/cloudRecords';

const api = 'https://synthetic-fit.supabase.co';
const uid = 'a482005b-8766-4f82-b74e-2b22df000001';
const email = 'owner@example.test';
const password = 'Synthetic-password-123!';
const signedUser = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'owner@example.test',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const bearer = [encode({ alg: 'HS256', typ: 'JWT' }),
  encode({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' }), 'fake-signature'].join('.');

const products = [
  { id: 'rice', name: 'Ryż testowy', kcal: 300 },
  { id: 'carrot', name: 'Marchew testowa', kcal: 50 },
  { id: 'bean', name: 'Fasola testowa', kcal: 100 },
  { id: 'pea', name: 'Groszek testowy', kcal: 80 },
].map(({ id, name, kcal }) => ({
  id, name, unit: 'g', amount: 100, basisUnit: 'g', basisAmount: 100, macro: { kcal, protein: 1, carbs: 10, fat: 0 },
}));
const recipe = {
  id: 'synthetic-recipe', name: 'Przepis testowy', category: 'Obiady', description: 'Przepis do testowania edycji.',
  batch: 1, finalGrams: 320, portionLabel: '1 porcja',
  ingredients: [{ ...products[0], unit: 'g suchego' }, ...products.slice(1, 3)], macro: { kcal: 450, protein: 3, carbs: 30, fat: 0 },
  steps: [{ number: 1, title: 'Krok 1', text: 'Wymieszaj składniki.' }],
};
const meal = {
  id: 'saved-meal', date: '2025-01-10', time: '12:00', name: recipe.name,
  mealType: 'Obiad', sourceType: 'recipe', recipeId: recipe.id, portions: 1,
  original: { ingredients: recipe.ingredients, macro: recipe.macro }, ingredients: recipe.ingredients, macro: recipe.macro,
  modified: false, createdAt: '2025-01-10T12:00:00Z', updatedAt: '2025-01-10T12:00:00Z',
};
const brokenMeal = { ...meal, id: 'meal-with-dry-grams', name: 'Zmieniony posiłek testowy', modified: true,
  macro: { kcal: null, protein: null, carbs: null, fat: null }, ingredients: [
    { ...recipe.ingredients[0], amount: 125 }, products[1],
    { ...products[2], id: 'spice', name: 'Przyprawa', optional: true, amount: null, unit: 'do smaku' },
  ] };

async function open(page: Page) {
  await page.goto('./');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('heading', { name: 'Co dziś gotujemy?', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Synchronizacja na żywo' })).toBeVisible();
}

test('konto po ponownym otwarciu, waga i aktywny trening na dwóch urządzeniach oraz raport ZIP', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const sockets = new Map<WebSocketRoute, { join: string; topic: string }>();
  const savedChanges: RecordChange[][] = [];
  const firstVariant = { id: 'synthetic-variant', positionId: 'synthetic-position', status: 'active', label: 'A', name: 'Ćwiczenie testowe',
    settings: '', equipment: '', technique: '', loadType: 'kg', increment: 2.5, notes: '' };
  const trainingPosition = { id: 'synthetic-position', day: 'Trening A', weekday: '', name: 'Ćwiczenie testowe', order: 1, sets: 1, reps: '12',
    muscle: '', goal: '', rest: '', technique: '', archived: false, variants: [firstVariant] };
  let state: CloudSnapshot = { revision: 1, updated_at: null, records: [
    { kind: 'recipe', id: recipe.id, value: { index: 0.25, value: recipe } },
    { kind: 'meal', id: meal.id, value: meal },
    { kind: 'meal', id: brokenMeal.id, value: brokenMeal },
    ...products.map((product, index): CloudSnapshot['records'][number] => ({
      kind: 'product', id: product.id, value: { index, value: product },
    })),
    { kind: 'position', id: trainingPosition.id, value: trainingPosition },
    ...Array.from({ length: 7 }, (_, index): CloudSnapshot['records'][number] => ({
      kind: 'history', id: String(index + 1), value: {
        number: index + 1, date: '2025-01-02', sessionId: 'historical-test', mode: 'Plan',
        day: 'Trening z długą listą', variantId: 'Wariant ćwiczenia z długą nazwą ' + (index + 1),
        result: '20 kg × 10', loadType: 'kg', sets: [], notes: '', settings: '', status: 'OK',
      },
    })),
  ] };
  let exchanges = 0;
  let holdWorkoutWrite: Promise<void> | undefined;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
  async function connect(context: BrowserContext) {
    await context.route(api + '/**', async route => {
      const request = route.request();
      const path = new URL(request.url());
      const json = (object: unknown, status = 200) => route.fulfill({ json: object, status, headers: cors });
      if (request.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
      if (path.pathname === '/auth/v1/token' && path.searchParams.get('grant_type') === 'password') {
        expect(request.postDataJSON()).toMatchObject({ email, password });
        exchanges++;
        await json({ access_token: bearer, token_type: 'bearer', refresh_token: 'synthetic-refresh', expires_in: 3600, user: signedUser });
        return;
      }
      if (request.headers().authorization !== 'Bearer ' + bearer) {
        await json({ code: '42501', message: 'not authorized' }, 403); return;
      }
      if (path.pathname.endsWith('/fit_cloud_get')) { await json(state); return; }
      if (path.pathname.endsWith('/fit_cloud_apply')) {
        const { p_expected_revision: expected, p_changes: changes } = request.postDataJSON() as { p_expected_revision: number; p_changes: RecordChange[] };
        if (changes.some(change => change.kind === 'workout')) await holdWorkoutWrite;
        if (expected !== state.revision) { await json({ applied: false, revision: state.revision, updated_at: state.updated_at }); return; }
        savedChanges.push(changes);
        const keyOf = ({ kind, id }: { kind: string; id: string }) => kind + ':' + id;
        const records = new Map(state.records.map(record => [keyOf(record), record]));
        for (const change of changes) {
          if ('remove' in change) records.delete(keyOf(change));
          else records.set(keyOf(change), change);
        }
        state = { revision: state.revision + 1, updated_at: new Date().toISOString(), records: [...records.values()] };
        await json({ applied: true, revision: state.revision, updated_at: state.updated_at });
        for (const [socket, { join, topic }] of sockets) {
          socket.send(JSON.stringify([join, null, topic, 'postgres_changes', {
            ids: [11], data: { schema: 'public', table: 'fit_cloud_workspaces', type: 'UPDATE', record: {}, old_record: {} },
          }]));
        }
        return;
      }
      await route.fulfill({ status: 404, headers: cors });
    });
    await context.routeWebSocket('wss://synthetic-fit.supabase.co/**', socket => {
      socket.onClose(() => sockets.delete(socket));
      socket.onMessage(raw => {
        const [join, ref, topic, event, payload] = JSON.parse(String(raw));
        if (event === 'phx_join') {
          const filters = payload.config.postgres_changes;
          expect(filters[0]).toMatchObject({ table: 'fit_cloud_workspaces', filter: 'owner_id=eq.' + uid });
          sockets.set(socket, { join, topic });
          socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: {
            postgres_changes: filters.map((filter: object) => ({ ...filter, id: 11 })),
          } }]));
        } else if (event === 'heartbeat' || event === 'phx_leave') {
          socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        }
      });
    });
  }
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await connect(page.context());
    await connect(other);
    const phone = await other.newPage();
    await open(page);
    // The second context navigates to the same origin and keeps its own login.
    await phone.goto(page.url());
    await phone.getByLabel('E-mail').fill(email);
    await phone.getByLabel('Hasło').fill(password);
    await phone.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(phone.getByRole('link', { name: 'Synchronizacja na żywo' })).toBeVisible();
    await phone.getByRole('link', { name: 'Waga', exact: true }).click();
    await page.getByRole('link', { name: 'Waga', exact: true }).click();
    await page.getByRole('link', { name: 'Dodaj pomiar' }).click();
    await page.getByLabel('Masa (kg)').fill('71,25');
    await page.getByRole('button', { name: 'Zapisz pomiar' }).click();
    await expect(phone.getByRole('link', { name: /71,25 kg/ })).toHaveCount(1, { timeout: 5000 });
    await phone.getByRole('link', { name: 'Trening', exact: true }).click();
    await page.getByRole('link', { name: 'Trening', exact: true }).click();
    await page.getByRole('button', { name: 'Rozpocznij trening' }).click();
    await expect(phone.getByRole('link', { name: 'Wznów' })).toBeVisible({ timeout: 5000 });
    await phone.getByRole('link', { name: 'Wznów' }).click();
    await expect(phone.getByRole('button', { name: 'Podsumowanie treningu' }).last()).toBeVisible();
    const restored = { ...firstVariant, id: 'restored-variant', label: 'B', name: 'Odzyskany wariant' };
    state = { ...state, revision: state.revision + 1, records: [
      ...state.records.map(record => record.kind === 'position' && record.id === trainingPosition.id
        ? { ...record, value: { ...trainingPosition, variants: [firstVariant, restored] } } : record),
      { kind: 'history', id: '8', value: { number: 8, date: '2025-01-03', sessionId: 'synthetic-prior-workout', mode: 'Plan',
        day: 'Trening A', variantId: firstVariant.id, result: '35 kg × 10,5', loadType: 'kg',
        sets: [{ kg: 35, reps: 10.5, rir: null }], notes: '', settings: '', status: 'Potwierdzony' } },
    ] };
    await phone.reload();
    await page.reload();
    await expect(phone.getByRole('button', { name: 'Podsumowanie treningu' }).last()).toBeVisible();
    await expect(phone.getByRole('option', { name: 'Odzyskany wariant', exact: true })).toHaveCount(1);
    await expect(phone.getByText(/Poprzednio.*35 kg × 10,5/)).toBeVisible();
    await phone.setViewportSize({ width: 320, height: 720 });
    const suggestedLoad = phone.getByLabel('Ciężar (kg)', { exact: true });
    const applySuggestion = phone.getByRole('button', { name: 'Wstaw propozycję do niepotwierdzonych serii' });
    await expect(suggestedLoad).toHaveValue('');
    await applySuggestion.click();
    await expect(suggestedLoad).toHaveValue('35');
    await expect(applySuggestion).toBeDisabled();
    await suggestedLoad.tap();
    const initialPosition = await suggestedLoad.evaluate(input => ({ top: input.getBoundingClientRect().top, scroll: window.scrollY }));
    await suggestedLoad.fill('36');
    await phone.getByRole('button', { name: 'Zwiększ Ciężar (kg)', exact: true }).tap();
    await expect(suggestedLoad).toHaveValue('38,5');
    await expect(applySuggestion).toBeEnabled();
    expect(await suggestedLoad.evaluate(input => ({ top: input.getBoundingClientRect().top, scroll: window.scrollY }))).toEqual(initialPosition);
    await expect(page.getByLabel('Ciężar (kg)', { exact: true })).toHaveValue('38,5');
    expect(exchanges).toBe(2);
    await expect(page.getByLabel('Powtórzenia', { exact: true })).toHaveValue('12');
    await expect(phone.getByRole('link', { name: 'Zobacz progres' })).toBeVisible();
    await expect(phone.getByRole('textbox', { name: 'Ustawienia', exact: true })).toHaveCSS('font-size', '16px');
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await phone.evaluate(() => document.dispatchEvent(new Event('gesturestart', { cancelable: true })))).toBe(false);
    await phone.getByRole('link', { name: 'Zobacz progres' }).click();
    await phone.getByRole('link', { name: 'Sesja treningowa' }).click();
    await page.getByRole('button', { name: 'Nowy wariant' }).click();
    await page.getByLabel('Nazwa wariantu').fill('Wariant testowy');
    await page.getByRole('button', { name: 'Dodaj wariant' }).click();
    const variantSelect = phone.getByRole('combobox', { name: 'Wariant', exact: true });
    const newOption = variantSelect.getByRole('option', { name: /Wariant testowy/ });
    await expect(newOption).toHaveJSProperty('selected', true);
    const variantId = await variantSelect.inputValue();
    await page.getByRole('button', { name: 'Edytuj wariant' }).click();
    await page.getByLabel('Nazwa wariantu').fill('Nazwany wariant testowy');
    await page.getByLabel('Ustawienia wariantu').fill('Siedzisko 4');
    await page.getByLabel('Skok ciężaru (kg)').fill('1,25');
    await page.getByRole('button', { name: 'Zapisz wariant' }).click();
    await expect(variantSelect.getByRole('option', { name: /Nazwany wariant testowy/ })).toHaveJSProperty('selected', true);
    await expect(variantSelect).toHaveValue(variantId);
    await expect(phone.getByLabel('Ustawienia', { exact: true })).toHaveValue('Siedzisko 4');
    expect(state.records.find(record => record.id === 'synthetic-position')).toMatchObject({
      value: { variants: expect.arrayContaining([expect.objectContaining({ id: variantId, name: 'Nazwany wariant testowy', settings: 'Siedzisko 4', increment: 1.25 })]) },
    });
    const load = phone.getByLabel('Ciężar (kg)', { exact: true });
    const plus = phone.getByRole('button', { name: 'Zwiększ Ciężar (kg)', exact: true });
    await load.scrollIntoViewIfNeeded();
    await load.tap();
    const scrollBefore = await phone.evaluate(() => window.scrollY);
    await load.fill('25');
    expect(await phone.evaluate(() => window.scrollY)).toBe(scrollBefore);
    let releaseWorkoutWrite = () => {};
    holdWorkoutWrite = new Promise<void>(resolve => { releaseWorkoutWrite = resolve; });
    try {
      await plus.tap();
      await expect(load).toBeFocused();
      await expect(load).toHaveValue('26,25');
      await expect(phone.getByRole('link', { name: '1 do zapisu', exact: true })).toBeVisible();
      expect(await phone.evaluate(() => window.scrollY)).toBe(scrollBefore);
    } finally { releaseWorkoutWrite(); holdWorkoutWrite = undefined; }
    await expect(page.getByLabel('Ciężar (kg)', { exact: true })).toHaveValue('26,25');
    await page.getByRole('button', { name: 'Potwierdź serię 1' }).click();
    await expect(phone.getByText(/26,25 kg × 12/)).toBeVisible({ timeout: 5000 });
    await page.getByRole('link', { name: 'Więcej', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: /Ustawienia/ }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Pobierz raport' }).click();
    const file = await download;
    const zip = unzipSync(new Uint8Array(await readFile(await file.path())));
    expect(JSON.parse(strFromU8(zip['fit.json'])).data).toMatchObject({
      tracker: { weights: [{ kg: 71.25 }] },
      workout: { results: { 'synthetic-position': { sets: [{ reps: 12, kg: 26.25 }] } } },
    });
    expect(strFromU8(zip['fit.json'])).not.toContain('synthetic-refresh');
    await page.getByRole('link', { name: 'Trening', exact: true }).click();
    await phone.getByRole('button', { name: 'Podsumowanie treningu' }).last().click();
    await phone.getByRole('button', { name: 'Zakończ trening' }).click();
    await expect(page.getByText('Na dziś jest już zapisana sesja.')).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('link', { name: 'Wznów' })).toHaveCount(0);

    await phone.setViewportSize({ width: 320, height: 720 });
    const historyRow = phone.getByRole('link', { name: /Trening z długą listą.*Szczegóły/ });
    await expect(historyRow).toBeVisible();
    const label = historyRow.getByText('Szczegóły', { exact: true });
    const layout = await label.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        lines: range.getClientRects().length,
        fits: element.getBoundingClientRect().right <= document.documentElement.clientWidth,
      };
    });
    expect(layout).toEqual({ lines: 1, fits: true });
    await historyRow.click();
    await expect(phone.getByRole('heading', { name: 'Zapisana sesja' })).toBeVisible();

    await page.goto('./#/przepis/' + recipe.id);
    await phone.getByRole('link', { name: 'Przepisy', exact: true }).click();
    await phone.getByRole('link', { name: /Przepis testowy/ }).click();
    await phone.getByRole('link', { name: 'Edytuj przepis' }).click();
    const save = phone.getByRole('button', { name: 'Zapisz przepis' });
    const batchWeight = phone.getByLabel('Masa całego gotowego dania (g)');
    await expect(batchWeight).toHaveValue('320');
    await batchWeight.fill('345');
    await save.click();
    await expect(page.getByText('Masa porcji · 345 g')).toBeVisible({ timeout: 5000 });
    await phone.getByRole('link', { name: 'Edytuj przepis' }).click();
    await expect(save).toBeDisabled();
    await phone.getByLabel('Ilość: Ryż testowy').fill('0');
    await expect(batchWeight).toHaveValue('');
    await expect(save).toBeDisabled();
    await phone.getByLabel('Ilość: Ryż testowy').fill('50,5');
    await phone.getByRole('button', { name: 'Podmień Marchew testowa' }).click();
    await phone.getByLabel('Znajdź składnik').fill('groszek');
    await phone.getByRole('button', { name: /Groszek testowy/ }).click();
    await phone.getByLabel('Ilość: Groszek testowy').fill('25');
    await phone.getByRole('button', { name: 'Usuń Fasola testowa' }).click();
    await phone.getByRole('button', { name: 'Dodaj składnik' }).click();
    await phone.getByLabel('Znajdź składnik').fill('marchew');
    await phone.getByRole('button', { name: /Marchew testowa/ }).click();
    await expect(save).toBeDisabled();
    await phone.getByLabel('Ilość: Marchew testowa').fill('40');
    await expect(phone.getByText('191,5', { exact: false }).first()).toBeVisible();
    await phone.screenshot({ path: test.info().outputPath('edytor-przepisu.png'), fullPage: true });
    await save.click();
    await expect(phone.getByRole('heading', { name: recipe.name })).toBeVisible();
    await expect(page.getByText(/50,5 g/)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Fasola testowa', { exact: true })).toHaveCount(0);
    expect(state.records.find(record => record.id === recipe.id)).toMatchObject({ value: {
      index: 0.25, value: { macro: { kcal: 191.5 }, finalGrams: null },
    } });
    expect(state.records.find(record => record.id === meal.id)?.value).toEqual(meal);

    await phone.getByRole('link', { name: 'Dodaj zjedzoną porcję' }).click();
    await phone.getByLabel('Ilość: Ryż testowy').fill('60');
    await expect(phone.locator('.macro-tile').filter({ hasText: 'Kalorie' })).toContainText('220 kcal');
    await phone.getByRole('button', { name: 'Dodaj do dziennika' }).click();
    await expect(phone.getByRole('heading', { name: 'Dziennik' })).toBeVisible();

    await phone.goto('./#/posilek/' + brokenMeal.id);
    const calories = phone.locator('.macro-tile').filter({ hasText: 'Kalorie' });
    await expect(calories).toContainText('425 kcal');
    await phone.locator('.ingredient-edit').filter({ hasText: 'Marchew testowa' }).getByRole('button', { name: 'Podmień' }).click();
    await phone.getByLabel('Znajdź składnik').fill('groszek');
    await phone.getByRole('button', { name: /Groszek testowy/ }).click();
    await expect(calories).toContainText('455 kcal');
    await phone.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(phone.getByRole('heading', { name: 'Dziennik' })).toBeVisible();
    await expect(phone.getByText(/^455 kcal · B/)).toBeVisible();
    await expect.poll(() => state.records.find(record => record.id === brokenMeal.id)?.value).toMatchObject({
      macro: { kcal: 455 }, original: brokenMeal.original,
    });

    await page.goto('./#/skladniki');
    await page.getByRole('button', { name: 'Dodaj składnik do bazy', exact: true }).click();
    await page.getByLabel('Nazwa składnika').fill('Nasiona testowe');
    await page.getByLabel('Kalorie (kcal)').fill('123');
    await page.getByLabel('Białko (g)').fill('5');
    await page.getByLabel('Węglowodany (g)').fill('6');
    await page.getByLabel('Tłuszcz (g)').fill('7');
    await page.getByRole('button', { name: 'Zapisz składnik w bazie' }).click();
    await expect(page.getByText('Nasiona testowe', { exact: true })).toBeVisible();
    await expect.poll(() => state.records.some(record => record.kind === 'product' && JSON.stringify(record.value).includes('Nasiona testowe'))).toBe(true);
    const seedProduct = state.records.find(record => record.kind === 'product' && JSON.stringify(record.value).includes('Nasiona testowe'))!;
    await page.getByRole('button', { name: 'Edytuj składnik Nasiona testowe', exact: true }).click();
    await expect(page.getByLabel('Nazwa składnika')).toHaveValue('Nasiona testowe');
    await expect(page.getByLabel('Ilość bazowa')).toHaveValue('100');
    await expect(page.getByLabel('Kalorie (kcal)')).toHaveValue('123');
    await page.getByLabel('Nazwa składnika').fill('Nasiona testowe prażone');
    const saveProductEdit = page.getByRole('button', { name: 'Zapisz zmiany składnika' });
    await page.getByLabel('Ilość bazowa').fill('0');
    await expect(saveProductEdit).toBeDisabled();
    await page.getByLabel('Ilość bazowa').fill('120');
    await page.getByLabel('Kalorie (kcal)').fill('180');
    await saveProductEdit.click();
    await expect(page.getByText('Nasiona testowe prażone', { exact: true })).toBeVisible();
    await expect.poll(() => state.records.find(record => record.kind === 'product' && record.id === seedProduct.id)?.value).toMatchObject({
      value: { name: 'Nasiona testowe prażone', amount: 120, basisAmount: 120, macro: { kcal: 180 } },
    });

    await phone.getByRole('link', { name: 'Dodaj posiłek', exact: true }).click();
    await expect(phone.getByRole('button', { name: 'Przepis z książki', exact: true })).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Wpis ręczny', exact: true })).toHaveCount(0);
    await phone.getByRole('button', { name: 'Pojedynczy produkt', exact: true }).click();
    await phone.getByLabel('Znajdź składnik').fill('nasiona');
    await phone.getByRole('button', { name: /Nasiona testowe prażone/ }).click();
    await expect(phone.getByRole('button', { name: 'Z bazy', exact: true })).toHaveCount(0);
    await phone.getByLabel('Ilość: Nasiona testowe prażone').fill('50');
    await expect(calories).toContainText('75 kcal');
    await phone.getByRole('button', { name: 'Dodaj do dziennika' }).click();
    await expect(phone.getByRole('heading', { name: 'Nasiona testowe prażone', exact: true })).toBeVisible();

    const addOwnMeal = async (name: string) => {
      await phone.getByRole('link', { name: 'Dodaj posiłek', exact: true }).click();
      await phone.getByRole('button', { name: 'Własny przepis na dziś' }).click();
      await phone.getByLabel('Nazwa', { exact: true }).fill(name);
      await phone.getByRole('button', { name: 'Z bazy', exact: true }).click();
      await phone.getByLabel('Znajdź składnik').fill('nasiona');
      await phone.getByRole('button', { name: /Nasiona testowe/ }).click();
      await expect(phone.getByRole('group', { name: 'Etapy przygotowania' })).toHaveCount(0);
    };
    await addOwnMeal('Jednorazowy posiłek testowy');
    await phone.getByRole('button', { name: 'Dodaj do dziennika' }).click();
    await expect(phone.getByRole('heading', { name: 'Jednorazowy posiłek testowy' })).toBeVisible();
    expect(state.records.some(record => record.kind === 'recipe' && JSON.stringify(record.value).includes('Jednorazowy posiłek testowy'))).toBe(false);

    const savedRecipeName = 'Przepis na dziś testowy';
    await addOwnMeal(savedRecipeName);
    await phone.getByLabel('Zjedzone porcje').fill('2');
    await phone.getByLabel('Ilość: Nasiona testowe prażone').fill('80');
    const saveToBook = phone.getByRole('checkbox', { name: 'Zapisz też w książce przepisów' });
    await saveToBook.click();
    await phone.getByRole('button', { name: 'Dodaj do dziennika' }).click();
    await expect(phone.getByRole('alert')).toHaveText('Dodaj co najmniej jeden etap przygotowania, aby zapisać przepis w książce.');
    await phone.getByRole('textbox', { name: 'Krok 1', exact: true }).fill('Odmierz składnik.');
    await phone.getByRole('button', { name: 'Dodaj krok' }).click();
    await phone.getByRole('textbox', { name: 'Krok 2', exact: true }).fill('Wymieszaj.');
    await saveToBook.click();
    await expect(phone.getByRole('group', { name: 'Etapy przygotowania' })).toHaveCount(0);
    await saveToBook.click();
    await expect(phone.getByRole('textbox', { name: 'Krok 2', exact: true })).toHaveValue('Wymieszaj.');
    await phone.getByRole('button', { name: 'Dodaj do dziennika' }).click();
    await expect(phone.getByRole('heading', { name: savedRecipeName })).toBeVisible();
    await expect.poll(() => savedChanges.some(changes => changes.some(change => change.kind === 'recipe' && JSON.stringify(change).includes(savedRecipeName)) &&
      changes.some(change => change.kind === 'meal' && JSON.stringify(change).includes(savedRecipeName)))).toBe(true);
    await page.goto('./#/');
    await page.getByRole('link', { name: new RegExp(savedRecipeName) }).click();
    await expect(page.getByRole('heading', { name: savedRecipeName })).toBeVisible();
    await expect(page.getByText('40 g', { exact: true })).toBeVisible();
    await expect(page.getByText('Odmierz składnik.')).toBeVisible();
    await expect(page.getByText('Wymieszaj.')).toBeVisible();
  } finally {
    await other.close();
  }
});
