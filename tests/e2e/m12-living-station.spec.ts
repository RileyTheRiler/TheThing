import { expect, test, type Page } from '@playwright/test';
import { createGame, CREW_IDS, serializeState, type SimState } from '../../src/sim';

async function startClassic(page: Page, seed: number) {
  await page.goto('/');
  await page.locator('#incident-options > summary').click();
  await page.locator('#difficulty').selectOption('normal');
  const adaptive = page.locator('#adaptive');
  if (await adaptive.isChecked()) await adaptive.uncheck();
  await page.locator('#seed').fill(String(seed));
  await page.getByRole('button', { name: /New game/i }).click();
}

async function waitForOverhead(page: Page) {
  await expect(page.locator('#deck')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#display')).toHaveAttribute('aria-pressed', 'true');
}

async function loadState(page: Page, state: SimState) {
  await page.evaluate((raw) => localStorage.setItem('rose.watch.v3', raw), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#station-menu')).toBeHidden();
}

async function canvasHash(page: Page): Promise<string> {
  return page.evaluate(() => {
    const c = document.getElementById('deck') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i += 61) h = Math.imul(h ^ d[i]!, 16777619) >>> 0;
    return h.toString(16);
  });
}

test.describe('M12 Living Station UI', () => {
  test('Normal / Classic Incident ID 40 reproduces Copper vent evidence and Garry/Copper check-in, filters across logs, links both participants, never replays tags after load, and spends zero turns investigating', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await startClassic(page, 40);
    await waitForOverhead(page);

    // Wait twice for Copper's vent evidence, then once more for the Garry/Copper check-in.
    await page.keyboard.press('.');
    await page.keyboard.press('.');
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
    await expect(page.locator('#log')).toContainText(/Copper/i);
    await expect(page.locator('#log')).toContainText(/vent/i);

    await page.keyboard.press('.');
    await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

    const log = page.locator('#log');
    await expect(log).toContainText(/Garry and Copper trade a few quiet words/i);

    // Witnessed world-space tag renders on T03 and expires after its single 1.8s repaint.
    const taggedHash = await canvasHash(page);
    await page.waitForTimeout(2100);
    const expiredHash = await canvasHash(page);
    expect(expiredHash).not.toBe(taggedHash);

    // Main event log category filters: SOCIAL, PHYSICAL, SYSTEM, ALL.
    const logChannels = page.locator('#log-channels');
    await expect(logChannels.locator('button[data-channel="ALL"]')).toHaveAttribute('aria-pressed', 'true');
    const allCountText = (await page.locator('#log-count').textContent()) ?? '';
    expect(allCountText).toMatch(/\d+ records?/);

    await logChannels.locator('button[data-channel="SOCIAL"]').click();
    await expect(logChannels.locator('button[data-channel="SOCIAL"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(log).toContainText(/Garry and Copper trade a few quiet words/i);
    await expect(log.locator('[data-channel="PHYSICAL"]')).toHaveCount(0);
    await expect(log.locator('[data-channel="SYSTEM"]')).toHaveCount(0);

    await logChannels.locator('button[data-channel="PHYSICAL"]').click();
    await expect(log).toContainText(/Copper/i);
    await expect(log).toContainText(/vent/i);
    await expect(log).not.toContainText(/trade a few quiet words/i);
    await expect(log.locator('[data-channel="SOCIAL"]')).toHaveCount(0);

    await logChannels.locator('button[data-channel="SYSTEM"]').click();
    await expect(log).toContainText(/Station link established/i);
    await expect(log).not.toContainText(/trade a few quiet words/i);
    await expect(log.locator('[data-channel="PHYSICAL"]')).toHaveCount(0);
    await expect(log.locator('[data-channel="SOCIAL"]')).toHaveCount(0);

    // Carry SOCIAL filter into Timeline [T] and verify both Garry and Copper participant links.
    await logChannels.locator('button[data-channel="SOCIAL"]').click();
    await page.keyboard.press('t');
    await expect(page.locator('#timeline')).toBeVisible();
    await expect(page.locator('#timeline-channels button[data-channel="SOCIAL"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const checkInRow = page.locator('#timeline-records .transmission', {
      hasText: /Garry and Copper trade a few quiet words/i,
    });
    await expect(checkInRow).toHaveCount(1);
    await expect(checkInRow).toContainText('Check-in');
    const participantButtons = checkInRow.locator('button');
    await expect(participantButtons).toHaveCount(2);
    await expect(checkInRow.locator('button', { hasText: 'Copper' })).toBeVisible();
    await expect(checkInRow.locator('button', { hasText: 'Garry' })).toBeVisible();

    // Open Garry's crew file via participant link -> inherits SOCIAL, shows check-in.
    await checkInRow.locator('button', { hasText: 'Garry' }).click();
    await expect(page.locator('#file')).toBeVisible();
    await expect(page.locator('#identity')).toHaveText('Garry');
    await expect(page.locator('#file-channels button[data-channel="SOCIAL"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#reports')).toContainText(/Garry and Copper trade a few quiet words/i);
    await page.keyboard.press('Escape');
    await expect(page.locator('#file')).toBeHidden();

    // Open Copper's crew file via participant link -> inherits SOCIAL, then toggle PHYSICAL & ALL.
    await checkInRow.locator('button', { hasText: 'Copper' }).click();
    await expect(page.locator('#file')).toBeVisible();
    await expect(page.locator('#identity')).toHaveText('Copper');
    await expect(page.locator('#file-channels button[data-channel="SOCIAL"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#reports')).toContainText(/Garry and Copper trade a few quiet words/i);
    await expect(page.locator('#forensics')).toBeHidden();

    await page.locator('#file-channels button[data-channel="PHYSICAL"]').click();
    await expect(page.locator('#forensics')).toBeVisible();
    await expect(page.locator('#records')).toContainText(/vent/i);
    await expect(page.locator('#reports')).toBeHidden();

    // ALL keeps Copper's physical vent clue once in ranked Evidence receipt (not duplicated in #reports).
    await page.locator('#file-channels button[data-channel="ALL"]').click();
    await expect(page.locator('#forensics')).toBeVisible();
    await expect(page.locator('#records')).toContainText(/vent/i);
    await expect(page.locator('#reports')).toContainText(/Garry and Copper trade a few quiet words/i);
    await expect(page.locator('#reports')).not.toContainText(/vent/i);
    await page.keyboard.press('Escape');
    await expect(page.locator('#file')).toBeHidden();

    // Switch Timeline to PHYSICAL -> Copper's vent evidence is shown; check-in is not matched directly.
    await page.locator('#timeline-channels button[data-channel="PHYSICAL"]').click();
    const physicalRows = page.locator('.timeline-turn > div > .transmission');
    await expect(physicalRows.filter({ hasText: /vent/i }).first()).toBeVisible();
    await expect(physicalRows.filter({ hasText: /trade a few quiet words/i })).toHaveCount(0);

    // Filter Timeline by Garry under SOCIAL and Copper under SOCIAL -> check-in appears for both.
    await page.locator('#timeline-channels button[data-channel="SOCIAL"]').click();
    await page.locator('#timeline-crew').selectOption('garry');
    await expect(page.locator('#timeline-records')).toContainText(/Garry and Copper trade a few quiet words/i);
    await page.locator('#timeline-crew').selectOption('copper');
    await expect(page.locator('#timeline-records')).toContainText(/Garry and Copper trade a few quiet words/i);

    // Reset timeline filters restores ALL.
    await page.locator('#timeline-reset').click();
    await expect(page.locator('#timeline-channels button[data-channel="ALL"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#timeline')).toBeHidden();

    // Investigation (filtering, Timeline, crew files) spent zero turns.
    await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

    // Save tape, reload page, load tape -> history stays intact, but world-space tags do NOT replay.
    await page.locator('#menu').click();
    await page.locator('#save').click();
    await expect(page.locator('#slot')).toContainText('Saved');
    await page.keyboard.press('Escape');

    await page.reload();
    await waitForOverhead(page);
    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#station-menu')).toBeHidden();
    await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');
    await expect(page.locator('#log')).toContainText(/Garry and Copper trade a few quiet words/i);
    await expect(page.locator('#log')).toContainText(/vent/i);

    const afterLoadHash = await canvasHash(page);
    await page.waitForTimeout(2100);
    const afterLoadLaterHash = await canvasHash(page);
    expect(afterLoadLaterHash).toBe(afterLoadHash);
    await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

    expect(errors).toEqual([]);
  });

  test('displays crew mood & mutiny alerts cleanly, protects spoilers on anonymous broadcasts, and holds responsive layouts', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await waitForOverhead(page);

    // Build deterministic state with WARNING mutiny phase and an anonymous broadcast.
    const state = createGame(40);
    state.turn = 5;
    state.paranoia = 64;
    for (const id of CREW_IDS) {
      if (id !== 'macready') state.social.trust[id].macready = 30;
    }
    state.social.mutiny = 'WARNING';
    state.perception.log.push({ turn: 5, type: 'REPAIR', message: 'Power is restored.' });
    await loadState(page, state);

    const social = page.locator('#social');
    await expect(social).toBeVisible();
    await expect(social).toHaveAttribute('role', 'status');
    await expect(social).toHaveAttribute('aria-atomic', 'true');
    await expect(social).toHaveAttribute('data-mutiny', 'WARNING');
    await expect(social).toHaveClass(/highlight/);
    await expect(page.locator('#mood')).toHaveText('wary');
    await expect(page.locator('#mutiny')).toHaveText('WARNING');
    await expect(page.locator('#level')).toHaveText('64%');

    // Escalate to a valid ended MUTINY state and verify alert styling in the receiver strip.
    const mutinyState = createGame(40);
    mutinyState.turn = 6;
    mutinyState.paranoia = 88;
    for (const id of CREW_IDS) {
      if (id !== 'macready') mutinyState.social.trust[id].macready = 12;
    }
    mutinyState.social.mutiny = 'MUTINY';
    mutinyState.ended = true;
    mutinyState.endReason = 'MACREADY_RESTRAINED';
    await loadState(page, mutinyState);
    if (await page.locator('#report').isVisible()) await page.keyboard.press('Escape');
    await expect(social).toHaveAttribute('data-mutiny', 'MUTINY');
    await expect(social).toHaveClass(/highlight/);
    await expect(page.locator('#mood')).toHaveText('hostile');
    await expect(page.locator('#mutiny')).toHaveText('MUTINY');

    // Restore active WARNING state for CRT/Timeline/responsive layout checks.
    await loadState(page, state);

    // Switch to CRT mode and confirm #crew-trust stays visible above the playfield.
    await page.locator('#display').click();
    await expect(page.locator('#grid')).toBeVisible();
    await expect(page.locator('#crew-trust')).toBeVisible();

    // Anonymous station broadcast stays unattributed in Timeline SYSTEM filter and leaks no hidden fields.
    await page.keyboard.press('t');
    await page.locator('#timeline-channels button[data-channel="SYSTEM"]').click();
    const repairRow = page.locator('#timeline-records .transmission', { hasText: 'Power is restored.' });
    await expect(repairRow).toHaveCount(1);
    await expect(repairRow.locator('button')).toHaveCount(0);
    const timelineText = await page.locator('#timeline').innerText();
    for (const secret of ['infected', 'isThing', 'testsSeen', 'weatherRngState']) {
      expect(timelineText).not.toContain(secret);
    }
    await page.keyboard.press('Escape');

    // Switch back to Overhead and verify responsive layouts with zero horizontal overflow.
    await page.locator('#display').click();
    await waitForOverhead(page);

    for (const viewport of [
      { width: 1280, height: 800, touch: false },
      { width: 820, height: 900, touch: true },
      { width: 390, height: 844, touch: true },
      { width: 667, height: 375, touch: true },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect(page.locator('#crew-trust')).toBeVisible();
      const box = await page.locator('#crew-trust').boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(100);
      expect(box!.height).toBeGreaterThan(20);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      );
      expect(overflow, `horizontal overflow at ${viewport.width}x${viewport.height}`).toBe(false);

      if (viewport.touch) {
        const radioTab = page.locator('.views button[data-view="radio"]');
        if (await radioTab.isVisible()) await radioTab.click();
        const btnBox = await page.locator('#log-channels button[data-channel="SOCIAL"]').boundingBox();
        expect(btnBox).not.toBeNull();
        expect(btnBox!.height).toBeGreaterThanOrEqual(44);
        const mapTab = page.locator('.views button[data-view="map"]');
        if (await mapTab.isVisible()) await mapTab.click();
      }
    }

    expect(errors).toEqual([]);
  });
});
