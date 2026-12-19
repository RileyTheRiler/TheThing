import { expect, test, type Page } from '@playwright/test';
import {
  createGame,
  CREW_IDS,
  getRoomCenter,
  perceiveTurn,
  serializeState,
  type CrewId,
  type SimState,
} from '../../src/sim';

async function loadState(page: Page, state: SimState) {
  await page.goto('/');
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();
}

function recordDeath(state: SimState, victimId: CrewId, turn: number, message: string) {
  state.turn = turn;
  state.crew[victimId].alive = false;
  state.crew[victimId].hp = 0;
  const from = state.events.length;
  state.events.push({ turn, type: 'DEATH', targetId: victimId, message });
  perceiveTurn(state, from);
}

function buildFourMethodState(): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  const parked = getRoomCenter('hangar');
  for (const id of CREW_IDS) {
    state.crew[id].infected = false;
    state.crew[id].infectedOnTurn = null;
    state.crew[id].pos = { ...parked };
  }
  // Keep an infected crew member alive so the game stays active and test zero leaks.
  state.crew.fuchs.infected = true;
  state.crew.fuchs.infectedOnTurn = 1;
  state.crew.fuchs.pos = { ...parked };

  const rec = getRoomCenter('rec_room');
  const lab = getRoomCenter('lab');
  const kennel = getRoomCenter('kennel');
  const storage = getRoomCenter('storage');
  const radio = getRoomCenter('radio_room');

  // 1. INTERCOM: power on, Garry finds Norris in the Lab while MacReady is in Rec Room.
  state.powerOn = true;
  state.crew.macready.pos = { ...rec };
  state.crew.norris.pos = { ...lab };
  state.crew.garry.pos = { x: lab.x + 1, y: lab.y };
  recordDeath(state, 'norris', 4, "Norris was killed by Fuchs's covert attack.");

  // 2. RUNNER: power off, Childs finds Blair in the Kennel.
  state.powerOn = false;
  state.crew.blair.pos = { ...kennel };
  state.crew.childs.pos = { x: kennel.x + 1, y: kennel.y };
  recordDeath(state, 'blair', 5, "Blair was killed by Fuchs's covert attack.");

  // 3. ROLL_CALL: nobody near Copper in Storage.
  state.crew.copper.pos = { ...storage };
  recordDeath(state, 'copper', 6, 'Copper was killed by hypothermia.');

  // 4. WITNESSED: MacReady and Garry are in Radio Room when Palmer dies.
  state.powerOn = true;
  state.crew.macready.pos = { ...radio };
  state.crew.garry.pos = { x: radio.x + 1, y: radio.y };
  state.crew.palmer.pos = { ...radio };
  recordDeath(state, 'palmer', 7, "Palmer was killed by Fuchs's covert attack.");

  return state;
}

function buildFrozenState(macreadyHp: number): SimState {
  const state = createGame(77, { maxTurns: 500 });
  const rec = getRoomCenter('rec_room');
  const storage = getRoomCenter('storage');
  for (const id of CREW_IDS) {
    state.crew[id].infected = false;
    state.crew[id].infectedOnTurn = null;
    state.crew[id].hp = 4;
    state.crew[id].pos = { ...storage };
  }
  // Restrained Thing in Kennel keeps the watch active without moving or attacking.
  state.crew.fuchs.infected = true;
  state.crew.fuchs.infectedOnTurn = 0;
  state.crew.fuchs.pos = getRoomCenter('kennel');
  state.social.restrained.fuchs = 10;

  state.turn = 2;
  state.stationTemp = -40;
  state.powerOn = false;
  state.generatorDamaged = true;
  state.station.fuel = 0;

  state.crew.macready.pos = { ...rec };
  state.crew.macready.hp = macreadyHp;
  // Garry stands beside MacReady at 1 HP (visible warning); Norris is in Storage at 1 HP (hidden warning).
  state.crew.garry.pos = { x: rec.x + 1, y: rec.y };
  state.crew.garry.hp = 1;
  state.social.restrained.garry = 10;
  state.crew.norris.pos = { ...storage };
  state.crew.norris.hp = 1;
  state.social.restrained.norris = 10;
  return state;
}

test('renders all four M10 death-report discovery methods with witnessed cause gating and zero hidden leaks', async ({ page }) => {
  const state = buildFourMethodState();
  await loadState(page, state);
  await expect(page.locator('#turn')).toHaveText('Turn 07 / 500');

  const log = page.locator('#log');
  const norrisLine = log.locator('div', { hasText: 'Norris found dead' });
  await expect(norrisLine).toContainText('INTERCOM / Discovered by Garry');
  await expect(norrisLine).toContainText('Body at Lab');
  await expect(norrisLine).not.toContainText(/Witnesses:|Cause:|Fuchs|killed by/);

  const blairLine = log.locator('div', { hasText: 'Blair found dead' });
  await expect(blairLine).toContainText('RUNNER / Discovered by Childs');
  await expect(blairLine).toContainText('Body at Kennel');
  await expect(blairLine).not.toContainText(/Witnesses:|Cause:|Fuchs|killed by/);

  const copperLine = log.locator('div', { hasText: 'Copper found dead' });
  await expect(copperLine).toContainText('ROLL CALL');
  await expect(copperLine).toContainText('Body at Storage');
  await expect(copperLine).not.toContainText(/Discovered by|Witnesses:|Cause:|hypothermia/);

  const palmerLine = log.locator('div', { hasText: 'Palmer found dead' });
  await expect(palmerLine).toContainText('WITNESSED / Discovered by MacReady');
  await expect(palmerLine).toContainText('Body at Radio Room');
  await expect(palmerLine).toContainText('Witnesses: MacReady, Garry');
  await expect(palmerLine).toContainText("Cause: Palmer was killed by Fuchs's covert attack.");

  const report = page.locator('#death-report');
  const fileDialog = page.locator('#file');

  // Unwitnessed INTERCOM file: no cause or witnesses, closes cleanly via Escape.
  await page.locator('#crew tr', { hasText: 'Norris' }).getByRole('button').click();
  await expect(fileDialog).toBeVisible();
  await expect(report).toBeVisible();
  await expect(report).toHaveAttribute('aria-labelledby', 'death-title');
  await expect(page.locator('#death-title')).toHaveText('Death report / T04');
  await expect(report).toContainText('INTERCOM / Discovered by Garry');
  await expect(report).toContainText('Body at Lab');
  await expect(report).not.toContainText(/Witnesses:|Cause:|Fuchs/);
  await page.keyboard.press('Escape');
  await expect(fileDialog).not.toBeVisible();

  // Unwitnessed ROLL_CALL file: no discoverer, no cause.
  await page.locator('#crew tr', { hasText: 'Copper' }).getByRole('button').click();
  await expect(report).toContainText('ROLL CALL');
  await expect(report).toContainText('Body at Storage');
  await expect(report).not.toContainText(/Discovered by|Witnesses:|Cause:|hypothermia/);
  await page.keyboard.press('Escape');

  // Witnessed file: displays witnesses and cause.
  await page.locator('#crew tr', { hasText: 'Palmer' }).getByRole('button').click();
  await expect(page.locator('#death-title')).toHaveText('Death report / T07');
  await expect(report).toContainText('WITNESSED / Discovered by MacReady');
  await expect(report).toContainText('Witnesses: MacReady, Garry');
  await expect(report).toContainText("Cause: Palmer was killed by Fuchs's covert attack.");
  await page.keyboard.press('Escape');

  // Living crew file clears and hides the death-report section.
  await page.locator('#crew tr', { hasText: 'Garry' }).getByRole('button').click();
  await expect(report).toBeHidden();
  await page.keyboard.press('Escape');

  // Hidden sim internals must never appear in the live DOM.
  const domText = await page.evaluate(() => document.body.innerText);
  for (const secret of ['infectedOnTurn', 'infected']) {
    expect(domText).not.toContain(secret);
  }
});

test('displays hypothermia countdown, lethal alert, sight-gated personal thermal warnings, timeline label, and clears on watch end', async ({ page }) => {
  await page.goto('/');
  const banner = page.locator('#hypothermia');
  await expect(banner).toHaveAttribute('role', 'alert');
  await expect(banner).toHaveAttribute('aria-atomic', 'true');
  await expect(banner).toBeHidden();

  // Non-lethal for MacReady (2 HP), Garry warned in sight (1 HP), Norris out of sight (1 HP).
  await loadState(page, buildFrozenState(2));
  await expect(banner).toBeVisible();
  await expect(banner).not.toHaveClass(/lethal/);
  await expect(banner).toContainText('Hypothermia / Next strike in 2 turns (T04)');

  await page.keyboard.press('.');
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 500');
  await expect(banner).toContainText('Next strike in 1 turn (T04)');
  await expect(banner).not.toContainText('lethal for MacReady');
  await expect(banner).toContainText('Warnings: Garry');
  await expect(banner).not.toContainText('Norris');
  await expect(page.locator('#log .cold-warning')).toContainText('Garry is shaking badly');
  await expect(page.locator('#log')).not.toContainText('Norris is shaking badly');

  // Timeline labels personal THERMAL entries as "Hypothermia warning" and supports keyboard open/close.
  await page.keyboard.press('t');
  const timeline = page.locator('#timeline');
  await expect(timeline).toBeVisible();
  await expect(timeline).toContainText('Hypothermia warning');
  await expect(timeline).toContainText('Garry is shaking badly');
  await expect(timeline).not.toContainText('Norris is shaking badly');
  await page.keyboard.press('Escape');
  await expect(timeline).not.toBeVisible();

  // Lethal for MacReady (1 HP): pre-strike turn turns banner lethal, then strike ends watch and clears banner.
  await loadState(page, buildFrozenState(1));
  await page.keyboard.press('.');
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 500');
  await expect(banner).toHaveClass(/lethal/);
  await expect(banner).toContainText('Next strike in 1 turn (T04)');
  await expect(banner).toContainText('Next strike lethal for MacReady');
  await expect(banner).toContainText('Warnings: MacReady, Garry');

  await page.keyboard.press('.');
  await expect(banner).toBeHidden();
  await expect(banner).not.toHaveClass(/lethal/);
});

test('renders M10 lethal hypothermia banner and death report on mobile with zero horizontal overflow and keyboard access', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = buildFourMethodState();
  state.stationTemp = -40;
  state.turn = 7;
  state.crew.macready.hp = 1;
  const from = state.events.length;
  state.events.push({
    turn: 7,
    type: 'THERMAL',
    targetId: 'macready',
    message: 'HYPOTHERMIA WARNING: MacReady can no longer feel his hands. One more stretch in this cold will kill him.',
  });
  perceiveTurn(state, from);

  await loadState(page, state);

  const banner = page.locator('#hypothermia');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveClass(/lethal/);
  await expect(banner).toContainText('Next strike in 1 turn (T08)');
  await expect(banner).toContainText('Next strike lethal for MacReady');

  const bannerBox = await banner.boundingBox();
  expect(bannerBox).not.toBeNull();
  expect(bannerBox!.x).toBeGreaterThanOrEqual(0);
  expect(bannerBox!.x + bannerBox!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Switch to Crew files tab on mobile and verify witnessed death report fits without overflow.
  await page.locator('button[data-view="crew"]').click();
  await page.locator('#crew tr', { hasText: 'Palmer' }).getByRole('button').click();
  await expect(page.locator('#death-report')).toBeVisible();
  await expect(page.locator('#death-report')).toContainText('Witnesses: MacReady, Garry');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#file')).not.toBeVisible();

  // Radio log tab shows formatted death reports and cold warning with zero overflow.
  await page.locator('button[data-view="radio"]').click();
  await expect(page.locator('#log .cold-warning')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
