import { expect, test, type Page } from '@playwright/test';
import { createGame, serializeState, type SimState } from '../../src/sim';

async function loadState(page: Page, state: SimState) {
  await page.evaluate((raw) => localStorage.setItem('rose.watch.v3', raw), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#station-menu')).toBeHidden();
}

test.describe('Ambient Life 1982 CRT Presentation Pass', () => {
  test('renders green/amber CRT scanlines, ~500ms cursor blink, and Receiver toggles with persistence', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');

    // 1. Green CRT scanline overlay (body::after) & cursor blink (#log div:last-child::after)
    const greenOverlay = await page.evaluate(() => {
      const style = getComputedStyle(document.body, '::after');
      return {
        display: style.display,
        bg: style.backgroundImage,
        zIndex: style.zIndex,
        pointerEvents: style.pointerEvents,
      };
    });
    expect(greenOverlay.display).not.toBe('none');
    expect(greenOverlay.bg).toContain('repeating-linear-gradient');
    expect(greenOverlay.bg).toContain('radial-gradient');
    expect(greenOverlay.zIndex).toBe('999');
    expect(greenOverlay.pointerEvents).toBe('none');

    // Switch to Amber phosphor and verify scanline overlay adapts its tint while remaining active
    await page.locator('#theme').click();
    await expect(page.locator('body')).toHaveClass(/\bamber\b/);
    const amberOverlay = await page.evaluate(() => {
      const style = getComputedStyle(document.body, '::after');
      return { display: style.display, bg: style.backgroundImage };
    });
    expect(amberOverlay.display).not.toBe('none');
    expect(amberOverlay.bg).toContain('repeating-linear-gradient');
    expect(amberOverlay.bg).not.toBe(greenOverlay.bg);

    // ~500ms block cursor blink (1s period, steps(2, start) = 500ms on / 500ms off)
    const cursorStyle = await page.evaluate(() => {
      const last = document.querySelector('#log div:last-child');
      if (!last) return null;
      const s = getComputedStyle(last, '::after');
      return {
        content: s.content,
        animationName: s.animationName,
        animationDuration: s.animationDuration,
        animationTimingFunction: s.animationTimingFunction,
        animationIterationCount: s.animationIterationCount,
      };
    });
    expect(cursorStyle).not.toBeNull();
    expect(cursorStyle!.content).toContain('▮');
    expect(cursorStyle!.animationName).toBe('crt-cursor');
    expect(cursorStyle!.animationDuration).toBe('1s');
    expect(cursorStyle!.animationTimingFunction).toBe('steps(2, start)');
    expect(cursorStyle!.animationIterationCount).toBe('infinite');

    // 2. #station-menu Receiver toggles: #crt-effects, #reduced-motion, #plain, #sound
    await page.locator('#menu').click();
    await expect(page.locator('#station-menu')).toBeVisible();

    const crtToggle = page.locator('#station-menu #crt-effects');
    const motionToggle = page.locator('#station-menu #reduced-motion');
    const plainToggle = page.locator('#station-menu #plain');
    const soundToggle = page.locator('#station-menu #sound');

    await expect(crtToggle).toBeChecked();
    await expect(motionToggle).not.toBeChecked();
    await expect(plainToggle).not.toBeChecked();

    // Disable CRT effects only -> body.no-crt hides scanlines, cursor blink still active
    await crtToggle.uncheck();
    await expect(page.locator('body')).toHaveClass(/\bno-crt\b/);
    await expect(page.locator('body')).not.toHaveClass(/\breduced-motion\b/);
    await expect(plainToggle).not.toBeChecked();
    expect(await page.evaluate(() => getComputedStyle(document.body, '::after').display)).toBe('none');

    // Enable Reduced Motion as well -> syncs #plain and stops cursor blink animation
    await motionToggle.check();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    await expect(page.locator('body')).toHaveClass(/\bplain\b/);
    await expect(plainToggle).toBeChecked();
    const reducedCursorAnim = await page.evaluate(() => {
      const last = document.querySelector('#log div:last-child');
      return last ? getComputedStyle(last, '::after').animationName : null;
    });
    expect(reducedCursorAnim).toBe('none');

    // Audio toggle works cleanly in #station-menu
    if (await soundToggle.isEnabled()) {
      await soundToggle.check();
      await expect(soundToggle).toBeChecked();
      await soundToggle.uncheck();
      await expect(soundToggle).not.toBeChecked();
    }

    // Reload and verify CRT/Reduced-Motion prefs persisted in localStorage
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/\bno-crt\b/);
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    await expect(page.locator('body')).toHaveClass(/\bplain\b/);

    // Unchecking #plain restores both CRT effects and motion
    await page.locator('#menu').click();
    await page.locator('#station-menu #plain').uncheck();
    await expect(page.locator('body')).not.toHaveClass(/\bno-crt\b/);
    await expect(page.locator('body')).not.toHaveClass(/\breduced-motion\b/);
    await expect(page.locator('body')).not.toHaveClass(/\bplain\b/);
    await expect(page.locator('#station-menu #crt-effects')).toBeChecked();
    await expect(page.locator('#station-menu #reduced-motion')).not.toBeChecked();

    expect(errors).toEqual([]);
  });

  test('gates power-outage glitch strictly to live power failures when CRT is on and motion is allowed', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');

    // Loading an already-offline save must NEVER trigger body.power-glitch
    const offlineState = createGame(1982);
    offlineState.powerOn = false;
    offlineState.station.fuel = 0;
    await loadState(page, offlineState);
    await expect(page.locator('#power')).toHaveText('Offline');
    await expect(page.locator('body')).not.toHaveClass(/\bpower-glitch\b/);

    // Live turn where generator runs dry (fuel 1 -> 0, powerOn true -> false) triggers transient glitch
    const dyingGen = createGame(1982);
    dyingGen.powerOn = true;
    dyingGen.station.fuel = 1;
    dyingGen.station.fuelDrums = 0;
    await loadState(page, dyingGen);
    await expect(page.locator('#power')).toHaveText('Online');
    await expect(page.locator('body')).not.toHaveClass(/\bpower-glitch\b/);

    await page.keyboard.press('.');
    await expect(page.locator('#power')).toHaveText('Offline');
    await expect(page.locator('body')).toHaveClass(/\bpower-glitch\b/);
    // Transient non-looping glitch clears automatically after ~480ms
    await expect(page.locator('body')).not.toHaveClass(/\bpower-glitch\b/, { timeout: 2000 });

    // Disable CRT effects -> same live power failure must NOT trigger body.power-glitch
    await page.locator('#menu').click();
    await page.locator('#station-menu #crt-effects').uncheck();
    await page.keyboard.press('Escape');
    await loadState(page, dyingGen);
    await page.keyboard.press('.');
    await expect(page.locator('#power')).toHaveText('Offline');
    await expect(page.locator('body')).not.toHaveClass(/\bpower-glitch\b/);

    // Re-enable CRT effects, enable Reduced Motion -> must NOT trigger body.power-glitch
    await page.locator('#menu').click();
    await page.locator('#station-menu #crt-effects').check();
    await page.locator('#station-menu #reduced-motion').check();
    await page.keyboard.press('Escape');
    await loadState(page, dyingGen);
    await page.keyboard.press('.');
    await expect(page.locator('#power')).toHaveText('Offline');
    await expect(page.locator('body')).not.toHaveClass(/\bpower-glitch\b/);

    expect(errors).toEqual([]);
  });

  test('renders directional temperature trends and equipment/acoustic readouts cleanly across desktop and mobile', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');

    // Initial state preserves #station/#local text contracts and shows steady trends + baseline telemetry
    await expect(page.locator('#station')).toHaveText(/^-?\d+°C$/);
    await expect(page.locator('#local')).toHaveText(/^-?\d+°C$/);
    await expect(page.locator('#station-trend')).toHaveText('─ STEADY');
    await expect(page.locator('#local-trend')).toHaveText('─ STEADY');
    await expect(page.locator('#equipment-activity')).toContainText(/T00 · TELEMETRY \/ GEN ONLINE/);
    await expect(page.locator('#acoustic-report')).toContainText(/T00 · GENERATOR HUM/);

    // Falling temperature on power outage -> ▼ -N°C + urgent badge + GEN FAULT / THERMAL CREAK
    const coolingState = createGame(1982);
    coolingState.powerOn = false;
    coolingState.station.fuel = 0;
    coolingState.station.stormActive = false;
    coolingState.stationTemp = -14;
    await loadState(page, coolingState);
    await expect(page.locator('#equipment-activity')).toContainText(/GEN FAULT/);
    await expect(page.locator('#acoustic-report')).toContainText(/THERMAL CREAK/);

    await page.keyboard.press('.');
    await expect(page.locator('#station-trend')).toHaveAttribute('data-trend', 'down');
    await expect(page.locator('#station-trend')).toContainText(/^▼ -\d+°C$/);
    await expect(page.locator('#station-trend')).toHaveClass(/\burgent\b/);

    // Rising temperature with generator online -> ▲ +N°C
    const warmingState = createGame(1982);
    warmingState.powerOn = true;
    warmingState.station.fuel = 50;
    warmingState.station.stormActive = false;
    warmingState.stationTemp = -10;
    await loadState(page, warmingState);
    await page.keyboard.press('.');
    await expect(page.locator('#station-trend')).toHaveAttribute('data-trend', 'up');
    await expect(page.locator('#station-trend')).toContainText(/^▲ \+\d+°C$/);

    // Rescue ETA + blizzard -> RADIO TX & WIND SHEAR
    const stormRescueState = createGame(1982);
    stormRescueState.powerOn = true;
    stormRescueState.station.stormActive = true;
    stormRescueState.station.rescueEta = 25;
    await loadState(page, stormRescueState);
    await expect(page.locator('#equipment-activity')).toContainText(/RADIO TX \/ MCMURDO LINK · STORM DELAY \(ETA T25\)/);
    await expect(page.locator('#acoustic-report')).toContainText(/WIND SHEAR — EXTERIOR PERIMETER/);

    // Mobile viewport check: zero horizontal overflow with ambient telemetry strip visible
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    expect(errors).toEqual([]);
  });
});
