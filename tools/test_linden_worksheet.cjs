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

    // No completion of fifteen requests can realize any of these counts.
    for (const invalid of ['', '-1', '9.5', '16']) {
      await count.fill(invalid);
      assert.equal(await save.isVisible(), false);
      assert.equal(await page.locator('#view-title').innerText(), 'Assumption needs a whole count');
      await page.locator('#submit-review').click();
      assert.match(await page.locator('#feedback').innerText(), /Correct the assumed count/);
      assert.equal(await save.isVisible(), false);
    }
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

test('the workload-mix answer key agrees with the four issued rows', async () => {
  const { fileURLToPath } = require('node:url');
  const folder = path.join(__dirname, '../docs/linden');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(folder, 'briefing.html')).href);
    const section = page.locator('#workload-mix');
    const csv = await section.locator('a').evaluate(a => a.href);
    const entries = (await fs.readFile(fileURLToPath(csv), 'utf8')).trim().split(/\r?\n/).slice(1);
    const rates = new Map();
    for (const entry of entries) {
      const [, month, type, eligible, onTime] = entry.split(',');
      rates.set(month + type, { eligible: Number(eligible), onTime: Number(onTime) });
    }
    const key = section.locator('details');
    await key.locator('summary').click();
    const rows = await key.locator('tbody tr').evaluateAll(items =>
      items.map(row => [...row.cells].map(cell => parseFloat(cell.textContent))));
    assert.deepEqual(rows.map(row => row[0]), [20, 60, 80, 100]);
    function gain(share, unknownOnTime) {
      let numerator = 0, denominator = 1;
      for (const [type, weight] of [['routine', share], ['complex', 100 - share]]) {
        const april = rates.get('April' + type), may = rates.get('May' + type);
        const added = type === 'complex' ? unknownOnTime : 0;
        const difference = (may.onTime + added) * april.eligible - april.onTime * may.eligible;
        const divisor = april.eligible * may.eligible;
        numerator = numerator * divisor + weight * difference * denominator;
        denominator *= divisor;
      }
      return { points: numerator / denominator, meets: numerator >= 5 * denominator };
    }
    for (const [share, nine, ten] of rows) {
      assert.equal(gain(share, 9).points, nine);
      assert.equal(gain(share, 10).points, ten);
    }
    for (let share = 0; share <= 100; share++) {
      for (let u = 0; u <= 15; u++) {
        assert.equal(gain(share, u).meets, share === 100 || u >= 10);
      }
    }
  } finally {
    await browser.close();
  }
});

test('the source table and the calculator use the issued register in each Linden case', async () => {
  const folder = path.join(__dirname, '../docs/linden');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    for (const slug of ['ls-01', 'ls-02', 'ls-03', 'ls-04']) {
      const file = slug === 'ls-01' ? 'index.html' : slug + '.html';
      const register = JSON.parse(await fs.readFile(path.join(folder, 'packets', slug, 'record.json'), 'utf8'));
      await page.goto(pathToFileURL(path.join(folder, file)).href);
      assert.deepEqual(JSON.parse(await page.locator('#case-record').textContent()), register);
      const table = page.getByRole('table', { name: 'Admitted aggregate counts \u00b7 ' + register.case, exact: true });
      assert.ok(await table.isVisible());
      assert.deepEqual(await table.getByRole('columnheader').allInnerTexts(),
        ['Source row', 'Month', 'Class', 'Eligible', 'On time', 'Late', 'Unknown']);
      const actual = await table.locator('tbody tr').evaluateAll(rows =>
        rows.map(row => [...row.cells].map(cell => cell.innerText)));
      const expected = register.rows.map(row => [
        row.row_id, row.period, row.stratum[0].toUpperCase() + row.stratum.slice(1),
        ...[row.eligible, row.on_time, row.late, row.unknown].map(String),
      ]);
      assert.deepEqual(actual, expected, slug);
    }
  } finally {
    await browser.close();
  }
});
