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

async function open(page: Page) {
  await page.goto('./');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('heading', { name: 'Co dziś gotujemy?', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Synchronizacja na żywo' })).toBeVisible();
}

test('konto po ponownym otwarciu, waga i aktywny trening na dwóch urządzeniach oraz raport ZIP', async ({ page, browser }) => {
  const sockets = new Map<WebSocketRoute, { join: string; topic: string }>();
  let state: CloudSnapshot = { revision: 1, updated_at: null, records: [
    { kind: 'position', id: 'synthetic-position', value: {
      id: 'synthetic-position', day: 'Trening A', weekday: '', name: 'Ćwiczenie testowe', order: 1, sets: 1, reps: '12',
      muscle: '', goal: '', rest: '', technique: '', archived: false, variants: [
        { id: 'synthetic-variant', positionId: 'synthetic-position', status: 'active', label: 'A', name: 'Ćwiczenie testowe',
          settings: '', equipment: '', technique: '', loadType: 'kg', increment: 2.5, notes: '' },
      ],
    } },
    ...Array.from({ length: 7 }, (_, index): CloudSnapshot['records'][number] => ({
      kind: 'history', id: String(index + 1), value: {
        number: index + 1, date: '2025-01-02', sessionId: 'historical-test', mode: 'Plan',
        day: 'Trening z długą listą', variantId: 'Wariant ćwiczenia z długą nazwą ' + (index + 1),
        result: '20 kg × 10', loadType: 'kg', sets: [], notes: '', settings: '', status: 'OK',
      },
    })),
  ] };
  let exchanges = 0;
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
        if (expected !== state.revision) { await json({ applied: false, revision: state.revision, updated_at: state.updated_at }); return; }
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
    await expect(phone.getByRole('button', { name: 'Podsumowanie' })).toBeVisible();
    await phone.reload();
    await expect(phone.getByRole('button', { name: 'Podsumowanie' })).toBeVisible();
    expect(exchanges).toBe(2);
    await page.getByRole('button', { name: 'Dodaj serię' }).click();
    await page.getByLabel('Ciężar (kg)').fill('27,5');
    await page.getByLabel('Powtórzenia').fill('12');
    await expect(phone.getByLabel('Powtórzenia')).toHaveValue('12', { timeout: 5000 });
    await expect(phone.getByLabel('Ciężar (kg)')).toHaveValue('27,5', { timeout: 5000 });
    await page.getByRole('link', { name: 'Więcej', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: /Ustawienia/ }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Pobierz raport' }).click();
    const file = await download;
    const zip = unzipSync(new Uint8Array(await readFile(await file.path())));
    expect(JSON.parse(strFromU8(zip['fit.json'])).data).toMatchObject({
      tracker: { weights: [{ kg: 71.25 }] },
      workout: { results: { 'synthetic-position': { sets: [{ reps: 12, kg: 27.5 }] } } },
    });
    expect(strFromU8(zip['fit.json'])).not.toContain('synthetic-refresh');
    await page.getByRole('link', { name: 'Trening', exact: true }).click();
    await phone.getByRole('button', { name: 'Podsumowanie' }).click();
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
  } finally {
    await other.close();
  }
});
