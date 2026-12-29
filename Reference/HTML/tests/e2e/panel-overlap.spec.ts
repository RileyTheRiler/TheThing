import { expect, test, type Page } from '@playwright/test';
import { createGame, serializeState } from '../../src/sim';

// Test the actual painted layout, including frames between input and settlement.
// A dialog, receiver boot cover, scanlines and map markers intentionally overlay
// other content. Compare peer panels, then the independent rows inside each.
async function watchPanels(page: Page) {
  return page.evaluateHandle(() => {
    const groups = [
      'main > header, #bulletin, #crew-trust, #hypothermia, #guidance, .views, .map, .readouts > section, #console, .radio, main > form',
      '#social, .pressure',
      '.stats > div, #gauges, #ambient-telemetry',
      '.ambient-row > *',
      '.deck-head, #grid, #deck, .scan, .legend',
      '#console > h2, .dispatch-line, #controls > .row, #door-actions',
      '.radio > h2, .log-tools, #log',
    ];
    let frame = 0, request = 0, last = 0, overlapMs = 0, glitchFrames = 0;
    let first: { frame: number; pair: string; width: number; height: number } | null = null;
    const seen = new Set<string>();
    let overflow = 0;
    function sample(now: number) {
      frame++;
      if (document.body.classList.contains('power-glitch')) glitchFrames++;
      let hit = false;
      overflow = Math.max(overflow, document.documentElement.scrollWidth - innerWidth);
      for (const group of groups) {
        const boxes = Array.from(document.querySelectorAll<HTMLElement>(group), (el, i) => ({
          name: el.id || el.className || el.localName + '[' + i + ']',
          rect: el.getBoundingClientRect(),
        })).filter(b => b.rect.width && b.rect.height);
        for (const [i, a] of boxes.entries()) {
          seen.add(a.name);
          for (const b of boxes.slice(i + 1)) {
            const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
            const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
            if (width <= 0 || height <= 0) continue;
            hit = true;
            first ??= { frame, pair: a.name + ' / ' + b.name, width, height };
          }
        }
      }
      if (last) overlapMs += now - last;
      last = hit ? now : 0;
      request = requestAnimationFrame(sample);
    }
    request = requestAnimationFrame(sample);
    return () => {
      cancelAnimationFrame(request);
      return { frame, first, overlapMs, overflow, glitchFrames, seen: [...seen] };
    };
  });
}

for (const [width, height] of [[1440, 900], [761, 900], [844, 390], [568, 320], [390, 844], [320, 568]] as const) {
  test.describe(`CRT panels ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: width < 951, isMobile: width < 951 });
    test('stay separate through view changes and a live blackout', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: width === 320 ? 'reduce' : 'no-preference' });
      await page.goto('/');
      await expect(page.locator('#deck')).toBeVisible({ timeout: 10_000 });
      const state = createGame(1982);
      state.station.fuel = 1;
      state.station.fuelDrums = 0;
      await page.evaluate(raw => localStorage.setItem('rose.watch.v3', raw), serializeState(state));
      await page.locator('#menu').click();
      await page.locator('#load').click();
      await expect(page.locator('#power')).toHaveText('Online');
      const monitor = await watchPanels(page);
      if (width > 760) {
        await page.locator('#layout').click();
        await expect(page.locator('#layout')).toHaveAttribute('aria-pressed', 'true');
      }
      await page.locator('#display').click();
      await expect(page.locator('#grid')).toBeVisible();
      await page.locator('#theme').click();
      await page.keyboard.press('.');
      await expect(page.locator('#power')).toHaveText('Offline');
      await page.evaluate(() => new Promise<void>(resolve => {
        const start = performance.now();
        const tick = (now: number) => now - start >= 1000 ? resolve() : requestAnimationFrame(tick);
        requestAnimationFrame(tick);
      }));
      if (width <= 760) {
        for (const tab of ['crew', 'radio', 'map']) await page.locator(`button[data-view="${tab}"]`).click();
      }
      await page.locator('#display').click();
      await expect(page.locator('#deck')).toBeVisible();
      await expect(page.locator('#turn')).toContainText('Turn 01');
      const result = await monitor.evaluate(finish => finish());
      expect(result.frame).toBeGreaterThan(2);
      expect(result.glitchFrames > 0).toBe(width !== 320);
      expect(result.seen).toEqual(expect.arrayContaining(['grid', 'deck', 'crew-trust', 'console', 'roster', 'radio', 'ambient-telemetry']));
      expect(result.first, JSON.stringify(result)).toBeNull();
      expect(result.overlapMs).toBe(0);
      expect(result.overflow).toBe(0);
    });
  });
}
