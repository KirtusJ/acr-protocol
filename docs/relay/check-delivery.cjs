'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const read=n=>fs.readFileSync(path.join(__dirname,n));
const obj=n=>JSON.parse(read(n));
const sha=b=>createHash('sha256').update(b).digest('hex');
const rules=require('./case-rules.js'),verify=require('./receipt-validator.js');
(async()=>{
  const env={window:{}};vm.runInNewContext(read('catalog.js').toString(),env);
  const bundle=env.window.RelayCatalog, catalog={};
  for(const [key,p] of Object.entries(rules.paths)){
    catalog[key]={path:p,sha256:sha(read(p))};
    assert.deepEqual(JSON.parse(JSON.stringify(env.window.RelayDeposits[p])),obj(p));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(bundle)),catalog);
  const art=obj('art/render-receipt.json');
  for(const [name,h] of [[art.source,art.source_sha256],[art.master.path,art.master.sha256],[art.preview.path,art.preview.sha256]]){
    assert.equal(sha(read('art/'+name)),h);
  }
  const observed=obj('react/evidence.json');
  assert.equal(observed.comparison.smoke_first.through_first_mismatch,3);
  assert.equal(observed.comparison.incident_sequence_first.through_first_mismatch,1);
  assert.equal(observed.comparison.smoke_first.through_acceptance,7);
  assert.equal(observed.comparison.incident_sequence_first.through_acceptance,5);
  for(const name of ['accepted','held','failed-boot-hold']){
    const f=path.join(__dirname,'examples',name+'.json'),receipt=JSON.parse(fs.readFileSync(f));
    const result=await verify.verify(receipt,catalog);assert.ok(result.ok,result.errors.join(' '));
    assert.equal(result.outcome.decision,name==='accepted'?'exercise-handoff':'held');
    const rerun=spawnSync(process.execPath,[path.join(__dirname,'receipt-validator.js'),f,__dirname],{encoding:'utf8'});
    assert.equal(rerun.status,0,rerun.stderr);
    if(name==='failed-boot-hold')assert.ok(!result.boots.includes('b2-02'));else assert.equal(result.boots.length,8);
  }
  console.log('Verified the deposited evidence, Native Studio artwork and three reference decisions.');
})().catch(e=>{console.error(e);process.exitCode=1;});
