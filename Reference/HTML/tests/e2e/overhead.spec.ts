import { expect, test, type Page } from '@playwright/test';
import { createGame, serializeState } from '../../src/sim';

async function waitForOverhead(page: Page) {
  await expect(page.locator('#deck')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#display')).toBeVisible();
  await expect(page.locator('#display')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#display')).toHaveText('CRT map');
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

async function loadStateIntoBrowser(page: Page, state: ReturnType<typeof createGame>) {
  await page.evaluate((raw) => localStorage.setItem('rose.watch.v3', raw), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#station-menu')).toBeHidden();
}

test.describe('Overhead pixel-art renderer & graphical UI', () => {
  test('loads graphical assets cleanly, renders overhead canvas, and toggles CRT map', async ({ page }) => {
    const errors: string[] = [];
    const failedReqs: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('requestfailed', (req) => failedReqs.push(req.url()));

    await page.goto('/');
    await waitForOverhead(page);

    const canvasStats = await page.evaluate(() => {
      const c = document.getElementById('deck') as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let painted = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] !== 6 || d[i + 1] !== 23 || d[i + 2] !== 41) painted++;
      }
      return { width: c.width, height: c.height, paintedRatio: painted / (c.width * c.height) };
    });
    expect(canvasStats.width).toBeGreaterThan(500);
    expect(canvasStats.height).toBeGreaterThan(300);
    expect(canvasStats.paintedRatio).toBeGreaterThan(0.8);

    const webpAssets = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((r) => r.name)
        .filter((n) => /\.webp(\?|$)/i.test(n)),
    );
    expect(webpAssets.length).toBeGreaterThanOrEqual(7);

    // Toggle Overhead -> CRT map and verify all 10 rooms, 12 vents, 400 cells, and 8 crew remain intact.
    await page.locator('#display').click();
    await expect(page.locator('#deck')).toBeHidden();
    await expect(page.locator('#grid')).toBeVisible();
    await expect(page.locator('#display')).toHaveText('Overhead');
    await expect(page.locator('#display')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#grid > span')).toHaveCount(400);
    await expect(page.locator('#grid > [data-room]')).toHaveCount(10);
    await expect(page.locator('#grid > span.vent')).toHaveCount(12);
    await expect(page.locator('#crew tr')).toHaveCount(8);

    // Toggle back to Overhead.
    await page.locator('#display').click();
    await waitForOverhead(page);

    // Optional soundtrack controls live in Station command, start/stop cleanly, and do not steal P (Repair radio).
    await page.locator('#menu').click();
    const soundtrack = page.locator('#soundtrack');
    const volume = page.locator('#volume');
    await expect(soundtrack).toBeVisible();
    await expect(soundtrack).not.toBeChecked();
    await expect(volume).toBeVisible();
    await soundtrack.check();
    await expect(soundtrack).toBeChecked();
    await volume.fill('30');
    await soundtrack.uncheck();
    await expect(soundtrack).not.toBeChecked();
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await expect(soundtrack).not.toBeChecked();

    expect(errors).toEqual([]);
    expect(failedReqs).toEqual([]);
  });

  test('tracks camera across rooms, selects crew on canvas, and preserves deck across movement, vents, blood test, save/load, and restart', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForOverhead(page);

    // Verify all 10 rooms exist in the room selector and panning to opposite station corners updates the viewport.
    await expect(page.locator('#sector option')).toHaveCount(11); // Follow @ + 10 rooms
    const cornerHashes = new Set<string>();
    for (const roomId of ['infirmary', 'storage', 'kennel', 'generator']) {
      await page.locator('#sector').selectOption(roomId);
      cornerHashes.add(await canvasHash(page));
    }
    expect(cornerHashes.size).toBe(4);

    // Moving south resets sector focus back to Follow @ and updates canvas aria-label.
    await page.locator('button[data-key="s"]').click();
    await expect(page.locator('#sector')).toHaveValue('');
    await expect(page.locator('#location')).toHaveText('Rec Room / 07,08');
    await expect(page.locator('#deck')).toHaveAttribute(
      'aria-label',
      'Orange parka / Rec Room / Arrow keys to move',
    );

    // Hover & click visible crew sprite (Garry) on #deck canvas to open Crew File.
    const hitPoint = await page.evaluate(() => {
      const c = document.getElementById('deck') as HTMLCanvasElement;
      const r = c.getBoundingClientRect();
      for (let y = 12; y < r.height - 12; y += 12) {
        for (let x = 12; x < r.width - 12; x += 12) {
          c.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
          if (c.title && c.title !== 'MacReady') {
            return { title: c.title, x: r.left + x, y: r.top + y };
          }
        }
      }
      return null;
    });
    expect(hitPoint).not.toBeNull();
    await page.mouse.click(hitPoint!.x, hitPoint!.y);
    await expect(page.locator('#file')).toBeVisible();
    await expect(page.locator('#identity')).toHaveText(hitPoint!.title);
    await page.keyboard.press('Escape');
    await expect(page.locator('#file')).toBeHidden();

    // Execute a vent jump from Rec Room vent (07,08) and verify overhead view updates.
    const beforeVent = await canvasHash(page);
    await page.locator('button[data-key="v"]').click();
    await expect(page.locator('#location')).not.toHaveText('Rec Room / 07,08');
    await expect.poll(() => canvasHash(page)).not.toBe(beforeVent);

    // Save/load v8 round-trip keeps overhead view visible and restores turn/position.
    await page.locator('#menu').click();
    await page.locator('#save').click();
    await expect(page.locator('#slot')).toContainText('Saved');
    await page.keyboard.press('Escape');
    const savedLoc = await page.locator('#location').textContent();

    await page.locator('button[data-key="."]').click();
    await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
    await expect(page.locator('#location')).toHaveText(savedLoc!);
    await waitForOverhead(page);

    // Restart with a chosen Incident ID and run a blood test while Overhead is active.
    await page.locator('#incident-options > summary').click();
    await page.locator('#seed').fill('1982');
    await page.getByRole('button', { name: /New game/i }).click();
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
    await waitForOverhead(page);

    await page.locator('button[data-key="b"]').click();
    await expect(page.locator('#phase')).toContainText('HEATING');
    for (let i = 0; i < 6; i++) {
      const ph = (await page.locator('#phase').textContent()) ?? '';
      if (ph.includes('READY') || ph === 'IDLE') break;
      await page.locator('button[data-key="h"]').click();
    }
    if (((await page.locator('#phase').textContent()) ?? '').includes('READY')) {
      await page.locator('button[data-key="a"]').click();
    }
    await expect(page.locator('#phase')).toHaveText('IDLE');
  });

  test('never reveals hidden infection or unseen crew on the canvas, and darkens on power failure', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForOverhead(page);

    // Remote room scan must not draw or expose off-screen crew sprites (fog-of-war).
    await page.locator('#sector').selectOption('generator');
    const remoteHoverTitles = await page.evaluate(() => {
      const c = document.getElementById('deck') as HTMLCanvasElement;
      const r = c.getBoundingClientRect();
      const found = new Set<string>();
      for (let y = 12; y < r.height - 12; y += 18) {
        for (let x = 12; x < r.width - 12; x += 18) {
          c.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
          if (c.title) found.add(c.title);
        }
      }
      return [...found];
    });
    expect(remoteHoverTitles).toEqual([]);

    // Place all 8 crew visibly in Rec Room and verify pixel-exact identity between clean vs hidden infected Blair.
    const buildAllEight = (blairInfected: boolean, blairExposed: boolean, powerOn: boolean) => {
      const s = createGame(1982);
      const coords = {
        macready: { x: 6, y: 7 },
        childs: { x: 7, y: 7 },
        blair: { x: 8, y: 7 },
        copper: { x: 9, y: 7 },
        palmer: { x: 6, y: 9 },
        fuchs: { x: 7, y: 9 },
        garry: { x: 8, y: 9 },
        norris: { x: 9, y: 9 },
      } as const;
      for (const [id, pos] of Object.entries(coords) as Array<[keyof typeof coords, { x: number; y: number }]>) {
        s.crew[id].pos = { ...pos };
        s.crew[id].alive = true;
        s.crew[id].infected = id === 'blair' ? blairInfected : false;
        s.crew[id].exposed = id === 'blair' ? blairExposed : false;
      }
      s.powerOn = powerOn;
      return s;
    };

    await page.locator('#sector').selectOption('');
    await loadStateIntoBrowser(page, buildAllEight(false, false, true));
    await page.evaluate(() => {
      const c = document.getElementById('deck') as HTMLCanvasElement;
      (window as unknown as { __cleanPixels?: Uint8ClampedArray }).__cleanPixels =
        c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.slice();
    });

    await loadStateIntoBrowser(page, buildAllEight(true, false, true));
    const diffs = await page.evaluate(() => {
      const c = document.getElementById('deck') as HTMLCanvasElement;
      const cur = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      const prev = (window as unknown as { __cleanPixels?: Uint8ClampedArray }).__cleanPixels!;
      if (cur.length !== prev.length) return -1;
      let n = 0;
      for (let i = 0; i < cur.length; i++) if (cur[i] !== prev[i]) n++;
      return n;
    });

    // Zero pixel differences across the entire canvas when infection is hidden (unexposed).
    expect(diffs).toBe(0);

    // Once exposed, the public "! Blair" indicator renders on the canvas.
    await loadStateIntoBrowser(page, buildAllEight(true, true, true));
    const exposedHash = await canvasHash(page);
    await loadStateIntoBrowser(page, buildAllEight(true, false, true));
    const unexposedHash = await canvasHash(page);
    expect(exposedHash).not.toBe(unexposedHash);

    // Power failure darkens the canvas and toggles body.emergency.
    const meanLuma = () =>
      page.evaluate(() => {
        const c = document.getElementById('deck') as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 16) sum += d[i]! + d[i + 1]! + d[i + 2]!;
        return sum / (d.length / 16);
      });
    const litLuma = await meanLuma();
    await loadStateIntoBrowser(page, buildAllEight(true, false, false));
    await expect(page.locator('body')).toHaveClass(/\bemergency\b/);
    const darkLuma = await meanLuma();
    expect(darkLuma).toBeLessThan(litLuma * 0.75);
  });

  test('renders cleanly across desktop, tablet, and mobile viewports with zero horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForOverhead(page);

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 820, height: 1180 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      const metrics = await page.evaluate(() => {
        const c = document.getElementById('deck') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const scan = document.querySelector('.scan')!.getBoundingClientRect();
        const disp = document.getElementById('display')!.getBoundingClientRect();
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          width: Math.round(r.width),
          height: Math.round(r.height),
          canvasWidth: c.width,
          canvasHeight: c.height,
          gapToScan: Math.round(scan.top - r.bottom),
          displayWidth: Math.round(disp.width),
          displayHeight: Math.round(disp.height),
        };
      });
      expect(metrics.overflowX).toBe(false);
      expect(metrics.width).toBeGreaterThan(250);
      expect(metrics.height).toBeGreaterThan(200);
      expect(metrics.canvasWidth).toBeGreaterThan(0);
      expect(metrics.canvasHeight).toBeGreaterThan(0);
      if (viewport.width === 820) {
        // Tablet deck flexes cleanly to fill the panel height above .scan.
        expect(metrics.gapToScan).toBeLessThanOrEqual(8);
      }
      if (viewport.width === 390) {
        // Mobile CRT/Overhead toggle meets 44px touch target sizing.
        expect(metrics.displayWidth).toBeGreaterThanOrEqual(44);
        expect(metrics.displayHeight).toBeGreaterThanOrEqual(44);
      }
    }

    // On mobile, switching views hides/shows the map panel cleanly without horizontal overflow.
    await page.locator('.views button[data-view="crew"]').click();
    await expect(page.locator('.roster')).toBeVisible();
    await expect(page.locator('#deck')).toBeHidden();
    await page.locator('.views button[data-view="map"]').click();
    await expect(page.locator('#deck')).toBeVisible();
  });

  test('supports wide/split HUD, directional walking & footsteps, all 8 crew portraits, and blizzard shading', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForOverhead(page);

    // Wide view is default on desktop, showing #field-status and #layout ("Split view").
    const layoutBtn = page.locator('#layout');
    const fieldStatus = page.locator('#field-status');
    await expect(page.locator('body')).not.toHaveClass(/\bsplit\b/);
    await expect(layoutBtn).toBeVisible();
    await expect(layoutBtn).toHaveText('Split view');
    await expect(layoutBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(fieldStatus).toBeVisible();
    await expect(fieldStatus).toContainText(/T00.*Power on.*Clear/);

    // Toggle to Split view and verify layout switches cleanly, then return to Wide view.
    await layoutBtn.click();
    await expect(page.locator('body')).toHaveClass(/\bsplit\b/);
    await expect(layoutBtn).toHaveText('Wide view');
    await expect(layoutBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(fieldStatus).toBeHidden();
    await layoutBtn.click();
    await expect(page.locator('body')).not.toHaveClass(/\bsplit\b/);
    await expect(layoutBtn).toHaveText('Split view');

    // Enable audio cues to exercise footstep synth during directional movement.
    await page.locator('#menu').click();
    await page.locator('#sound').check();
    await page.keyboard.press('Escape');

    // Move South, North, West, East — directional facing produces distinct canvas frames on the same tile.
    await page.locator('button[data-key="s"]').click();
    await page.waitForTimeout(320);
    await page.locator('button[data-key="n"]').click();
    await page.waitForTimeout(320);
    const northHash = await canvasHash(page);

    await page.locator('button[data-key="w"]').click();
    await page.waitForTimeout(320);
    await page.locator('button[data-key="e"]').click();
    await page.waitForTimeout(320);
    const eastHash = await canvasHash(page);
    expect(eastHash).not.toBe(northHash);

    // Verify all 8 crew files render unique square portraits from the 4x2 faces.webp atlas.
    const crewIds = ['macready', 'childs', 'blair', 'copper', 'palmer', 'fuchs', 'garry', 'norris'] as const;
    const positions = new Set<string>();
    for (const id of crewIds) {
      await page.locator(`#crew-${id}`).click();
      await expect(page.locator('#file')).toBeVisible();
      const portrait = await page.evaluate(() => {
        const el = document.getElementById('portrait')!;
        const r = el.getBoundingClientRect();
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          bgPos: el.style.backgroundPosition,
          hasWebp: getComputedStyle(el).backgroundImage.includes('.webp'),
        };
      });
      expect(portrait.w).toBeGreaterThanOrEqual(72);
      expect(Math.abs(portrait.w - portrait.h)).toBeLessThanOrEqual(2);
      expect(portrait.hasWebp).toBe(true);
      positions.add(portrait.bgPos);
      await page.keyboard.press('Escape');
      await expect(page.locator('#file')).toBeHidden();
    }
    expect(positions.size).toBe(8);

    // Blizzard state toggles body.blizzard, updates #field-status, and shifts corner vignette shading.
    const cornerBlue = () =>
      page.evaluate(() => {
        const c = document.getElementById('deck') as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, 24, 24).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i + 2]!;
        return sum / (d.length / 4);
      });
    const clearState = createGame(1982);
    clearState.station.stormActive = false;
    await loadStateIntoBrowser(page, clearState);
    await expect(page.locator('body')).not.toHaveClass(/\bblizzard\b/);
    const clearCornerB = await cornerBlue();

    const stormState = createGame(1982);
    stormState.station.stormActive = true;
    await loadStateIntoBrowser(page, stormState);
    await expect(page.locator('body')).toHaveClass(/\bblizzard\b/);
    await expect(fieldStatus).toContainText('Blizzard');
    const stormCornerB = await cornerBlue();
    expect(stormCornerB).toBeGreaterThan(clearCornerB + 10);

    expect(errors).toEqual([]);
  });
});
