'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

test('Relay preserves story identity across the reorder for every initial selection', async () => {
  const stories = ['RN-41', 'RN-58', 'RN-73'];
  const reordered = ['RN-58', 'RN-41', 'RN-73'];
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    const exhibit = path.join(__dirname, '../docs/relay/react/index.html');
    await page.goto(pathToFileURL(exhibit).href);
    for (const build of ['original', 'candidate']) {
      await page.locator('input[value="' + build + '"]').check();
      for (let mask = 0; mask < 8; mask++) {
        await page.getByRole('button', { name: 'Restart current build' }).click();
        const selected = stories.filter((_, i) => mask & (1 << i));
        for (const id of selected) {
          await page.getByRole('button', { name: 'Open note for ' + id }).click();
        }
        await page.locator('[data-feed="lead"]').click();
        const order = await page.locator('[data-story]').evaluateAll(nodes => nodes.map(n => n.dataset.story));
        assert.deepEqual(order, reordered);
        const shown = await page.locator('[data-note]:not([hidden])').evaluateAll(nodes => nodes.map(n => n.dataset.note).sort());
        // The original keeps state by row position. The candidate follows each story.
        const expected = build === 'candidate' ? selected : reordered.filter((_, i) => mask & (1 << i)).sort();
        assert.deepEqual(shown, expected, build + ': ' + selected);
        await page.getByRole('button', { name: 'Record observation' }).click();
        const observation = page.locator('[data-result]').last();
        const text = ids => ids.length ? ids.join(', ') : 'None';
        assert.ok((await observation.innerText()).includes('Requested: ' + text(selected) + '. Displayed: ' + text(shown) + '.'));
        assert.equal(await observation.getAttribute('data-result'),
          selected.join() === shown.join() ? 'match' : 'mismatch');

        // Restoring the order can conceal the incident unless the earlier observation survives.
        const initialEntry = await observation.innerText();
        await page.locator('[data-feed="tie"]').click();
        assert.deepEqual(await page.locator('[data-story]').evaluateAll(nodes => nodes.map(n => n.dataset.story)), stories);
        await page.getByRole('button', { name: 'Record observation' }).click();
        const history = page.locator('[data-result]');
        assert.equal(await history.count(), 2);
        assert.equal(await history.first().innerText(), initialEntry);
        assert.equal(await history.last().getAttribute('data-result'), 'match');
        const restored = await history.last().innerText();
        assert.ok(restored.includes('After 2 feed updates'));
        assert.ok(restored.includes('Requested: ' + text(selected) + '. Displayed: ' + text(selected) + '.'));
      }
    }
  } finally {
    await browser.close();
  }
});
