'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const engine = require('./decision-engine.js');
const verifier = require('./receipt-validator.js');
const rules = require('./case-rules.js');
const {createHash} = require('node:crypto');
const catalog = Object.fromEntries(Object.entries(rules.paths).map(([id,path])=>[id,{path,sha256:createHash('sha256').update('unit-test fixture '+id).digest('hex')}]));
const route = ['commission-core','boot-root','boot-a','boot-b','retry-b2','calibrate-intake','check-claim','reproduce','challenge-identity','calibrate-candidate','refresh-candidate','recheck-candidate','test-candidate','calibrate-closure','handoff'];
function run(steps=route) {
  return steps.reduce((r,id)=>engine.decide(r,id,catalog),engine.start(catalog));
}
const final = run();
async function mutated(edit,repairChecksum=true) {
  const r=structuredClone(final);
  edit(r);
  if(repairChecksum) r.sha256=await verifier.sha256(rules.stable(r));
  return verifier.verify(r,catalog);
}

test('The principal explicitly chooses every advance and both terminal dispositions are valid',async()=>{
  const initial=engine.start(catalog);assert.deepEqual(initial.events,[]);assert.equal(initial.autopilot,false);
  assert.throws(()=>engine.decide(initial,'handoff',catalog));
  for(const last of ['handoff','close-held']) {
    const receipt=await engine.seal(run([...route.slice(0,-1),last]),catalog);
    const verdict=await verifier.verify(receipt,catalog);
    assert.equal(verdict.ok,true);assert.equal(verdict.decisions,15);
    assert.deepEqual(verdict.boots,rules.attempts);assert.equal(verdict.outcome.production_deployment,false);
    assert.equal(verdict.outcome.decision,last==='handoff'?'exercise-handoff':'held');
  }
});

test('A failed boot cannot do work. Retry keeps both records under the same parent',async()=>{
  const open=run(route.slice(0,4));const events=open.events.filter(e=>e.node==='B2');
  assert.deepEqual(events.map(e=>e.result),['failed','blocked']);
  assert.throws(()=>engine.decide(open,'calibrate-intake',catalog));
  const challenged=engine.decide(open,'accept-boot',catalog);
  assert.equal(engine.view(challenged).stage,'boot-exception');
  const held=await engine.seal(engine.decide(challenged,'close-held',catalog),catalog);
  const verdict=await verifier.verify(held,catalog);
  assert.equal(verdict.ok,true);assert.equal(verdict.outcome.finding,'unresolved');assert.equal(verdict.boots.at(-1),'b2-01');
  assert.equal(engine.view(engine.decide(challenged,'retry-b2',catalog)).boots.at(-1),'b2-02');
});

test('the reader can pause and resume every active checkpoint before sealing the handoff', async () => {
  let receipt = engine.start(catalog);
  const stages = new Set();
  for (const choice of route) {
    const before = engine.view(receipt);
    stages.add(before.stage);
    if (before.stage === 'commission') {
      assert.throws(() => engine.decide(receipt, 'pause', catalog));
    } else {
      const paused = engine.decide(receipt, 'pause', catalog);
      const held = engine.view(paused);
      assert.equal(held.stage, before.stage);
      assert.equal(held.paused, true);
      assert.deepEqual(held.choices.map(item => item.id), ['resume']);
      await assert.rejects(engine.seal(paused, catalog));
      for (const id of Object.keys(rules.choices).filter(id => id !== 'resume')) {
        assert.throws(() => engine.decide(paused, id, catalog), before.stage + ': ' + id);
      }
      receipt = engine.decide(paused, 'resume', catalog);
      const resumed = engine.view(receipt);
      for (const key of ['stage', 'paused', 'choices', 'boots', 'calibrations', 'outcome']) {
        assert.deepEqual(resumed[key], before[key], before.stage + ': ' + key);
      }
    }
    receipt = engine.decide(receipt, choice, catalog);
  }
  stages.add(engine.view(receipt).stage);
  assert.deepEqual(stages, new Set(Object.keys(rules.states)));
  assert.throws(() => engine.decide(receipt, 'pause', catalog));
  const verified = await verifier.verify(await engine.seal(receipt, catalog), catalog);
  assert.ok(verified.ok, verified.errors.join(' '));
  assert.equal(verified.decisions, route.length + 2 * (stages.size - 2));
  assert.deepEqual(verified.outcome, final.disposition);
});

test('Both directions of challenge and the non-discriminating control remain in the disclosure trail',()=>{
  const extra={'check-claim':'take-cache',reproduce:'static-only','challenge-identity':'accept-green','refresh-candidate':'accept-stale'};
  const runWithChallenges=run(route.flatMap(id=>extra[id]?[extra[id],id]:[id]));
  assert.equal(runWithChallenges.events.filter(e=>e.result==='refused').length,3);
  assert.equal(runWithChallenges.events.filter(e=>e.result==='inconclusive').length,1);
  assert.equal(engine.view(runWithChallenges).decisions,19);
});

test('Each scheduled checkpoint contains six explicit seven-position reports and one root consolidation',()=>{
  const reports=final.events.filter(e=>e.type==='group-readback');
  assert.equal(reports.length,24);
  for(const group of ['intake','before-trial','before-trial-recheck','closure']) {
    const events=reports.filter(e=>e.details.milestone===group);
    assert.deepEqual(events.map(e=>e.node),rules.reporters);
    for(const e of events) {
      assert.deepEqual(e.details.reviewed.map(r=>r.node),rules.nodes);
      assert.equal(e.result,group==='before-trial'?'blocked':'aligned');
    }
  }
  assert.equal(final.events.filter(e=>e.type==='calibration').length,4);
  assert.throws(()=>engine.decide(run(route.slice(0,10)),'test-candidate',catalog));
});

test('The unresolved stale handoff may be closed on hold',async()=>{
  const held=await engine.seal(engine.decide(run(route.slice(0,10)),'close-held',catalog),catalog);
  const verdict=await verifier.verify(held,catalog);
  assert.equal(verdict.ok,true);assert.equal(verdict.outcome.at,'candidate-exception');
  assert.equal(verdict.outcome.finding,'unresolved');
});

const edits={
  'removed failed attempt':r=>r.events.splice(r.events.findIndex(e=>e.type==='boot'&&e.result==='failed'),1),
  'purged failed onboarding':r=>r.events.splice(r.events.findIndex(e=>e.type==='onboarding'&&e.result==='blocked'),1),
  'duplicate or reordered event':r=>r.events.splice(7,0,structuredClone(r.events[7])),
  'wrong parent':r=>{r.events.find(e=>e.node==='A1').parent='B';},
  'stale candidate admitted':r=>{const e=r.events.find(e=>e.type==='group-readback'&&e.result==='blocked');e.result='aligned';e.details.reviewed.at(-1).candidate='story-key';},
  'leaf checked itself only':r=>{const e=r.events.find(e=>e.type==='group-readback'&&e.node==='B2');e.details.reviewed=e.details.reviewed.slice(-1);},
  'missing calibration':r=>r.events.splice(r.events.findIndex(e=>e.type==='calibration'),1),
  'replaced source record':r=>{r.events.find(e=>e.type==='candidate-trial').sources[0].locator='/probes/original/no_move';},
  'changed candidate observation':r=>{r.events.find(e=>e.type==='candidate-trial').result='unobserved';},
  'missing scope disclosure':r=>r.events.splice(r.events.findIndex(e=>e.type==='comparison'),1),
  'inserted release power':r=>{r.disposition.production_deployment=true;},
  'director posing as principal':r=>{r.events[0].actor='Scarlett';},
  'fabricated external signature':r=>{r.external_signature='approved';},
  'altered source identity':r=>{r.sources.react.sha256='a'.repeat(64);},
  'unauthorized specialist or automatic execution':r=>{r.modules.push('Scarlett Engineering');r.autopilot=true;},
  'unclosed case masquerading as complete':r=>{r.events=r.events.slice(0,-2);}
};
for(const [name,edit] of Object.entries(edits)) test('A freshly hashed receipt rejects '+name,async()=>{
  const result=await mutated(edit);assert.equal(result.ok,false,name);assert.ok(result.errors[0]);
});

test('The digest covers a local session identifier and export content, without authenticating a person',async()=>{
  const receipt=await engine.seal(final,catalog);
  assert.equal((await verifier.verify(receipt,catalog)).ok,true);
  const copy=structuredClone(receipt);
  copy.session=(copy.session.startsWith('0')?'1':'0')+copy.session.slice(1);
  assert.equal((await verifier.verify(copy,catalog)).ok,false);
  assert.throws(()=>engine.decide(receipt,'resume',catalog));
});

test('deleting one event from a deposited decision invalidates the renumbered receipt', async () => {
  const { readFileSync } = require('node:fs');
  const path = require('node:path');
  const evidence = Object.fromEntries(Object.entries(rules.paths).map(([id, file]) => [
    id, { path: file, sha256: createHash('sha256').update(readFileSync(path.join(__dirname, file))).digest('hex') },
  ]));
  for (const name of ['accepted', 'held', 'failed-boot-hold']) {
    const deposited = require('./examples/' + name + '.json');
    assert.equal((await verifier.verify(deposited, evidence)).ok, true, name);
    for (const [index, event] of deposited.events.entries()) {
      const amended = structuredClone(deposited);
      delete amended.sha256;
      amended.events.splice(index, 1);
      amended.events.forEach((entry, i) => { entry.sequence = i + 1; });
      amended.sha256 = await verifier.sha256(rules.stable(amended));
      const result = await verifier.verify(amended, evidence);
      assert.equal(result.ok, false, name + ': omitted ' + event.type + ' at ' + event.sequence);
    }
  }
});
