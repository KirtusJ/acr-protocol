'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

const folder = path.join(__dirname, '../docs/fenwick');
const cases = [
  ['FD-01', 'fd-01.html', 4, 'SUPPORTED_IN_SCOPE'],
  ['FD-02', 'index.html', 4, 'REFUTED_IN_SCOPE'],
  ['FD-03', 'fd-03.html', 3, 'UNRESOLVED'],
  ['FD-04', 'fd-04.html', 3, 'UNRESOLVED'],
];

test('route coverage counts first specimens and uses the instant of inspection', async () => {
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    for (const [id, file, covered, finding] of cases) {
      await page.goto(pathToFileURL(path.join(folder, file)).href);
      assert.match(await page.locator('#coverage').innerText(), new RegExp(covered + ' of 4'));
      await page.locator('#finding').selectOption(finding);
      await page.locator('[name=evidence]').first().check();
      await page.locator('#reason').fill('Count distinct first specimens within the commissioned trial.');
      await page.locator('#submit-review').click();
      const ready = page.waitForEvent('download');
      await page.locator('#save-review').click();
      const download = await ready;
      const result = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
      assert.equal(result.reference_finding, finding);
      assert.equal(result.route_coverage.filter(route => route.evidence_ids.length).length, covered);
      if (id === 'FD-04') {
        const south = result.route_coverage.filter(route => route.route.startsWith('South'));
        assert.deepEqual(south.map(route => route.evidence_ids), [['FD-04-E03', 'FD-04-E04'], []]);
      }
    }

    // Vary one timestamp in memory, before the ordinary worksheet script reads the fixture.
    const url = pathToFileURL(path.join(folder, 'fd-01.html')).href;
    for (const [time, covered, shown] of [
      ['2026-12-03T12:00:00+01:00', 4, '11:00 UTC'],
      ['2026-12-03T10:15:00+01:00', 3, null],
    ]) {
      const variation = await browser.newPage({ offline: true });
      await variation.route('**/inspection.js', async route => {
        await variation.evaluate(value => {
          const el = document.getElementById('case-record');
          const record = JSON.parse(el.textContent);
          record.observations[3].inspected_at = value;
          el.textContent = JSON.stringify(record);
        }, time);
        await route.continue();
      });
      await variation.goto(url);
      assert.match(await variation.locator('#coverage').innerText(), new RegExp(covered + ' of 4'));
      if (shown) assert.ok((await variation.locator('#pair').innerText()).includes(shown));
      await variation.close();
    }
  } finally {
    await browser.close();
  }
});
