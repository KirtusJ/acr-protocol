'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright');

test('one pending pair changes feasibility while the original appointment decision remains open', async () => {
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    const folder = path.join(__dirname, '../docs/meridian');
    await page.goto(pathToFileURL(path.join(folder, 'pending.html')).href);
    const group = ['Atlas', 'Birch', 'Cedar'];
    for (const paper of group) await page.locator('#group').getByLabel(paper).check();
    const proposal = { Atlas: 'Jules', Birch: 'Imani', Cedar: 'Noor', Delta: 'Ravi' };
    const assign = paper => page.locator('#assignment').getByLabel(paper);
    for (const [paper, name] of Object.entries(proposal)) await assign(paper).selectOption(name);
    assert.match(await page.locator('#count').innerText(), /3 manuscripts and 2 eligible reviewers \(Imani, Jules\)/);
    assert.match(await page.locator('#pairs').innerText(), /Noor is ineligible for Cedar/);
    await page.locator('#verdict').selectOption('REFUTED_IN_SCOPE');
    await page.locator('#reason').fill('Three manuscripts have only two available reviewers when the pending pair is excluded.');
    await page.locator('#review button[type=submit]').click();
    assert.match(await page.locator('#feedback').innerText(), /differs from the reference/);

    await page.locator('[name=world][value=eligible]').check();
    assert.equal(await page.locator('#download').isVisible(), false);
    assert.match(await page.locator('#count').innerText(), /3 manuscripts and 3 eligible reviewers \(Imani, Jules, Noor\)/);
    assert.match(await page.locator('#pairs').innerText(), /proves feasibility in this completion/);
    await assign('Delta').selectOption('Noor');
    assert.match(await page.locator('#pairs').innerText(), /Noor is assigned to more than one paper/);
    await assign('Delta').selectOption('Ravi');
    await page.locator('#verdict').selectOption('NOT_IDENTIFIED_IN_SCOPE');
    await page.locator('#reason').fill('The shortage and the complete assignment are both compatible with the recorded pending pair.');
    await page.locator('#review button[type=submit]').click();
    assert.match(await page.locator('#feedback').innerText(), /agrees with the reference/);
    const ready = page.waitForEvent('download');
    await page.locator('#download').click();
    const download = await ready;
    const receipt = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    const original = JSON.parse(await fs.readFile(path.join(folder, 'records/mr-03/register.json'), 'utf8'));
    assert.deepEqual(receipt.source_register, original);
    assert.equal(receipt.attempts, 2);
    assert.equal(receipt.first_submission.finding, 'REFUTED_IN_SCOPE');
    assert.equal(receipt.latest_submission.finding, 'NOT_IDENTIFIED_IN_SCOPE');
    for (const [submission, assumption, names] of [
      [receipt.first_submission, 'excluded', ['Imani', 'Jules']],
      [receipt.latest_submission, 'eligible', ['Imani', 'Jules', 'Noor']],
    ]) {
      assert.deepEqual(submission.exploration, {
        assumption_for_pending: assumption, group, distinct_eligible_reviewers: names, proposal,
      });
    }
    assert.equal(receipt.reference_finding, 'NOT_IDENTIFIED_IN_SCOPE');
    assert.equal(receipt.decision_owner, original.owner);
    assert.equal(receipt.appointments_authorized, null);
  } finally {
    await browser.close();
  }
});
test('the linked-eligibility exercise has full coverage in every allowed world and no common assignment', async () => {
  const folder = path.join(__dirname, '../docs/meridian');
  const original = JSON.parse(await fs.readFile(path.join(folder, 'records/mr-03/register.json'), 'utf8'));
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.join(folder, 'briefing.html')).href);
    const key = page.locator('#linked-eligibility details');
    assert.equal(await key.evaluate(node => node.open), false);
    await key.locator('summary').click();
    const table = await key.locator('tbody tr').evaluateAll(rows =>
      rows.map(row => [...row.cells].map(cell => cell.textContent.trim())));
    assert.deepEqual(table.map(row => row[0]), ['Birch–Noor', 'Cedar–Noor']);
    const solutions = [];
    for (const [pair, ...cells] of table) {
      const count = Number(cells.pop());
      const valid = new Set();
      function extend(chosen) {
        const i = chosen.length;
        if (i === original.papers.length) {
          valid.add(JSON.stringify(chosen));
          return;
        }
        const paper = original.papers[i];
        original.reviewers.forEach((reviewer, j) => {
          const linked = reviewer === 'Noor' && ['Birch', 'Cedar'].includes(paper);
          const allowed = linked ? pair === paper + '–Noor' : original.matrix[i][j] === 'eligible';
          if (allowed && !chosen.includes(reviewer)) extend([...chosen, reviewer]);
        });
      }
      extend([]);
      assert.equal(valid.size, count);
      assert.ok(valid.has(JSON.stringify(cells)), 'The displayed witness must work in this situation.');
      solutions.push(valid);
    }
    assert.ok([...solutions[0]].every(mapping => !solutions[1].has(mapping)));
  } finally {
    await browser.close();
  }
});

test('every manuscript group reports the distinct reviewers available in the issued register', async () => {
  const folder = path.join(__dirname, '../docs/meridian');
  const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ offline: true });
    for (const [id, file, worlds] of [
      ['mr-01', 'index.html', [null]], ['mr-02', 'confirmed.html', [null]],
      ['mr-03', 'pending.html', ['excluded', 'eligible']],
    ]) {
      const record = JSON.parse(await fs.readFile(path.join(folder, 'records', id, 'register.json'), 'utf8'));
      await page.goto(pathToFileURL(path.join(folder, file)).href);
      for (const world of worlds) {
        if (world) await page.locator('[name=world][value=' + world + ']').check();
        for (let mask = 0; mask < 2 ** record.papers.length; mask++) {
          const names = new Set();
          let size = 0;
          for (const [i, paper] of record.papers.entries()) {
            const selected = Boolean(mask & (1 << i));
            await page.locator('#group').getByLabel(paper).setChecked(selected);
            if (!selected) continue;
            size++;
            for (const [j, cell] of record.matrix[i].entries()) {
              if (cell === 'eligible' || (cell === 'pending' && world === 'eligible')) names.add(record.reviewers[j]);
            }
          }
          const finding = await page.locator('#count').innerText();
          if (!size) {
            assert.match(finding, /empty group has no shortage/);
            continue;
          }
          const listed = record.reviewers.filter(name => names.has(name)).join(', ') || 'none';
          assert.ok(finding.startsWith(size + (size === 1 ? ' manuscript' : ' manuscripts') + ' and ' +
            names.size + (names.size === 1 ? ' eligible reviewer' : ' eligible reviewers') + ' (' + listed + ').'));
          assert.match(finding, names.size < size ? /complete assignment is impossible/ : /Other groups may still have a shortage/);
        }
      }
    }
  } finally {
    await browser.close();
  }
});
