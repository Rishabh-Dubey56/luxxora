import type { Locator, Page } from '@playwright/test';
import { expect, LIVE_3D, test } from '../support/fixtures.ts';

// Headless browsers draw WebGL in software, which the shop treats as "no graphics chip". Asking for 3D with
// the button wins over that check, so these tests see what a shopper with a normal computer sees.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const painted = () => {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-engine]');
  return !!canvas && canvas.width > 0 && canvas.height > 0;
};

/** How clearly an element shows, with the fading of everything around it. */
const clearness = (el: Element) => {
  let shown = 1;
  for (let e: Element | null = el; e; e = e.parentElement) shown *= Number(getComputedStyle(e).opacity);
  return shown;
};

test.describe('3D', () => {
  test('the hero runs live in WebGL and can be switched off', async ({ page, shop }) => {
    test.slow();
    await page.addInitScript(() => localStorage.getItem('luxora.motion') ?? localStorage.setItem('luxora.motion', 'on'));
    const models: string[] = [];
    page.on('response', (r) => r.url().endsWith('.glb') && models.push(`${r.status()} ${new URL(r.url()).pathname}`));
    await shop.open('/');
    await expect(page.locator(LIVE_3D).first()).toBeAttached({ timeout: 25_000 });
    await expect.poll(() => page.evaluate(painted), { timeout: 25_000 }).toBe(true);
    await expect.poll(() => models.length, { timeout: 25_000 }).toBeGreaterThan(0);
    expect(models.every((m) => m.startsWith('200 ') || m.startsWith('304 '))).toBe(true);
    await page.getByRole('main').getByRole('button', { name: /motion|3D|pause/i }).first().click();
    await expect(page.locator(LIVE_3D)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('luxora.motion'))).toBe('off');
  });

  test('the still picture stays until the live scene covers it', async ({ page, shop }) => {
    test.slow();
    await page.addInitScript(() => {
      localStorage.setItem('luxora.motion', 'on');
      document.cookie = 'lx_intro=1; path=/';
      // How much of the product the two show together in every frame, from the moment the picture is there.
      const seen = { picture: 0, scene: 0, least: 1 };
      Object.assign(window, { seen });
      const clearness = (el: Element | null | undefined) => {
        let shown = el ? 1 : 0;
        for (let e = el; e; e = e.parentElement) shown *= Number(getComputedStyle(e).opacity);
        return shown;
      };
      let there = false;
      const look = () => {
        const hero = document.querySelector('section[aria-label="Featured"]');
        seen.picture = clearness(hero?.querySelector('img'));
        seen.scene = clearness(hero?.querySelector('canvas[data-engine]'));
        there ||= seen.picture > 0.99;
        if (there) seen.least = Math.min(seen.least, 1 - (1 - seen.picture) * (1 - seen.scene));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await shop.open('/');
    const seen = () => page.evaluate(() => (window as unknown as { seen: { picture: number; scene: number; least: number } }).seen);
    await expect.poll(async () => (await seen()).scene, { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => (await seen()).picture).toBe(0);
    expect((await seen()).least).toBeGreaterThan(0.98);
  });

  test('a product can be turned around in 3D', async ({ page, shop }) => {
    test.slow();
    await shop.open('/product/auralis-aura-one');
    await page.getByRole('main').getByRole('button', { name: 'View in 3D' }).click();
    await expect(page.locator(LIVE_3D).first()).toBeAttached({ timeout: 25_000 });
    await expect.poll(() => page.evaluate(painted), { timeout: 25_000 }).toBe(true);
    // The hint shows with the model and has done its job after the first turn.
    const hint = page.getByText('Drag to turn, pinch or scroll to zoom');
    await expect(hint).toHaveCSS('opacity', '1', { timeout: 25_000 });
    const box = (await page.locator(LIVE_3D).first().boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(hint).toHaveCSS('opacity', '0');
  });
});

test.describe('the opening scene', () => {
  const words = '.intro-words';
  const shownNav = (page: Page) => page.locator('[data-nav="Shop"]').evaluate((el) => Number(getComputedStyle(el).opacity));

  test('the menu flies into the top bar on the first visit only', async ({ page, shop }) => {
    await page.goto('/');
    await expect(page.locator(words)).toBeVisible();
    expect(await shownNav(page)).toBe(0);
    await expect(page.locator(words)).toHaveCount(0, { timeout: 5000 });
    expect(await shownNav(page)).toBe(1);
    await shop.open('/shop');
    await shop.open('/');
    await expect(page.locator(words)).toHaveCount(0);
  });

  test('any key ends it at once', async ({ page, shop }) => {
    await shop.open('/');
    await expect(page.locator(words)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator(words)).toHaveCount(0);
    expect(await shownNav(page)).toBe(1);
    expect(await page.getByRole('heading', { level: 1 }).locator('span span').last().evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });
});

test.describe('the opening scene with the live product ready in time', () => {
  test('the product arrives alone, without its still picture', async ({ page }) => {
    test.slow();
    await page.addInitScript(() => {
      localStorage.setItem('luxora.motion', 'on');
      // However long the page takes to start, the words are still there.
      const waiting = new CSSStyleSheet();
      waiting.replaceSync('.intro-words * { animation-play-state: paused !important }');
      document.adoptedStyleSheets = [waiting];
      // What is left of the still picture in the moment in which the live scene takes over. Its cover changes only then.
      new MutationObserver((changes) => {
        for (const { target } of changes) if (target instanceof HTMLElement && target.matches('section[aria-label="Featured"] div:has(> img)')) Object.assign(window, { left: getComputedStyle(target).opacity });
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    // The clock moves two frames at a time and then waits, so even a slow computer has the model before the words leave.
    await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T10:00:01Z'));
    await page.goto('/');
    const left = async () => {
      await page.clock.runFor(32);
      return page.evaluate(() => (window as unknown as { left?: string }).left);
    };
    await expect.poll(left, { timeout: 40_000, intervals: [120] }).toBeDefined();
    await expect(page.locator('.intro-words')).toBeVisible();
    expect(await left()).toBe('0');
    await page.clock.resume();
    await expect(page.locator('.intro-words')).toHaveCount(0);
    await expect.poll(() => page.locator(LIVE_3D).first().evaluate(clearness)).toBe(1);
  });
});

test.describe('the opening scene in slow motion', () => {
  test('a click while it plays goes where it points', async ({ page, shop }) => {
    // At a tenth of the speed the button is surely still on its way when the click comes. Ending the scene
    // puts it in its final place, and the click must not get lost in the move.
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Animation.enable');
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    await shop.open('/');
    await expect(page.locator('.intro-words')).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Shop Now' }).first().click();
    await expect(page).toHaveURL(/\/shop/);
  });
});

test.describe('less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('visitors who prefer less motion get still pictures and every word at once', async ({ page, shop }) => {
    await shop.open('/');
    await expect(page.locator('.intro-words')).toBeHidden();
    await page.waitForTimeout(1800);
    await expect(page.locator(LIVE_3D)).toHaveCount(0);
    for (const heading of await page.getByRole('main').getByRole('heading', { level: 2 }).all()) expect(Number(await heading.evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
  });

  test('the still picture changes sides to make room for the details', async ({ page, shop }) => {
    await shop.open('/');
    const hero = page.getByRole('region', { name: 'Featured', exact: true });
    const picture = hero.getByRole('img').first();
    const middle = async () => {
      const box = (await picture.boundingBox())!;
      return (box.x + box.width / 2) / page.viewportSize()!.width;
    };
    expect(await middle()).toBeGreaterThan(0.6);
    await hero.getByRole('link', { name: 'See it in detail' }).focus();
    await expect.poll(middle).toBeLessThan(0.4);
    await expect.poll(() => picture.evaluate(clearness)).toBe(1);
  });
});

test.describe('the hero in windows of every shape', () => {
  const parts = (page: Page) => {
    const hero = page.getByRole('region', { name: 'Featured', exact: true });
    const box = async (part: Locator) => (await part.boundingBox())!;
    return {
      headline: () => box(page.getByRole('heading', { level: 1 })),
      picture: () => box(hero.getByRole('img').first()),
      shop: () => box(hero.getByRole('link', { name: 'Shop Now' })),
      title: () => box(hero.getByRole('heading', { level: 2 })),
      detail: () => box(hero.getByRole('link', { name: 'See it in detail' })),
      bar: () => box(page.getByRole('banner')),
    };
  };
  const bottom = (box: { y: number; height: number }) => box.y + box.height;

  for (const [name, width, height] of [['a small laptop', 1280, 593], ['a laptop', 1366, 657], ['a wide screen', 1920, 970], ['a tablet on its side', 1024, 700]] as const) {
    test(`${name}: both halves of the scene fit under the menu`, async ({ page, shop }) => {
      await page.setViewportSize({ width, height });
      await shop.open('/');
      const at = parts(page);
      expect(bottom(await at.shop())).toBeLessThan(height);
      await page.getByRole('link', { name: 'See it in detail' }).focus();
      await expect.poll(async () => (await at.picture()).x).toBeLessThan(width * 0.1);
      await expect.poll(async () => (await at.title()).y - bottom(await at.bar())).toBeGreaterThan(0);
      expect(bottom(await at.detail())).toBeLessThan(height);
    });
  }

  for (const [name, width, height] of [['a tablet held upright', 820, 1180], ['a square window', 900, 880], ['a phone', 390, 844]] as const) {
    test(`${name}: the text stands below the picture`, async ({ page, shop }) => {
      await page.setViewportSize({ width, height });
      await shop.open('/');
      const at = parts(page);
      const [picture, headline, title] = [await at.picture(), await at.headline(), await at.title()];
      expect(headline.y).toBeGreaterThan(picture.y + picture.height * 0.9);
      expect(title.y).toBeGreaterThan(bottom(await at.shop()));
      expect(bottom(await at.shop())).toBeLessThan(height);
    });
  }

  test('a phone on its side: the picture next to the headline, and no live 3D', async ({ page, shop }) => {
    await page.addInitScript(() => localStorage.setItem('luxora.motion', 'on'));
    await page.setViewportSize({ width: 844, height: 390 });
    await shop.open('/');
    const at = parts(page);
    const [picture, headline] = [await at.picture(), await at.headline()];
    expect(picture.x + picture.width / 2).toBeGreaterThan(844 * 0.6);
    expect(headline.x + headline.width).toBeLessThan(picture.x + picture.width / 2);
    expect(bottom(await at.shop())).toBeLessThan(390);
    await page.waitForTimeout(1800);
    await expect(page.locator(LIVE_3D)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button', { name: /3D/ })).toHaveCount(0);
  });
});
