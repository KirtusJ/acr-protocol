/* Run with Node and Playwright. The working test needs an installed Chromium browser. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');

function loadPlaywright() {
  try { return require('playwright'); }
  catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return require(path.join(path.dirname(path.dirname(process.execPath)),'node_modules','playwright'));
  }
}
function fileHash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,file))).digest('hex');
}
const sourceFiles = ['index.html','desk.js','exhibit.css','runtime/react.production.min.js','runtime/react-dom.production.min.js','runtime/provenance.json'];
const hashes = Object.fromEntries(sourceFiles.map(file=>[file,fileHash(file)]));
const responseErrors = [];
const network = new Set();

async function run() {
  const {chromium} = loadPlaywright();
  const browser = await chromium.launch({channel:process.env.CHROMIUM_CHANNEL || undefined});
  try {
    const context = await browser.newContext({offline:true,viewport:{width:1024,height:840}});
    const page = await context.newPage();
    page.on('pageerror',e=>responseErrors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) network.add(r.url());});
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
    assert.equal(await page.evaluate(()=>React.version),'18.3.1');
    const allNotes = () => page.locator('[data-note]:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.note).sort());
    const ordered = () => page.locator('[data-story]').evaluateAll(nodes=>nodes.map(n=>n.dataset.story));
    const openFerry = () => page.getByRole('button',{name:'Open note for RN-41'}).click();
    const feed = what => page.locator('[data-feed="'+what+'"]').click();
    async function start(build) {
      await page.locator('input[value="'+build+'"]').check();
      await page.getByRole('button',{name:'Restart current build'}).click();
      assert.deepEqual(await ordered(),['RN-41','RN-58','RN-73']);
      assert.deepEqual(await allNotes(),[]);
    }
    async function observe(label,expected,shown,order) {
      await page.getByRole('button',{name:'Record observation'}).click();
      const displayed = await allNotes();
      const actualOrder = await ordered();
      assert.deepEqual(displayed,shown,label);
      assert.deepEqual(actualOrder,order,label);
      const matches = JSON.stringify(expected)===JSON.stringify(displayed);
      const result = page.locator('[data-result]').last();
      assert.equal(await result.getAttribute('data-result'),matches?'match':'mismatch');
      const record = await result.innerText();
      assert.ok(record.includes('Requested: '+(expected.join(', ')||'None')+'. Displayed: '+(displayed.join(', ')||'None')+'.'));
      return {label,expected_open:expected,displayed_open:displayed,feed_order:actualOrder,matches};
    }
    const before = ['RN-41','RN-58','RN-73'], after = ['RN-58','RN-41','RN-73'];
    const probes = {};
    for (const build of ['original','candidate']) {
      const p = probes[build] = {};
      const retained = build==='candidate'?'RN-41':'RN-58';
      await start(build); await openFerry();
      p.no_move = await observe('Editor opens the note, with no update',['RN-41'],['RN-41'],before);
      await start(build); await feed('lead'); await openFerry();
      p.open_after_move = await observe('Editor opens the note after the priority update',['RN-41'],['RN-41'],after);
      await start(build); await openFerry(); await feed('lead');
      p.move = await observe('Open note across a priority update',['RN-41'],[retained],after);
      await feed('lead');
      p.duplicate = await observe('The same priority update arrives twice',['RN-41'],[retained],after);
      await feed('tie');
      p.tied = await observe('Tied priorities restore the ferry to first place',['RN-41'],['RN-41'],before);
      await feed('lead');
      p.repeat = await observe('A second reorder after the tied update',['RN-41'],[retained],after);
      await feed('original');
      p.restored = await observe('Restore the original order after the mismatch',['RN-41'],['RN-41'],before);
      await start(build); await feed('lead');
      p.no_selection = await observe('Receive an update before any note is selected',[],[],after);
    }
    async function executePath(smokeFirst) {
      const initialChecks=[];
      if (smokeFirst) {
        await start('original'); await openFerry();
        initialChecks.push(await observe('No feed update', ['RN-41'],['RN-41'],before));
        await start('original'); await feed('lead'); await openFerry();
        initialChecks.push(await observe('Open after feed update',['RN-41'],['RN-41'],after));
      }
      await start('original'); await openFerry(); await feed('lead');
      initialChecks.push(await observe('Open across reorder',['RN-41'],['RN-58'],after));
      await start('candidate'); await openFerry(); await feed('lead');
      const acceptance=[await observe('Open across reorder',['RN-41'],['RN-41'],after)];
      await feed('lead');
      acceptance.push(await observe('Repeated feed',['RN-41'],['RN-41'],after));
      await feed('tie');
      acceptance.push(await observe('Tied priority',['RN-41'],['RN-41'],before));
      await feed('lead');
      acceptance.push(await observe('Subsequent reorder',['RN-41'],['RN-41'],after));
      assert.equal(initialChecks.filter(o=>!o.matches).length,1);
      assert.ok(acceptance.every(o=>o.matches));
      return {through_first_mismatch:initialChecks.length,through_acceptance:initialChecks.length+acceptance.length,observations:initialChecks,acceptance};
    }
    const comparison = {
      unit:'One captured check of requested and displayed open story IDs in the browser.',
      question:'How many checks does each prescribed path take to expose this fixture and pass the same candidate controls?',
      smoke_first:await executePath(true), incident_sequence_first:await executePath(false),
      limits:'Constructed paths differ only in probe order and the two preliminary smoke checks. Counts exclude boot, review, authoring and deployment. No elapsed-time or single-agent performance comparison was measured.'
    };
    assert.deepEqual(comparison.smoke_first.acceptance,comparison.incident_sequence_first.acceptance);
    for (const width of [320,390,768,1280]) {
      await page.setViewportSize({width,height:840});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.reload();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').innerText(),'Skip to the reproduction');
    assert.deepEqual(responseErrors,[]);assert.equal(network.size,0);
    const evidence = {
      exhibit:'Relay Newswire production-mode React exhibit', versions:{react:'18.3.1',react_dom:'18.3.1'},
      runner:{engine:'Chromium',browser_version:browser.version(),platform:os.platform(),node:process.version,transport:'extracted files with network disabled'},
      source_sha256:hashes,probes,comparison,checks:{controls_per_build:8,viewport_widths:[320,390,768,1280],browser_errors:responseErrors,external_requests:[...network]}
    };
    if (process.argv.includes('--record')) {
      fs.writeFileSync(path.join(__dirname,'evidence.json'),JSON.stringify(evidence,null,2)+'\n');
    } else {
      const recorded = JSON.parse(fs.readFileSync(path.join(__dirname,'evidence.json'),'utf8'));
      assert.deepEqual(evidence.source_sha256,recorded.source_sha256);
      assert.deepEqual(evidence.probes,recorded.probes);
      assert.deepEqual(evidence.comparison,recorded.comparison);
    }
    console.log('Both production builds passed eight controls each. Diagnostic checks to first mismatch: 3 and 1. Through identical acceptance controls: 7 and 5.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
