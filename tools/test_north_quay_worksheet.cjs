'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cases = [
  ['nq-01', 'abc', 'DR-17', true, 'SUPPORTED_IN_SCOPE'],
  ['nq-02', 'abc\n', 'DR-17', false, 'REFUTED_IN_SCOPE'],
  ['nq-03', 'abc', 'NOTE-17', true, 'UNRESOLVED'],
];

test('North Quay exports the selected bytes, reference custody and reader judgment separately', async () => {
  const root = path.join(__dirname, '../docs/north-quay');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    for (const [slug, bytes, refId, agrees, judgment] of cases) {
      const folder = path.join(root, slug);
      await page.goto(pathToFileURL(path.join(folder, 'worksheet.html')).href);
      await page.locator('#enclosure').setInputFiles(path.join(folder, 'received-copy.bin'));
      const reference = path.join(folder, 'reference.json');
      const recordBytes = await fs.readFile(reference);
      const record = JSON.parse(recordBytes);
      await page.locator('#reference').setInputFiles(reference);
      await page.locator('#calculate').click();
      await page.locator('#assessment').waitFor();
      assert.equal(await page.locator('#finding').inputValue(), '');
      assert.equal(await page.locator('#save').isDisabled(), true);
      await page.locator('#finding').selectOption(judgment);
      const reason = 'The file comparison and the stated custody together determine my finding.';
      await page.locator('#reason').fill(reason);
      const ready = page.waitForEvent('download');
      await page.locator('#save').click();
      const download = await ready;
      const assessment = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
      assert.equal(assessment.case, slug.toUpperCase());
      assert.equal(assessment.finding, judgment);
      assert.equal(assessment.reasoning_and_limits, reason);
      assert.equal(assessment.decision_owner, 'Deposit editor');
      assert.equal(assessment.release_decision, null);
      assert.deepEqual(assessment.measurement, {
        enclosure_name: 'received-copy.bin', enclosure_bytes: Buffer.byteLength(bytes),
        algorithm: 'SHA-256', observed_sha256: hash(bytes), reference_filename: 'reference.json',
        reference_file_sha256: hash(recordBytes), expected_sha256: hash('abc'), reference_id: refId,
        source: record.source, provenance: record.provenance, values_agree: agrees,
        evidence_cutoff: record.evidence_cutoff,
      });

      // Both reference files name the same expected digest, but their custody differs.
      const alternate = slug === 'nq-03' ? 'nq-01' : 'nq-03';
      await page.locator('#reference').setInputFiles(path.join(root, alternate, 'reference.json'));
      assert.equal(await page.locator('#save').isDisabled(), true);
      assert.equal(await page.locator('#finding').inputValue(), '');
      assert.equal(await page.locator('#reason').inputValue(), '');
      await page.locator('#calculate').click();
      await page.getByText('The selected reference bytes differ', { exact: false }).waitFor();
      assert.equal(await page.locator('#assessment').isVisible(), false);
      assert.equal(await page.locator('#save').isDisabled(), true);
    }
  } finally {
    await browser.close();
  }
});
