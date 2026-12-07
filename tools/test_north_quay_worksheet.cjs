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
for (const outcome of ['read failure', 'successful digest']) {
  test('file replacement preserves the new comparison after an earlier ' + outcome, async () => {
    const folder = path.join(__dirname, '../docs/north-quay/nq-01');
    const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
    try {
      const page = await browser.newPage({ offline: true });
      await page.addInitScript(outcome => {
        const hold = () => new Promise(resolve => { window.releaseOriginal = resolve; });
        const read = File.prototype.arrayBuffer;
        File.prototype.arrayBuffer = async function () {
          if (outcome === 'read failure' && this.name === 'original.bin') {
            await hold();
            throw new Error('The earlier read failed.');
          }
          return read.call(this);
        };
        const digest = crypto.subtle.digest.bind(crypto.subtle);
        crypto.subtle.digest = async (algorithm, bytes) => {
          const result = await digest(algorithm, bytes);
          if (outcome === 'successful digest' && bytes.byteLength === 3) await hold();
          return result;
        };
      }, outcome);
      await page.goto(pathToFileURL(path.join(folder, 'worksheet.html')).href);
      const enclosure = page.locator('#enclosure');
      await enclosure.setInputFiles({ name: 'original.bin', mimeType: 'application/octet-stream', buffer: Buffer.from('abc') });
      await page.locator('#reference').setInputFiles(path.join(folder, 'reference.json'));
      await page.locator('#calculate').click();
      await page.waitForFunction(() => typeof window.releaseOriginal === 'function');
      await enclosure.setInputFiles({ name: 'replacement.bin', mimeType: 'application/octet-stream', buffer: Buffer.from('abc\n') });
      await page.locator('#calculate').click();
      await page.locator('#assessment').waitFor();
      await page.evaluate(async () => {
        window.releaseOriginal();
        // Let the resumed calculation finish its promise callbacks before inspecting the worksheet.
        await new Promise(resolve => setTimeout(resolve, 0));
      });
      assert.equal(await page.locator('#values dt').count(), 6);
      assert.equal(await page.locator('#status').innerText(), 'Comparison recorded for the selected files.');
      assert.equal(await page.locator('#calculate').isDisabled(), true);
      await page.locator('#finding').selectOption('REFUTED_IN_SCOPE');
      await page.locator('#reason').fill('The replacement file includes an extra newline.');
      const ready = page.waitForEvent('download');
      await page.locator('#save').click();
      const report = JSON.parse(await fs.readFile(await (await ready).path(), 'utf8'));
      assert.equal(report.measurement.enclosure_name, 'replacement.bin');
      assert.equal(report.measurement.observed_sha256, hash('abc\n'));
      assert.equal(report.measurement.values_agree, false);
    } finally {
      await browser.close();
    }
  });
}

test('the follow-up briefing supplies different bytes and a sender-only reference', async () => {
  const { fileURLToPath } = require('node:url');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    const folder = path.join(__dirname, '../docs/north-quay');
    await page.goto(pathToFileURL(path.join(folder, 'briefing.html')).href);
    const exercise = page.locator('#sender-note-mismatch');
    const [file, note] = await exercise.locator('a[download]').evaluateAll(links => links.map(a => a.href));
    const bytes = await fs.readFile(fileURLToPath(file));
    const reference = JSON.parse(await fs.readFile(fileURLToPath(note), 'utf8'));
    const observed = hash(bytes);
    assert.equal(bytes.toString('hex'), '6162630a');
    assert.equal(reference.record_id, 'NOTE-17');
    assert.equal(reference.source, 'Note enclosed with the file');
    assert.notEqual(observed, reference.expected_sha256);
    const key = exercise.locator('details');
    assert.equal(await key.evaluate(node => node.open), false);
    await key.locator('summary').click();
    assert.deepEqual(await key.locator('code').allTextContents(),
      [observed.slice(0, 8), reference.expected_sha256.slice(0, 8)]);
    assert.match(await key.innerText(), /publisher claim remains unresolved/);
  } finally {
    await browser.close();
  }
});

test('the hosted case identifies the issued reference and preserves the first finding after correction', async () => {
  const docs = path.join(__dirname, '../docs');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage();
    await page.route('https://desk.test/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      return route.fulfill({ path: path.join(docs, pathname) });
    });
    for (const [slug, bytes, recordId, agrees, judgment] of cases) {
      const folder = path.join(docs, 'north-quay', slug);
      const record = JSON.parse(await fs.readFile(path.join(folder, 'reference.json'), 'utf8'));
      const packet = await fs.readFile(path.join(folder, 'packet.txt'), 'utf8');
      await page.goto(`https://desk.test/north-quay/${slug}/index.html`);
      assert.equal(await page.locator('#claim').innerText(), packet.split(/Commission\r?\n/)[1].split(/\r?\n/)[0]);
      const source = page.locator('dl.source').first();
      assert.deepEqual(await source.locator('dd').allInnerTexts(), [
        'Download received-copy.bin', recordId+' · '+record.source, record.provenance, record.expected_sha256,
      ]);
      // Keep the file, record ID and expected digest fixed while varying access and custody.
      if (slug === 'nq-03') {
        const referenceUrl = '**/nq-03/reference.json';
        const changedSource = { ...record, source: 'Publisher deposit register' };
        for (const [response, message] of [
          [{ status: 503, body: '' }, 'The assigned file could not be read.'],
          [{ json: changedSource }, 'The retrieved reference differs from the record issued with this case.'],
        ]) {
          await page.route(referenceUrl, route => route.fulfill(response), { times: 1 });
          await page.locator('#calculate').click();
          await page.getByText(message, { exact: false }).waitFor();
          assert.equal(await page.locator('#finding-form').isVisible(), false);
          assert.equal(await page.locator('#export').isVisible(), false);
          assert.equal(await page.locator('#calculate').isEnabled(), true);
        }
      }
      await page.locator('#calculate').click();
      await page.locator('#finding-form').waitFor();
      assert.match(await page.locator('#measurement').innerText(), new RegExp(hash(bytes)));
      const first = judgment === 'UNRESOLVED' ? 'SUPPORTED_IN_SCOPE' : 'UNRESOLVED';
      await page.locator(`input[value="${first}"]`).check();
      await page.locator('#reason').fill('Initial assessment.');
      await page.getByRole('button', { name: 'Record the finding' }).click();
      assert.match(await page.locator('#feedback').innerText(), /differs from the reference assessment/);

      await page.locator(`input[value="${judgment}"]`).check();
      assert.equal(await page.locator('#export').isVisible(), false);
      await page.locator('#reason').fill('Rechecked the digest and the source of the reference.');
      await page.getByRole('button', { name: 'Record the finding' }).click();
      assert.match(await page.locator('#feedback').innerText(), /matches the reference assessment/);
      const ready = page.waitForEvent('download');
      await page.locator('#export').click();
      const report = JSON.parse(await fs.readFile(await (await ready).path(), 'utf8'));
      assert.equal(report.measurement.values_agree, agrees);
      assert.equal(report.measurement.reference_source, record.source);
      assert.equal(report.first_submission.finding, first);
      assert.equal(report.first_submission.reason, 'Initial assessment.');
      assert.equal(report.latest_submission.finding, judgment);
      assert.equal(report.attempts, 2);
      assert.equal(report.release_decision, null);
    }
  } finally {
    await browser.close();
  }
});
