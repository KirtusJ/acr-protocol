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
