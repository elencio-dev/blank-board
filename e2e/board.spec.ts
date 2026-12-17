import { expect, test, type Page } from '@playwright/test';

const board = (page: Page) => page.getByTestId('canvas');

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => {
    if (m.type() === 'error') throw new Error(`console error: ${m.text()}`);
  });
  await page.goto('/');
  await expect(board(page)).toBeVisible();
});

test('opens with no errors (the Content-Security-Policy blocks nothing we need)', async ({ page }) => {
  await expect(page.getByText('Quadro com fórmulas').first()).toBeVisible();
});

test('the board focus ring (for keyboard users) is a thin line, not a loud frame', async ({ page }) => {
  await page.keyboard.press('Shift'); // makes the browser treat focus as keyboard focus
  await board(page).focus();
  const ring = await board(page).evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), focusVisible: el.matches(':focus-visible') };
  });
  expect(ring.focusVisible).toBe(true);
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeLessThanOrEqual(1);
});

test('draws a rectangle and writes inside it with a double click', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [300, 250], [560, 360]);
  await page.mouse.dblclick(430, 305);
  await page.getByLabel('Texto da forma').fill('Gateway');
  await page.keyboard.press('Control+Enter');
  await expect(board(page).locator('text', { hasText: 'Gateway' })).toBeVisible();
});

test('a formula is typed and drawn (MathJax loads under the policy)', async ({ page }) => {
  await page.keyboard.press('f');
  await page.mouse.click(500, 300);
  await page.getByLabel('Fórmula em LaTeX').fill('\\frac{a}{b}');
  await page.getByRole('button', { name: 'Inserir' }).click();
  await expect(board(page).locator('[data-formula-state]')).toHaveCount(0);
  await expect(board(page).locator('g path').first()).toBeVisible();
});

test('an icon, dashed style, and a reload that remembers the board', async ({ page }) => {
  await page.getByRole('button', { name: 'Ícones' }).click();
  await page.getByRole('menuitem', { name: 'Banco de dados' }).click();
  await page.getByRole('button', { name: 'Tracejado' }).click();
  await expect(board(page).locator('g[stroke-dasharray], path[stroke-dasharray]')).toHaveCount(0); // icons draw plain strokes
  await page.waitForTimeout(600); // the autosave waits a moment
  await page.reload();
  await expect(board(page).locator('g[transform$="scale(2.6666666666666665)"]')).toHaveCount(1);
});

const saved = (page: Page) =>
  page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('quadro-com-formulas:v2')!);
    return JSON.parse(raw.workspaces[0].scene).elements as Array<{ type: string; x: number; y: number }>;
  });

test('moving a frame takes what is inside it along', async ({ page }) => {
  await page.getByRole('button', { name: 'Mais ferramentas' }).click();
  await page.getByRole('menuitem', { name: /Moldura/ }).click();
  await drag(page, [450, 200], [900, 520]); // clear of the properties panel on the left
  await page.keyboard.press('r');
  await drag(page, [550, 300], [650, 360]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const before = await saved(page);
  await drag(page, [700, 200], [800, 260]); // the frame's top border
  await page.waitForTimeout(500);
  const after = await saved(page);
  expect(before.map((e) => e.type)).toEqual(['frame', 'rectangle']);
  expect(after.map((e) => [Math.round(e.x - before[after.indexOf(e)]!.x), Math.round(e.y - before[after.indexOf(e)]!.y)])).toEqual([[100, 60], [100, 60]]);
});

test('the text box fits its text, and text copied elsewhere pastes straight onto the board', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.keyboard.press('t');
  await page.mouse.click(500, 300);
  const box = page.getByLabel('Texto do quadro');
  await box.fill('Uma frase razoavelmente comprida para editar');
  const fits = await box.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Escape');
  await page.evaluate(() => navigator.clipboard.writeText('colado de fora'));
  await page.keyboard.press('Control+v');
  await expect(board(page).locator('text', { hasText: 'colado de fora' })).toBeVisible();
});

test('the links panel opens beside the board and a link is added with one field', async ({ page }) => {
  await page.getByRole('button', { name: /^Links ao lado do quadro/ }).click();
  const panel = page.getByRole('complementary', { name: 'Links de estudo' });
  await expect(panel).toBeVisible();
  await panel.getByLabel('Novo link').fill('nist.gov/aes');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('link', { name: 'nist.gov' })).toBeVisible();
  await expect(board(page)).toBeVisible();
});

test('the Ícones and ⋮ menus never show together', async ({ page }) => {
  await page.getByRole('button', { name: 'Mais ferramentas' }).click();
  await page.getByRole('button', { name: 'Ícones' }).click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await page.mouse.click(600, 500);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('hovering a shape shows its dots, and dragging from one draws an arrow to another shape', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [450, 250], [550, 310]);
  await page.keyboard.press('r');
  await drag(page, [800, 250], [900, 310]);
  await page.keyboard.press('Escape');
  await page.mouse.move(500, 280, { steps: 3 });
  await expect(board(page).locator('circle.connect')).toHaveCount(4);
  await page.mouse.move(573, 280, { steps: 6 }); // the right-hand dot, outside the shape
  await expect(board(page).locator('circle.connect')).toHaveCount(4);
  await drag(page, [573, 280], [850, 280]);
  await page.waitForTimeout(500);
  const kinds = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('quadro-com-formulas:v2')!);
    return (JSON.parse(raw.workspaces[0].scene).elements as Array<{ type: string; startBinding?: unknown; endBinding?: unknown }>).map((e) => `${e.type}${e.startBinding && e.endBinding ? ':bound' : ''}`);
  });
  expect(kinds).toEqual(['rectangle', 'rectangle', 'arrow:bound']);
});
