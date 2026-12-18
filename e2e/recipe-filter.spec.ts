import { expect, test } from '@playwright/test';

test('filtruje przepisy według wszystkich wybranych produktów z bazy', async ({ page }) => {
  await page.goto('./');
  const cards = page.locator('.recipe-card');
  const choose = page.getByRole('button', { name: 'Filtruj po składnikach' });
  const addIngredient = async (query: string, name: RegExp) => {
    await choose.click();
    await page.getByLabel('Znajdź składnik').fill(query);
    await page.getByRole('button', { name }).click();
  };
  await expect(cards).toHaveCount(6);
  await addIngredient('ciecierzyca', /^Ciecierzyca gotowana/);
  await expect(cards).toHaveCount(3);
  const search = page.getByLabel('Szukaj przepisu lub składnika');
  await search.fill('cytryna');
  await expect(cards).toHaveCount(2);
  await addIngredient('ryz', /^Ryż brązowy/);
  await expect(search).toHaveValue('cytryna');
  await expect(cards).toHaveCount(1);
  const matched = page.getByRole('link', { name: /^Ryż z ciecierzycą i cytryną/ });
  await page.getByRole('button', { name: 'Zupy', exact: true }).click();
  await expect(page.getByText('Brak pasujących przepisów')).toBeVisible();
  await page.getByRole('button', { name: 'Wszystkie', exact: true }).click();
  await matched.click();
  await page.locator('main').getByRole('link', { name: 'Przepisy', exact: true }).click();
  await page.reload();
  await expect(matched).toBeVisible();
  await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: 'Usuń z filtra składnik Ryż brązowy' }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole('button', { name: 'Usuń z filtra składnik Ciecierzyca gotowana' }).click();
  await expect(cards).toHaveCount(6);
});
