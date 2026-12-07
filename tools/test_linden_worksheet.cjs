'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

test('Linden distinguishes hypothetical completions from the finding exported for the incomplete cohort', async () => {
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(__dirname, '../docs/linden/ls-03.html')).href);
    const count = page.locator('#unknown-count');
    const save = page.locator('#save-review');
    for (const basis of ['fixed', 'pooled']) {
      await page.locator('[name=basis][value=' + basis + ']').check();
      for (let n = 0; n <= 15; n++) {
        await count.fill(String(n));
        // Fixed change is (10 + 4n)/10 points. Pooled change compares (64+n)/120 to 100/120.
        const change = basis === 'fixed' ? (10 + 4*n)/10 : 100*(n - 36)/120;
        assert.equal(await page.locator('#difference').innerText(),
          (change < 0 ? '−' : '+') + Math.abs(change).toFixed(1) + ' pp');
        const status = await page.locator('#comparison-status').innerText();
        if (basis === 'fixed') {
          assert.ok(status.includes(n >= 10 ? 'meets the threshold' : 'falls short of the threshold'));
        } else {
          assert.ok(status.includes('commission uses the agreed mix'));
        }
      }
    }

    await page.locator('[name=basis][value=fixed]').check();
    await count.fill('9');
    await page.locator('#finding').selectOption('REFUTED_IN_SCOPE');
    for (const checkbox of await page.locator('[name=evidence]').all()) await checkbox.check();
    await page.locator('#reason').fill('Nine of the fifteen unknown requests were assumed on time.');
    await page.locator('#submit-review').click();
    assert.ok((await page.locator('#feedback').innerText()).includes('differs from the reference'));

    await count.fill('10');
    assert.equal(await save.isVisible(), false);
    await page.locator('#finding').selectOption('NOT_IDENTIFIED_IN_SCOPE');
    await page.locator('#reason').fill('Nine and ten give different decisions, and both completions fit the register.');
    await page.locator('#submit-review').click();
    assert.ok((await page.locator('#feedback').innerText()).includes('agrees with the reference'));
    const ready = page.waitForEvent('download');
    await save.click();
    const download = await ready;
    const receipt = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    assert.equal(receipt.attempts, 2);
    assert.equal(receipt.first_submission.finding, 'REFUTED_IN_SCOPE');
    assert.equal(receipt.first_submission.exploration.change_pp, 4.6);
    assert.equal(receipt.latest_submission.exploration.change_pp, 5);
    assert.equal(receipt.latest_submission.exploration.meets_five_pp_in_selected_view, true);
    assert.equal(receipt.latest_submission.finding, 'NOT_IDENTIFIED_IN_SCOPE');
    assert.equal(receipt.reference_finding, 'NOT_IDENTIFIED_IN_SCOPE');
    assert.deepEqual(receipt.fixed_mix_change_bounds_pp, [1, 7]);
    assert.equal(receipt.publication_decision, null);
    assert.equal(receipt.operational_decision, null);
  } finally {
    await browser.close();
  }
});
