import { expect, test } from '@playwright/test';

test.describe('The Sick Rose — 1982 CRT Terminal', () => {
  test('renders 20x20 map, 10 rooms, 12 vents, 8 crew, and clean boot log', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'The Sick Rose' })).toBeVisible();
    await expect(page.locator('#grid > span')).toHaveCount(400);
    await expect(page.locator('#grid > div')).toHaveCount(10);
    await expect(page.locator('#grid > span.vent')).toHaveCount(12);
    await expect(page.locator('#grid > span.player')).toHaveCount(1);

    await expect(page.locator('#location')).toHaveText('Rec Room / 07,07');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
    await expect(page.locator('#power')).toHaveText('Online');
    await expect(page.locator('#count')).toHaveText('8 / 8 alive');
    await expect(page.locator('#crew tr')).toHaveCount(8);
    await expect(page.locator('#session')).toHaveText('Incident ID 1982');
    await expect(page.locator('#incident-options')).not.toHaveAttribute('open', '');
    await expect(page.locator('#log')).toContainText('10 rooms / 12 vents');

    expect(errors).toEqual([]);
  });

  test('toggles green and amber phosphor themes', async ({ page }) => {
    await page.goto('/');

    const themeButton = page.locator('#theme');
    await expect(themeButton).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('body')).not.toHaveClass(/\bamber\b/);

    await themeButton.click();
    await expect(themeButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveClass(/\bamber\b/);

    await themeButton.click();
    await expect(themeButton).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('body')).not.toHaveClass(/\bamber\b/);
  });

  test('isolates walkthrough dialog navigation from game actions', async ({ page }) => {
    await page.goto('/');

    const guide = page.locator('#guide');
    await expect(guide).not.toBeVisible();

    await page.keyboard.press('?');
    await expect(guide).toBeVisible();
    await expect(page.locator('#page')).toHaveText('1 / 6');

    // Navigating manual pages and pressing game shortcuts must not advance turns or move MacReady.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#page')).toHaveText('2 / 6');
    await page.keyboard.press('s');
    await page.keyboard.press('g');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
    await expect(page.locator('#location')).toHaveText('Rec Room / 07,07');

    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#page')).toHaveText('1 / 6');

    await page.keyboard.press('Escape');
    await expect(guide).not.toBeVisible();
  });

  test('moves south onto Rec Room vent and executes a vent jump', async ({ page }) => {
    await page.goto('/');

    const ventBtn = page.locator('button[data-key="v"]');
    await expect(ventBtn).toBeDisabled();

    await page.keyboard.press('s');
    await expect(page.locator('#location')).toHaveText('Rec Room / 07,08');
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    await expect(ventBtn).toBeEnabled();
    await expect(page.locator('#destination option')).toHaveCount(3);

    await ventBtn.click();
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
  });

  test('runs a full copper-wire blood test lifecycle on a nearby crew member', async ({ page }) => {
    await page.goto('/');

    const startBtn = page.locator('button[data-key="b"]');
    const heatBtn = page.locator('button[data-key="h"]');
    const applyBtn = page.locator('button[data-key="a"]');
    const phase = page.locator('#phase');

    await expect(page.locator('#target')).toHaveValue('garry');
    await expect(startBtn).toBeEnabled();
    await expect(heatBtn).toBeDisabled();
    await expect(applyBtn).toBeDisabled();

    await startBtn.click();
    await expect(phase).toContainText('Garry / HEATING');
    await expect(heatBtn).toBeEnabled();

    for (let i = 0; i < 6; i++) {
      const current = (await phase.textContent()) ?? '';
      if (current.includes('READY') || current === 'IDLE') break;
      await heatBtn.click();
    }

    // If Garry stayed in range, apply the hot wire and confirm a public result is logged.
    if (((await phase.textContent()) ?? '').includes('READY')) {
      await expect(applyBtn).toBeEnabled();
      await applyBtn.click();
      await expect(phase).toHaveText('IDLE');
      await expect(page.locator('#log')).toContainText(/NEGATIVE|POSITIVE|BLOOD TEST/i);
    } else {
      // Otherwise verify the cancellation was cleanly reported back to IDLE.
      await expect(phase).toHaveText('IDLE');
    }
  });

  test('restarts deterministically with a chosen seed and produces identical logs', async ({
    page,
  }) => {
    await page.goto('/');

    const runSeedSequence = async () => {
      await page.locator('#incident-options > summary').click();
      await page.locator('#seed').fill('42');
      await page.getByRole('button', { name: /New game/i }).click();
      await expect(page.locator('#session')).toHaveText('Incident ID 42');
      await expect(page.locator('#incident-options')).not.toHaveAttribute('open', '');
      await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');

      await page.locator('button[data-key="o"]').click();
      await page.locator('button[data-key="."]').click();
      await page.locator('button[data-key="s"]').click();

      return {
        turn: await page.locator('#turn').textContent(),
        location: await page.locator('#location').textContent(),
        station: await page.locator('#station').textContent(),
        paranoia: await page.locator('#level').textContent(),
        log: await page.locator('#log').textContent(),
      };
    };

    const first = await runSeedSequence();
    const second = await runSeedSequence();

    expect(second).toEqual(first);
    expect(first.turn).toBe('Turn 03 / 120');
    expect(first.location).toBe('Rec Room / 07,08');
  });

  test('unlocks and runs the Question (INTERROGATE) forensics action on a nearby crew member', async ({
    page,
  }) => {
    await page.goto('/');

    const questionBtn = page.locator('button[data-key="i"]');
    await expect(questionBtn).toBeVisible();
    await expect(questionBtn).toBeEnabled();
    await expect(page.locator('#target')).toHaveValue('garry');

    await questionBtn.click();
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    await expect(page.locator('#log')).toContainText(/Garry/i);
  });

  test('assigns clock-based Incident ID on blank New game and supports manual ID, save/load, and Replay incident', async ({
    page,
  }) => {
    await page.goto('/');
    const advanced = page.locator('#incident-options');
    await expect(page.locator('#session')).toHaveText('Incident ID 1982');
    await expect(advanced).not.toHaveAttribute('open', '');

    // Blank New game assigns a fresh clock-based Incident ID.
    await page.getByRole('button', { name: /New game/i }).click();
    const assigned = (await page.locator('#session').textContent()) ?? '';
    expect(assigned).toMatch(/^Incident ID \d+$/);
    expect(assigned).not.toBe('Incident ID 1982');
    await expect(advanced).not.toHaveAttribute('open', '');

    // Opening Advanced accepts a manual Incident ID, collapses after start, and clears #seed.
    await advanced.locator('summary').click();
    await expect(advanced).toHaveAttribute('open', '');
    await page.locator('#seed').fill('7331');
    await page.getByRole('button', { name: /New game/i }).click();
    await expect(page.locator('#session')).toHaveText('Incident ID 7331');
    await expect(advanced).not.toHaveAttribute('open', '');
    await expect(page.locator('#seed')).toHaveValue('');

    // Save/load preserves Incident ID in #slot and restores it cleanly.
    await page.keyboard.press('.');
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    await page.locator('#menu').click();
    await page.locator('#save').click();
    await expect(page.locator('#slot')).toContainText('Incident ID 7331 / Turn 1');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /New game/i }).click();
    await expect(page.locator('#session')).not.toHaveText('Incident ID 7331');
    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#session')).toHaveText('Incident ID 7331');
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

    // Replay incident from an ended report keeps the exact Incident ID.
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('rose.watch.v3')!);
      saved.state.ended = true;
      saved.state.endReason = 'HUMANS_WIN';
      localStorage.setItem('rose.watch.v3', JSON.stringify(saved));
    });
    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#report')).toBeVisible();
    await expect(page.locator('#summary')).toContainText('Incident ID 7331');
    await expect(page.locator('#replay')).toHaveText('Replay incident');
    await page.locator('#replay').click();
    await expect(page.locator('#session')).toHaveText('Incident ID 7331');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
    await expect(advanced).not.toHaveAttribute('open', '');
  });
});
