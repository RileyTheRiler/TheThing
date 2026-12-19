import { expect, test, type Page } from '@playwright/test';
import {
  createGame,
  CREW_IDS,
  DOORS,
  getRoomCenter,
  serializeState,
  tileIndex,
  type SimState,
} from '../../src/sim';

async function waitForOverhead(page: Page) {
  await expect(page.locator('#deck')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#display')).toBeVisible();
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

async function canvasMeanLuma(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.getElementById('deck') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 16) sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    return sum / (d.length / 16);
  });
}

/**
 * Deterministic environment fixture: MacReady stands at (10, 7) inside the Rec Room
 * beside rec_e (joins 10,7 | 11,7). Every other crew member is parked and restrained
 * so NPC movement never perturbs door states, footprints, or sightlines across turns.
 */
function buildEnvironmentState(): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  const kennel = getRoomCenter('kennel');
  for (const id of CREW_IDS) {
    state.crew[id].infected = id === 'norris';
    state.crew[id].infectedOnTurn = id === 'norris' ? 0 : null;
    state.crew[id].alive = true;
    state.crew[id].hp = state.crew[id].maxHp;
    if (id !== 'macready') {
      state.crew[id].pos = { ...kennel };
      state.social.restrained[id] = 30;
    }
  }
  state.turn = 6;
  state.powerOn = true;
  state.stationTemp = 8;
  state.crew.macready.pos = { x: 10, y: 7 };
  state.environment.footprints = [];
  state.environment.evidence = [];
  state.environment.discovered = [];
  state.environment.events = [];
  return state;
}

test.describe('Environment UI — doors, fog, footprints, evidence, visibility, and mobile controls', () => {
  test('operates doors (OPEN, CLOSE, LOCK, UNLOCK, cross, BROKEN), updates sills/canvas/logs, and reports locked blockers', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await waitForOverhead(page);

    const state = buildEnvironmentState();
    await loadState(page, state);

    const doorPanel = page.locator('#door-actions');
    const recDoor = doorPanel.locator('> div', { hasText: 'Rec Room east' });
    await expect(doorPanel).toBeVisible();
    await expect(recDoor).toHaveAttribute('data-state', 'CLOSED');
    await expect(recDoor.locator('button[data-door="rec_e"][data-op="OPEN"]')).toBeVisible();
    await expect(recDoor.locator('button[data-door="rec_e"][data-op="LOCK"]')).toBeVisible();

    const closedHash = await canvasHash(page);

    // OPEN the door: turn advances, state updates, overhead redraws, log + Timeline record it.
    await recDoor.locator('button[data-door="rec_e"][data-op="OPEN"]').click();
    await expect(page.locator('#turn')).toHaveText('Turn 07 / 500');
    await expect(recDoor).toHaveAttribute('data-state', 'OPEN');
    await expect(recDoor.locator('button[data-door="rec_e"][data-op="CLOSE"]')).toBeVisible();
    await expect(page.locator('#log')).toContainText(/Rec Room east door/i);
    expect(await canvasHash(page)).not.toBe(closedHash);

    // Door event appears under Station filter in Timeline.
    await page.locator('#ledger').click();
    await expect(page.locator('#timeline')).toBeVisible();
    await page.locator('#timeline-kind').selectOption('Station');
    await expect(page.locator('#timeline-records')).toContainText(/Rec Room east door/i);
    await page.keyboard.press('Escape');
    await expect(page.locator('#timeline')).toBeHidden();

    // CLOSE then LOCK: East movement becomes disabled with 'Locked door' blocker & keyboard receipt.
    await recDoor.locator('button[data-door="rec_e"][data-op="CLOSE"]').click();
    await expect(recDoor).toHaveAttribute('data-state', 'CLOSED');
    await recDoor.locator('button[data-door="rec_e"][data-op="LOCK"]').click();
    await expect(recDoor).toHaveAttribute('data-state', 'LOCKED');
    await expect(recDoor.locator('button[data-door="rec_e"][data-op="UNLOCK"]')).toBeVisible();

    const eastBtn = page.locator('button[data-key="e"]');
    await expect(eastBtn).toBeDisabled();
    await expect(eastBtn).toHaveAttribute('title', 'Locked door');

    const turnBeforeBlocked = await page.locator('#turn').textContent();
    await page.keyboard.press('e');
    await expect(page.locator('#receipt')).toHaveText('Blocked / Locked door');
    await expect(page.locator('#turn')).toHaveText(turnBeforeBlocked!);

    // Switch to CRT map and verify the door sill matches LOCKED, then UNLOCK and step through.
    await page.locator('#display').click();
    await expect(page.locator('#grid')).toBeVisible();
    const recDoorIndex = DOORS.findIndex((d) => d.id === 'rec_e');
    const recSill = page.locator('#grid i.sill').nth(recDoorIndex);
    await expect(recSill).toHaveAttribute('data-state', 'LOCKED');

    await recDoor.locator('button[data-door="rec_e"][data-op="UNLOCK"]').click();
    await expect(recDoor).toHaveAttribute('data-state', 'CLOSED');
    await expect(recSill).toHaveAttribute('data-state', 'CLOSED');
    await expect(eastBtn).toBeEnabled();

    // Walking east crosses the closed door into corridor (11, 7); door shuts behind MacReady and now faces west.
    await eastBtn.click();
    await expect(page.locator('#location')).toHaveText('Corridor (11,7) / 11,07');
    await expect(recSill).toHaveAttribute('data-state', 'CLOSED');
    await expect(recDoor).toContainText('← Rec Room east');

    // A broken door renders BROKEN on its sill and supplies no door action buttons.
    const broken = buildEnvironmentState();
    broken.environment.doors.rec_e = 'BROKEN';
    await loadState(page, broken);
    await expect(doorPanel).toBeHidden();
    await expect(recSill).toHaveAttribute('data-state', 'BROKEN');

    expect(errors).toEqual([]);
  });

  test('applies line-of-sight fog, reveals corridor sightlines on door open, gates reach vs sight, and leaks no hidden fields', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await waitForOverhead(page);

    const state = buildEnvironmentState();
    // Childs stands down the corridor beyond closed rec_e (in sight once opened, out of reach).
    state.crew.childs.pos = { x: 13, y: 7 };
    // Norris (secretly infected) stands in the same room (in sight and in reach).
    state.crew.norris.pos = { x: 8, y: 7 };
    // Garry remains in the Kennel behind walls and closed doors (out of sight).
    await loadState(page, state);

    const closedLuma = await canvasMeanLuma(page);

    // Switch to CRT map to inspect exact per-tile fog and visibility while rec_e is closed.
    await page.locator('#display').click();
    const childsCell = page.locator('#grid > span').nth(tileIndex({ x: 13, y: 7 }));
    const garryCell = page.locator('#grid > span').nth(tileIndex(getRoomCenter('kennel')));
    const norrisCell = page.locator('#grid > span').nth(tileIndex({ x: 8, y: 7 }));

    await expect(childsCell).toHaveClass(/\bfog\b/);
    await expect(childsCell).not.toHaveClass(/\boccupied\b/);
    await expect(garryCell).toHaveClass(/\bfog\b/);
    await expect(garryCell).not.toHaveClass(/\boccupied\b/);
    await expect(norrisCell).not.toHaveClass(/\bfog\b/);
    await expect(norrisCell).toHaveClass(/\boccupied\b/);

    // Remote scan of Kennel never reveals unseen Garry.
    await page.locator('#sector').selectOption('kennel');
    await expect(page.locator('#scan')).not.toContainText('Garry');
    await page.locator('#sector').selectOption('');

    // Open rec_e: corridor sightline clears fog and reveals Childs at (13, 7).
    await page.locator('button[data-door="rec_e"][data-op="OPEN"]').click();
    await expect(childsCell).not.toHaveClass(/\bfog\b/);
    await expect(childsCell).toHaveClass(/\boccupied\b/);
    await expect(childsCell).toHaveText('Ch');
    await expect(garryCell).toHaveClass(/\bfog\b/);
    await expect(garryCell).not.toHaveClass(/\boccupied\b/);

    // Switch back to Overhead and confirm opening the door lifts fog (brighter overall scene).
    await page.locator('#display').click();
    await waitForOverhead(page);
    const openLuma = await canvasMeanLuma(page);
    expect(openLuma).toBeGreaterThan(closedLuma);

    // Crew File distinguishes 'In sight · Out of reach' (in sight, distant) from 'Unavailable' (unseen) and 'Select' (in reach).
    await page.locator('#crew-childs').click();
    await expect(page.locator('#file')).toBeVisible();
    await expect(page.locator('#pick')).toBeDisabled();
    await expect(page.locator('#pick')).toHaveText('In sight · Out of reach');
    await page.keyboard.press('Escape');

    // Also confirm #target select omits Childs (in sight, out of reach) and Garry (unseen), while including Norris (in reach).
    const targetOptions = await page.locator('#target option').evaluateAll((opts) => opts.map((o) => o.getAttribute('value')));
    expect(targetOptions).toContain('norris');
    expect(targetOptions).not.toContain('childs');
    expect(targetOptions).not.toContain('garry');

    await page.locator('#crew-garry').click();
    await expect(page.locator('#pick')).toBeDisabled();
    await expect(page.locator('#pick')).toHaveText('Unavailable');
    await page.keyboard.press('Escape');

    await page.locator('#crew-norris').click();
    await expect(page.locator('#pick')).toBeEnabled();
    await expect(page.locator('#pick')).toHaveText('Select Norris');
    await page.keyboard.press('Escape');

    // Never leak hidden infection or maker identifiers in visible DOM text.
    const bodyText = await page.locator('main').innerText();
    expect(bodyText).not.toMatch(/infected|makerId/i);
    expect(errors).toEqual([]);
  });

  test('renders footprints, visible vs remembered evidence markers, and the Field Report without leaking makers or undiscovered clues', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await waitForOverhead(page);

    const state = buildEnvironmentState();
    state.environment.doors.rec_e = 'OPEN';
    // Three visible prints (MacReady's own at 10,6; fresh snow at 11,7; older blood at 9,7) + one unseen print in Kennel (2,17).
    state.environment.footprints = [
      { x: 10, y: 6, turn: 6, dir: 'S', tread: 'BOOT', makerId: 'macready' },
      { x: 11, y: 7, turn: 6, dir: 'E', tread: 'SNOW', makerId: 'childs' },
      { x: 9, y: 7, turn: 4, dir: 'W', tread: 'BLOOD', makerId: 'norris' },
      { x: 2, y: 17, turn: 6, dir: 'N', tread: 'BOOT', makerId: 'garry' },
    ];
    // Discovered visible evidence at (10,8), discovered remembered evidence at Infirmary (2,2),
    // and undiscovered evidence in Storage (17,2) that must stay hidden.
    state.environment.evidence = [
      { id: 1, kind: 'TAMPERING', x: 10, y: 8, turn: 6, expiresTurn: null, detail: 'Fresh tool marks on the bulkhead.' },
      { id: 2, kind: 'BLOOD', x: 2, y: 2, turn: 3, expiresTurn: null, detail: 'Dark smear by the infirmary cot.' },
      { id: 3, kind: 'VENT_DISTURBED', x: 17, y: 2, turn: 5, expiresTurn: null, detail: 'Secret storage grate ajar.' },
    ];
    state.environment.discovered = [1, 2];
    state.environment.nextEvidenceId = 4;

    await loadState(page, state);

    // Traces button counts only visible footprints (3) + discovered evidence (2) = 5.
    const tracesBtn = page.locator('#traces');
    await expect(tracesBtn).toBeVisible();
    await expect(tracesBtn).toHaveText('Traces · 5');

    // Open Field Report and verify evidence states, track ownership (Yours vs Unknown), and zero maker/undiscovered leaks.
    await tracesBtn.click();
    const report = page.locator('#field-report');
    await expect(report).toBeVisible();
    await expect(report).toContainText('Turn 06');
    await expect(report).toContainText('tampering · 10,08');
    await expect(report).toContainText('In sight');
    await expect(report).toContainText('Fresh tool marks on the bulkhead.');
    await expect(report).toContainText('blood · 02,02');
    await expect(report).toContainText('Remembered');
    await expect(report).toContainText('Dark smear by the infirmary cot.');
    await expect(report).not.toContainText('Secret storage grate ajar.');

    const myTrackRow = report.locator('.tread', { hasText: '10,06 ↓ BOOT' });
    const snowTrackRow = report.locator('.tread', { hasText: '11,07 → SNOW' });
    const bloodTrackRow = report.locator('.tread', { hasText: '09,07 ← BLOOD' });
    await expect(myTrackRow).toContainText('Yours');
    await expect(myTrackRow).toContainText('Just now');
    await expect(snowTrackRow).toContainText('Unknown');
    await expect(snowTrackRow).toContainText('Just now');
    await expect(bloodTrackRow).toContainText('Unknown');
    await expect(bloodTrackRow).toContainText('2 turns ago');
    // Unseen Kennel print and hidden maker names must not appear.
    await expect(report).not.toContainText('02,17');
    await expect(report).not.toContainText(/Childs|Norris|Garry|makerId/i);

    await report.getByRole('button', { name: 'Back to map' }).click();
    await expect(report).toBeHidden();

    // Switch to CRT map and verify exact markers: ◆ visible evidence, ◇ remembered, mine vs unknown track classes, and freshness opacity.
    await page.locator('#display').click();
    const visibleEvCell = page.locator('#grid > span').nth(tileIndex({ x: 10, y: 8 }));
    const rememberedEvCell = page.locator('#grid > span').nth(tileIndex({ x: 2, y: 2 }));
    const undiscoveredEvCell = page.locator('#grid > span').nth(tileIndex({ x: 17, y: 2 }));
    const myPrintCell = page.locator('#grid > span').nth(tileIndex({ x: 10, y: 6 }));
    const freshPrintCell = page.locator('#grid > span').nth(tileIndex({ x: 11, y: 7 }));
    const olderPrintCell = page.locator('#grid > span').nth(tileIndex({ x: 9, y: 7 }));

    await expect(visibleEvCell).toHaveClass(/\bclue\b/);
    await expect(visibleEvCell).toHaveText('◆');
    await expect(rememberedEvCell).toHaveClass(/\bclue\b/);
    await expect(rememberedEvCell).toHaveText('◇');
    await expect(undiscoveredEvCell).not.toHaveClass(/\bclue\b/);
    await expect(undiscoveredEvCell).not.toHaveText(/[◆◇]/);

    await expect(myPrintCell).toHaveClass(/\btrack\b/);
    await expect(myPrintCell).toHaveClass(/\bmine\b/);
    await expect(myPrintCell).toHaveText('↓');
    await expect(freshPrintCell).toHaveClass(/\btrack\b/);
    await expect(freshPrintCell).not.toHaveClass(/\bmine\b/);
    await expect(freshPrintCell).toHaveText('→');
    await expect(olderPrintCell).toHaveClass(/\btrack\b/);
    await expect(olderPrintCell).toHaveText('←');
    const freshOpacity = Number(await freshPrintCell.evaluate((el) => getComputedStyle(el).opacity));
    const olderOpacity = Number(await olderPrintCell.evaluate((el) => getComputedStyle(el).opacity));
    expect(freshOpacity).toBeGreaterThan(olderOpacity);

    expect(errors).toEqual([]);
  });

  test('renders mobile door controls, touch targets, and Field Report with zero horizontal overflow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await waitForOverhead(page);

    const state = buildEnvironmentState();
    state.environment.footprints = [{ x: 9, y: 7, turn: 6, dir: 'W', tread: 'SNOW', makerId: 'childs' }];
    state.environment.evidence = [
      { id: 1, kind: 'TAMPERING', x: 10, y: 8, turn: 6, expiresTurn: null, detail: 'Scratched panel.' },
    ];
    state.environment.discovered = [1];
    state.environment.nextEvidenceId = 2;
    await loadState(page, state);

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 660 },
    ]) {
      await page.setViewportSize(viewport);
      const metrics = await page.evaluate(() => {
        const doorBtns = [...document.querySelectorAll<HTMLButtonElement>('#door-actions button')];
        const traces = document.getElementById('traces')!.getBoundingClientRect();
        const display = document.getElementById('display')!.getBoundingClientRect();
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          doorBtnCount: doorBtns.length,
          minDoorBtnHeight: Math.min(...doorBtns.map((b) => Math.round(b.getBoundingClientRect().height))),
          tracesHeight: Math.round(traces.height),
          displayHeight: Math.round(display.height),
        };
      });
      expect(metrics.overflowX).toBe(false);
      expect(metrics.doorBtnCount).toBe(2);
      expect(metrics.minDoorBtnHeight).toBeGreaterThanOrEqual(44);
      expect(metrics.tracesHeight).toBeGreaterThanOrEqual(44);
      expect(metrics.displayHeight).toBeGreaterThanOrEqual(44);
    }

    // Operate door actions and open/close Field Report on mobile (390x844) with zero overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#door-actions button[data-door="rec_e"][data-op="OPEN"]').click();
    await expect(page.locator('#door-actions > div')).toHaveAttribute('data-state', 'OPEN');
    await page.locator('#door-actions button[data-door="rec_e"][data-op="CLOSE"]').click();
    await page.locator('#door-actions button[data-door="rec_e"][data-op="LOCK"]').click();
    await expect(page.locator('#door-actions > div')).toHaveAttribute('data-state', 'LOCKED');

    await page.locator('#traces').click();
    const report = page.locator('#field-report');
    await expect(report).toBeVisible();
    await expect(report).toContainText('Scratched panel.');
    const dialogOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(dialogOverflow).toBe(false);
    await report.getByRole('button', { name: 'Back to map' }).click();
    await expect(report).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('annotates v9 physical clues and PHYSICAL contradictions in Crew Files with ranked evidence receipts', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await waitForOverhead(page);

    const state = buildEnvironmentState();
    state.forensics.physical = [
      {
        turn: 5,
        crewId: 'norris',
        room: null,
        kind: 'SNOW_TRACKS',
        placedTurn: 4,
        placedRoom: 'hangar',
        evidenceId: null,
        detail: 'Norris tracks fresh Kennel/Hangar snow into the corridors from the Hangar.',
      },
      {
        turn: 6,
        crewId: 'norris',
        room: 'rec_room',
        kind: 'VENT_EXIT',
        placedTurn: 6,
        placedRoom: 'rec_room',
        evidenceId: 1,
        detail: 'Norris climbs out of the vent grate in the Rec Room.',
      },
    ];
    state.forensics.contradictions.push({
      turn: 6,
      kind: 'PHYSICAL',
      aboutTurn: 4,
      crewIds: ['norris'],
      message: 'Norris claims the Lab on turn 4, but their snowy tracks lead in from the Hangar.',
    });
    await loadState(page, state);

    await page.locator('#crew-norris').click();
    await expect(page.locator('#file')).toBeVisible();
    await expect(page.locator('#forensics')).toBeVisible();

    const items = page.locator('#records > li');
    await expect(items).toHaveCount(3);

    // Ranked by severity: CONTRADICTION (3) -> PHYSICAL (2) -> TRACKS (0).
    await expect(items.nth(0)).toHaveAttribute('data-kind', 'CONTRADICTION');
    await expect(items.nth(0)).toContainText('T06 · +25 · PHYSICAL CONTRADICTION');
    await expect(items.nth(0)).toContainText('Norris claims the Lab on turn 4, but their snowy tracks lead in from the Hangar.');

    await expect(items.nth(1)).toHaveAttribute('data-kind', 'PHYSICAL');
    await expect(items.nth(1)).toContainText('T06 · +25 · PHYSICAL / VENT EXIT · Rec Room T06');
    await expect(items.nth(1)).toContainText('Norris climbs out of the vent grate in the Rec Room.');

    await expect(items.nth(2)).toHaveAttribute('data-kind', 'TRACKS');
    await expect(items.nth(2)).toContainText('T05 · 0 · TRACKS / SNOW TRACKS · Hangar T04');
    await expect(items.nth(2)).toContainText('Norris tracks fresh Kennel/Hangar snow into the corridors from the Hangar.');

    // Crew file never leaks hidden infection flags.
    await expect(page.locator('#file')).not.toContainText(/infected|makerId/i);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });
});
