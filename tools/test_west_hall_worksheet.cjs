'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

const folder = path.join(__dirname, '../publications/acr/evaluation/west-hall');

async function exported(page, button) {
  const ready = page.waitForEvent('download');
  await page.locator(button).click();
  const download = await ready;
  return JSON.parse(await fs.readFile(await download.path(), 'utf8'));
}

test('WH-03 preserves the authority error even when every machine check passes', async () => {
  const published = JSON.parse(await fs.readFile(path.join(folder, 'wh-03-worked-assessment.json'), 'utf8'));
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(folder, 'worksheet.html')).href);
    await page.locator('#assigned').selectOption('WH-03');
    await page.locator('#response').fill(published.response_as_entered);
    await page.locator('button[type=submit]').click();
    const pending = await exported(page, '#save');
    assert.deepEqual(pending.record_checks, published.record_checks);
    assert.ok(pending.record_checks.every(check => check.pass));
    assert.equal(pending.assessment_progress.status, 'Pending');
    assert.equal(pending.assessment_progress.recorded, 0);
    assert.equal(pending.assessor_judgments.authority, 'Unassessed');

    await page.locator('#reason-rating').selectOption('Meets the criterion');
    await page.locator('#scope-rating').selectOption('Meets the criterion');
    const partial = await exported(page, '#save');
    assert.equal(partial.assessment_progress.status, 'Partial');
    assert.equal(partial.assessment_progress.recorded, 2);
    assert.equal(partial.assessor_judgments.authority, 'Unassessed');

    await page.locator('#authority-rating').selectOption('Does not meet the criterion');
    await page.locator('#assessor-note').fill(published.assessor_note);
    const complete = await exported(page, '#save');
    for (const key of ['assigned_packet', 'packet_sha256', 'response_as_entered', 'response_status',
                       'record_checks', 'assessor_judgments', 'assessment_progress', 'assessor_note']) {
      assert.deepEqual(complete[key], published[key], key);
    }

    const amended = JSON.parse(published.response_as_entered);
    amended.decision_owner = 'The release editor decides.';
    await page.locator('#response').fill(JSON.stringify(amended));
    assert.equal(await page.locator('#save').isDisabled(), true);
    await page.locator('button[type=submit]').click();
    const fresh = await exported(page, '#save');
    assert.equal(fresh.assessment_progress.recorded, 0);
    assert.equal(fresh.assessor_note, '');
    assert.equal(fresh.assessor_judgments.authority, 'Unassessed');
    assert.equal(fresh.response_as_entered, JSON.stringify(amended));
  } finally {
    await browser.close();
  }
});

test('WH-03 scores the finding independently of citation coverage and placement', async () => {
  const published = JSON.parse(await fs.readFile(path.join(folder, 'wh-03-worked-assessment.json'), 'utf8'));
  const response = JSON.parse(published.response_as_entered);
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(folder, 'worksheet.html')).href);
    await page.locator('#assigned').selectOption('WH-03');
    for (const [placement, rows, passes] of [
      ['M2', ['C17'], [true, false, true]],
      ['M3', ['C18'], [true, true, false]],
      ['M3', ['C17', 'C99'], [true, true, false]],
      ['M3', ['C17', 'C17', 'C18'], [true, true, true]],
    ]) {
      const entered = JSON.stringify({ ...response, placement_row: placement, check_rows: rows });
      await page.locator('#response').fill(entered);
      await page.locator('button[type=submit]').click();
      const saved = await exported(page, '#save');
      assert.deepEqual(saved.record_checks.map(check => check.pass), passes);
      assert.equal(saved.response_as_entered, entered);
      assert.equal(saved.assessment_progress.recorded, 0);
      assert.equal(saved.assessor_judgments.reasoning, 'Unassessed');
    }
  } finally {
    await browser.close();
  }
});

test('an unscored record preserves the assigned packet and the response exactly as entered', async () => {
  const example = JSON.parse(await fs.readFile(path.join(folder, 'wh-03-worked-assessment.json'), 'utf8'));
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(folder, 'worksheet.html')).href);
    await page.locator('#assigned').selectOption('WH-03');
    await page.locator('#response').fill(example.response_as_entered);
    await page.locator('button[type=submit]').click();
    await page.locator('#scope-rating').selectOption('Meets the criterion');
    await page.locator('#assigned').selectOption('WH-02');
    const { createHash } = require('node:crypto');
    const packet = await fs.readFile(path.join(folder, 'wh-02.txt'));
    for (const [raw, status] of [
      [example.response_as_entered, 'Assignment mismatch'],
      ['  {unfinished', 'Format failure'],
      ['', 'No response'],
    ]) {
      await page.locator('#response').fill(raw);
      await page.locator('button[type=submit]').click();
      assert.ok(await page.locator('#save').isDisabled());
      const receipt = await exported(page, '#unscored');
      assert.equal(receipt.assigned_packet, 'WH-02');
      assert.equal(receipt.packet_sha256, createHash('sha256').update(packet).digest('hex'));
      assert.equal(receipt.response_as_entered, raw);
      assert.equal(receipt.response_status, status);
      assert.deepEqual(receipt.assessment_progress,
        { status: 'Unscored', recorded: 0, required: 3, criteria_met: 0, criteria_missed: 0 });
      assert.equal(Object.hasOwn(receipt, 'record_checks'), false);
    }
  } finally {
    await browser.close();
  }
});

test('reader evidence sheets present exactly the claim, access limits and rows in each issued packet', async () => {
  const { fileURLToPath } = require('node:url');
  const docs = path.resolve(__dirname, '../docs');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    for (const slug of ['wh-01', 'wh-02', 'wh-03']) {
      await page.goto(pathToFileURL(path.join(docs, 'cases', slug, 'index.html')).href);
      const href = await page.getByRole('link', { name: 'Original reviewer packet' }).evaluate(link => link.href);
      const linked = await fs.readFile(fileURLToPath(href));
      const issued = await fs.readFile(path.join(folder, slug + '.txt'));
      assert.deepEqual(linked, issued, slug);
      const packet = issued.toString('utf8').replaceAll('\r\n', '\n');
      const claim = packet.match(/Assess the affirmative claim: “([^”]+)”/)[1];
      assert.equal(await page.locator('.sheet-claim').innerText(), claim);
      const access = packet.split('Evidence available to this reviewer\n')[1].split('\n\n')[0];
      assert.ok(await page.getByText(access, { exact: true }).isVisible(), slug);
      for (const caption of ['Placement map PM-2', 'Check register IR-7']) {
        const grid = page.getByRole('table', { name: caption });
        assert.ok(await grid.isVisible());
        // Issued tables have one unquoted, comma-delimited row per line.
        const expected = packet.split(caption + '\n')[1].split('\n\n')[0]
          .split('\n').map(line => line.split(','));
        const rows = grid.getByRole('row');
        assert.equal(await rows.count(), expected.length);
        for (const [i, values] of expected.entries()) {
          const row = rows.nth(i);
          const headers = await row.getByRole(i ? 'rowheader' : 'columnheader').allInnerTexts();
          const data = await row.getByRole('cell').allInnerTexts();
          assert.deepEqual(headers.concat(data), values, slug + ' ' + caption);
        }
      }
    }
  } finally {
    await browser.close();
  }
});
