'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

const trials = [
  ['AS-01', 'as-01.html', 'SUPPORTED_IN_SCOPE', ['W', 'M', 'E']],
  ['AS-02', 'index.html', 'UNRESOLVED', ['M']],
  ['AS-03', 'as-03.html', 'REFUTED_IN_SCOPE', ['M']],
  ['AS-04', 'as-04.html', 'UNRESOLVED', ['M']],
];

test('Alder Span handoffs distinguish findings, citations and decision authority after amendment', async () => {
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    const folder = path.join(__dirname, '../docs/alder-span');
    for (const [id, file, finding, stations] of trials) {
      await page.goto(pathToFileURL(path.join(folder, file)).href);
      const record = JSON.parse(await fs.readFile(path.join(folder, 'packets', id.toLowerCase(), 'record.json'), 'utf8'));
      for (const view of ['detail', 'axon']) {
        await page.locator('[data-view=' + view + ']').click();
        for (const row of record.rows) {
          const pin = page.locator('#pins [data-station=' + row.station + ']');
          await pin.click();
          assert.equal(await pin.getAttribute('aria-pressed'), 'true');
          assert.equal(await page.locator('#row').innerText(), row.row_id);
          assert.equal(await page.locator('#station-title').innerText(), row.location);
          const mm = tenths => (tenths / 10).toFixed(1);
          const low = mm(row.opening_tenths_mm - row.allowance_tenths_mm);
          const high = mm(row.opening_tenths_mm + row.allowance_tenths_mm);
          assert.equal(await page.locator('#bounds').innerText(), low + '\u2013' + high + ' mm');
          const mismatch = row.configuration !== record.required_configuration;
          assert.equal(await page.locator('#conf').innerText(), row.configuration +
            (mismatch ? ' \u00b7 review requires ' + record.required_configuration : ''));
        }
      }
      await page.locator('[name=finding][value=' + finding + ']').check();
      const cite = station => page.locator('[name=cite][value=' + station + ']');
      await cite('W').check();
      await page.locator('#reason').fill('Initial assessment cites the west station alone.');
      await page.locator('#form button[type=submit]').click();
      assert.match(await page.locator('#result').innerText(), /agrees with the reference/);
      assert.match(await page.locator('#citations').innerText(), /Revisit the decisive evidence/);

      await cite('W').uncheck();
      assert.equal(await page.locator('#export').isVisible(), false);
      for (const station of stations) await cite(station).check();
      await page.locator('#reason').fill('Amended assessment cites the decisive station evidence.');
      await page.locator('#form button[type=submit]').click();
      assert.match(await page.locator('#citations').innerText(), /covers the decisive evidence/);
      const ready = page.waitForEvent('download');
      await page.locator('#export').click();
      const download = await ready;
      const handoff = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
      assert.equal(download.suggestedFilename(), id.toLowerCase() + '-handoff.json');
      assert.equal(handoff.case, id);
      assert.equal(handoff.attempts, 2);
      assert.equal(handoff.first_submission.finding, finding);
      assert.deepEqual(handoff.first_submission.stations, ['W']);
      assert.equal(handoff.latest_submission.finding, finding);
      assert.deepEqual(handoff.latest_submission.stations, stations);
      assert.equal(handoff.reference_finding, finding);
      assert.deepEqual(handoff.reference_decisive_rows, stations.map(s => id + '-' + s));
      assert.deepEqual(handoff.admitted_log, record.rows.map(row => ({
        ...row, applicable: row.configuration === record.required_configuration,
      })));
      assert.equal(handoff.report_decision_owner, record.report_decision_owner);
      assert.equal(handoff.report_acceptance, null);
      assert.equal(handoff.service_authorization, null);
    }
  } finally {
    await browser.close();
  }
});
