import { expect, test } from '@playwright/test';

const KEY = 'rose.tutorial.v1';
const GUIDANCE_KEY = 'rose.guidance.v1';

test.describe('guided tutorial — first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('opens automatically with auto-repeat off, walks 16-step Full tour, and does not repeat unless opted in', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/');

    const tour = page.locator('#tutorial');
    await expect(tour).toBeVisible();
    await expect(page.locator('#tutorial-title')).toHaveText('Welcome to Outpost 31');
    await expect(page.locator('#tutorial-auto')).not.toBeChecked();
    await expect(page.locator('#guided-start')).toBeVisible();
    await expect(page.locator('#guided-start')).toBeFocused();
    await expect(page.locator('#tutorial-back')).toBeDisabled();
    await expect(page.locator('#tutorial-step')).toHaveText('1 / 16');
    await expect(page.locator('#tutorial-next')).toHaveText('Full tour →');
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('off');

    // Game keys are blocked while the tour is open.
    await page.keyboard.press('s');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');

    await page.locator('#tutorial-next').click();
    await expect(page.locator('#tutorial-title')).toHaveText('Orders');
    await expect(page.locator('#guided-start')).toBeHidden();
    await expect(page.locator('#tutorial-next')).toHaveText('Next →');
    await expect(page.locator('#bulletin')).toHaveClass(/tutorial-target/);
    await expect(page.locator('#tutorial .spot')).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tutorial-title')).toHaveText('Station map');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#tutorial-title')).toHaveText('Orders');

    for (let step = 2; step < 16; step++) {
      await page.locator('#tutorial-next').click();
      if (step === 5) {
        await expect(page.locator('#tutorial-title')).toHaveText('Paranoia and crew mood');
        await expect(page.locator('#crew-trust')).toHaveClass(/tutorial-target/);
      }
    }
    await expect(page.locator('#tutorial-step')).toHaveText('16 / 16');
    await expect(page.locator('#tutorial-next')).toHaveText('Done');
    await expect(page.locator('#guided-start')).toBeVisible();
    await page.locator('#tutorial-next').click();
    await expect(tour).toBeHidden();
    await expect(page.locator('.tutorial-target')).toHaveCount(0);

    // Preference remains off after first-visit tour, so reloading does not repeat it.
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('off');
    await page.reload();
    await expect(tour).toBeHidden();
    await page.keyboard.press('s');
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    expect(errors).toEqual([]);
  });

  test('supports explicit opt-in repeat, switching off, and Station replay', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).not.toBeChecked();

    // Opting in repeats on reload.
    await page.locator('#tutorial-auto').check();
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('on');
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutorial')).toBeHidden();

    await page.reload();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).toBeChecked();

    // Switching off stops repeat on reload.
    await page.locator('#tutorial-auto').uncheck();
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('off');
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutorial')).toBeHidden();

    await page.reload();
    await expect(page.locator('#tutorial')).toBeHidden();

    // Station toggles opt-in back on and replays the tour.
    await page.locator('#menu').click();
    await expect(page.locator('#tutorial-pref')).not.toBeChecked();
    await page.locator('#tutorial-pref').check();
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('on');
    await page.locator('#tutorial-replay').click();
    await expect(page.locator('#station-menu')).toBeHidden();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).toBeChecked();
    await page.locator('#tutorial-skip').click();
    await expect(page.locator('#tutorial')).toBeHidden();

    await page.reload();
    await expect(page.locator('#tutorial')).toBeVisible();
  });

  test('guided start runs Observe, Question, and Timeline with no extra turn, and Station switches guidance-mode', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#session')).toHaveText('Incident ID 1982');
    await expect(page.locator('#tutorial')).toBeVisible();

    await page.locator('#guided-start').click();
    await expect(page.locator('#tutorial')).toBeHidden();
    await expect(page.locator('body')).toHaveClass(/\bguided\b/);
    await expect(page.locator('#guidance')).toBeVisible();
    await expect(page.locator('#lesson')).toHaveText('01 / Observe');
    await expect(page.locator('#try-action')).toHaveText('[O] Observe Garry');
    expect(await page.evaluate(k => localStorage.getItem(k), GUIDANCE_KEY)).toBe('guided');

    // Step 1: Observe via #try-action (1 turn).
    await page.locator('#try-action').click();
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    await expect(page.locator('#last-action')).not.toBeEmpty();
    await expect(page.locator('#lesson')).toHaveText('02 / Question');
    await expect(page.locator('#try-action')).toHaveText('[I] Question Garry');

    // Step 2: Question via #try-action (1 turn).
    await page.locator('#try-action').click();
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
    await expect(page.locator('#try-action')).toContainText('[T]');

    // Step 3: Timeline via #try-action opens #timeline with no extra turn.
    await page.locator('#try-action').click();
    await expect(page.locator('#timeline')).toBeVisible();
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
    await page.keyboard.press('Escape');
    await expect(page.locator('#timeline')).toBeHidden();
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');

    // Station #guidance-mode: guided -> hints -> off -> guided.
    await page.locator('#menu').click();
    await expect(page.locator('#guidance-mode')).toHaveValue('guided');
    await page.locator('#guidance-mode').selectOption('hints');
    expect(await page.evaluate(k => localStorage.getItem(k), GUIDANCE_KEY)).toBe('hints');
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveClass(/\bguided\b/);
    await expect(page.locator('#guidance')).toBeHidden();

    // Situational hint appears in hints mode without #try-action.
    await page.keyboard.press('b');
    await expect(page.locator('#guidance')).toBeVisible();
    await expect(page.locator('#lesson')).toHaveText('Heat the sample wire');
    await expect(page.locator('#try-action')).toBeHidden();

    // Switching to off hides guidance even during a live blood test.
    await page.locator('#menu').click();
    await page.locator('#guidance-mode').selectOption('off');
    expect(await page.evaluate(k => localStorage.getItem(k), GUIDANCE_KEY)).toBe('off');
    await page.keyboard.press('Escape');
    await expect(page.locator('#guidance')).toBeHidden();

    // Switching back to guided restores #guidance and #try-action.
    await page.locator('#menu').click();
    await page.locator('#guidance-mode').selectOption('guided');
    expect(await page.evaluate(k => localStorage.getItem(k), GUIDANCE_KEY)).toBe('guided');
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).toHaveClass(/\bguided\b/);
    await expect(page.locator('#guidance')).toBeVisible();
    await expect(page.locator('#try-action')).toHaveText('[H] Heat wire');
  });
});

test.describe('guided tutorial — switched off', () => {
  test('stays closed but can be replayed from the header', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#tutorial')).toBeHidden();
    await page.locator('#tutorial-open').click();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutorial')).toBeHidden();
  });

  test('highlights panels and guided bar on a phone layout with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await page.locator('#tutorial-open').click();
    const title = page.locator('#tutorial-title');
    const spot = page.locator('#tutorial .spot');
    const coach = page.locator('#tutorial .coach');

    const assertNoOverlapOrOverflow = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const sBox = await spot.boundingBox();
      const cBox = await coach.boundingBox();
      expect(sBox).not.toBeNull();
      expect(cBox).not.toBeNull();
      expect(cBox!.x).toBeGreaterThanOrEqual(0);
      expect(cBox!.x + cBox!.width).toBeLessThanOrEqual(375);
      // Coach card must stay clear of the spotlight box vertically.
      const verticallyDisjoint = cBox!.y >= sBox!.y + sBox!.height - 1 || sBox!.y >= cBox!.y + cBox!.height - 1;
      expect(verticallyDisjoint, `coach overlapped spotlight at step "${await title.textContent()}"`).toBe(true);
    };

    while ((await title.textContent()) !== 'Crew manifest') await page.locator('#tutorial-next').click();
    await expect(page.locator('.roster')).toBeVisible();
    await expect(spot).toBeVisible();
    await assertNoOverlapOrOverflow();

    while ((await title.textContent()) !== 'Event log and timeline') await page.locator('#tutorial-next').click();
    await expect(page.locator('.radio')).toBeVisible();
    await expect(spot).toBeVisible();
    await assertNoOverlapOrOverflow();

    await page.keyboard.press('Escape');
    await expect(page.locator('button[data-view="map"]')).toHaveAttribute('aria-pressed', 'true');

    // Guided bar on mobile keeps >=44px touch targets and zero horizontal overflow.
    await page.locator('#tutorial-open').click();
    await page.locator('#guided-start').click();
    await expect(page.locator('#guidance')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    for (const selector of ['#try-action', '#end-guidance']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} box`).not.toBeNull();
      expect(box!.height, `${selector} height`).toBeGreaterThanOrEqual(44);
    }
  });
});
