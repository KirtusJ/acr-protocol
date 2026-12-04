/* Run offline: node receipt-validator.js receipt.json path/to/relay/
   Without the issuing engine this reader reconstructs decisions, checks roster,
   completeness and authority, and compares the file identities with the packet. */
(function (root,factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports=factory(require('./case-rules.js'));
  else root.RelayVerify=factory(root.RelayRules);
})(globalThis,function (rules) {
  'use strict';
  const {same,stable}=rules;
  const format='scarlett.relay-principal-receipt/1';
  const boundary='Local teaching exercise. The reader controls this case. No identity authentication or production deployment.';
  function insist(ok,why) { if (!ok) throw new Error(why); }
  const topKeys=['format','case','modules','principal','autopilot','boundary','session','sources','events','disposition'];
  async function sha256(text) {
    if (typeof require==='function' && typeof process!=='undefined' && process.versions?.node) return require('node:crypto').createHash('sha256').update(text).digest('hex');
    const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function matchedEvent(event,expected,seq) {
    insist(same(event,{sequence:seq,...expected}),'Observation or source differs at event '+seq+'.');
  }
  function calibrate(group) {
    const reports=group.filter(e=>e.type==='group-readback');
    const consolidation=group.find(e=>e.type==='calibration');
    if (!reports.length) {insist(!consolidation,'Consolidation without read-backs.');return;}
    insist(same(reports.map(e=>e.node),rules.reporters),'A scheduled read-back is missing.');
    insist(consolidation && group.at(-1)===consolidation && consolidation.node==='Root','Root did not close the calibration.');
    for (const event of reports) {
      const {reviewed,expected_candidate}=event.details;
      insist(same(reviewed.map(r=>r.node),rules.nodes),'The reviewer did not check the entire roster.');
      const divergence=reviewed.filter(r=>r.candidate!==expected_candidate);
      for (const row of reviewed) {
        insist(row.parent===rules.parents[row.node],'Hierarchy differs in group read-back.');
        insist(row.attempt===(row.node==='B2'?'b2-02':row.node.toLowerCase()+'-01'),'Read-back relies on an inadmissible boot.');
      }
      insist((divergence.length===0)===(event.result==='aligned'),'A stale reference was treated as current.');
      insist(consolidation.result===event.result,'Group and root calibration results disagree.');
    }
  }
  function inspect(receipt,catalog) {
    rules.validateCatalog(catalog);
    insist(receipt && typeof receipt==='object' && !Array.isArray(receipt),'Supply a receipt object.');
    const keys=Object.keys(receipt).filter(k=>k!=='sha256');
    insist(same(keys.sort(),[...topKeys].sort()),'Unknown or missing top-level receipt field.');
    insist(receipt.format===format && receipt.case==='relay-newswire' && same(receipt.modules,['Scarlett Core']),'Wrong case, format or module selection.');
    insist(receipt.principal==='human-reader' && receipt.autopilot===false && receipt.boundary===boundary,'Principal or authority boundary differs.');
    insist(typeof receipt.session==='string' && /^[a-f0-9]{32}$/.test(receipt.session),'Invalid local session identifier.');
    insist(same(receipt.sources,catalog),'The named evidence differs from the comparison packet.');
    insist(Array.isArray(receipt.events),'The decision register must be a list.');
    let stage='commission', paused=false, outcome=null, i=0, decisions=0;
    const ready=new Set(), boots=[], calibrations=[];
    while (i<receipt.events.length) {
      const first=receipt.events[i];
      insist(first && first.type==='principal-decision' && first.node==='Root' && first.details?.stage===stage,'Expected a principal decision at '+stage+'.');
      const id=first.details.choice;
      insist(rules.allowed(stage,paused).includes(id),'Decision '+id+' is not available at '+stage+'.');
      matchedEvent(first,rules.decision(stage,id),i+1); i++; decisions++;
      const expected=rules.remarks(id,stage);
      const group=receipt.events.slice(i,i+expected.length);
      insist(group.length===expected.length,'The principal has an incomplete group of disclosures.');
      group.forEach((e,n)=>{
        matchedEvent(e,expected[n],i+n+1);
        insist(e.parent===rules.parents[e.node],'Wrong parent for '+e.node+'.');
        if(e.type==='boot') {
          insist(e.parent===null || ready.has(e.parent),'A child boot preceded admission of its parent.');
          insist(!boots.includes(e.details.attempt),'A boot receipt was counted twice.');
          boots.push(e.details.attempt);
        } else if(e.type==='onboarding') {
          const prior=group[n-1];
          insist(prior?.type==='boot' && prior.node===e.node && prior.details.attempt===e.details.attempt,'Onboarding is not tied to the observed attempt.');
          if(e.result==='admitted') {
            insist(prior.result==='ready','Failed boot admitted for work.');
            ready.add(e.node);
          } else {insist(prior.result==='failed','Unexpected blocked onboarding.');}
        } else if(e.node!=='Root') {insist(ready.has(e.node),'A director or leaf acted before onboarding.');}
        if(e.type==='group-readback') insist(ready.size===7,'Calibration began with an unadmitted position.');
        if(e.type==='calibration') calibrations.push(e.details.milestone+'/'+e.result);
      });
      calibrate(group);
      i+=group.length;
      if(id==='pause') paused=true;
      else if(id==='resume') paused=false;
      else if(id==='handoff'||id==='close-held') {
        outcome={decision:id==='handoff'?'exercise-handoff':'held',at:stage,
          finding:stage==='disposition'?'supported-in-scope':'unresolved',production_deployment:false};
        stage='closed';
      } else {stage=rules.choices[id][1]||stage;}
    }
    if(outcome?.at==='disposition') {
      insist(same(boots,rules.attempts),'Final review omits an original attempt or its retry.');
      insist(same(calibrations,['intake/aligned','before-trial/blocked','before-trial-recheck/aligned','closure/aligned']),'Final review lacks its scheduled calibrations.');
    }
    insist(same(outcome,receipt.disposition),'Disposition differs from the authorized evidence trail.');
    return {stage,paused,closed:stage==='closed',decisions,boots,calibrations,outcome};
  }
  async function verify(receipt,catalog) {
    try {
      const state=inspect(receipt,catalog);
      insist(state.closed,'This checkpoint has no final disposition.');
      insist(typeof receipt.sha256==='string' && /^[0-9a-f]{64}$/.test(receipt.sha256),'A sealed receipt is required.');
      const raw={...receipt};delete raw.sha256;
      insist(await sha256(stable(raw))===receipt.sha256,'Receipt digest differs from its canonical contents.');
      return {ok:true,errors:[],...state};
    } catch(error) {return {ok:false,errors:[String(error.message||error)]};}
  }
  return {format,boundary,sha256,inspect,verify};
});

if (typeof module!=='undefined' && typeof require==='function' && require.main===module) {
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  const rules=require('./case-rules.js'), verifier=module.exports;
  (async()=>{
    if(process.argv.length!==4) throw new Error('Usage: node receipt-validator.js RECEIPT.json CASE_DIRECTORY');
    const receipt=JSON.parse(fs.readFileSync(process.argv[2]==='-'?0:process.argv[2],'utf8'));
    const dir=fs.realpathSync(process.argv[3]), catalog={}, sources={};
    const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
    for(const [id,name] of Object.entries(rules.paths)) {
      const bytes=fs.readFileSync(path.join(dir,name));
      catalog[id]={path:name,sha256:hash(bytes)};
      sources[name]=JSON.parse(bytes);
    }
    const result=await verifier.verify(receipt,catalog);
    if(!result.ok) throw new Error(result.errors.join(' '));
    for(const event of receipt.events) for(const source of event.sources) {
      const segments=source.locator.slice(1).split('/');
      let cursor=sources[source.path];
      for(const part of segments) {
        if(!cursor || !Object.hasOwn(cursor,part)) throw new Error('Missing record at '+source.path+'#'+source.locator);
        cursor=cursor[part];
      }
    }
    const boot=sources[rules.paths.boot].attempts;
    if(!rules.same(boot.map(r=>r.id),rules.attempts)) throw new Error('Physical boot manifest differs from the case.');
    for(const [i,row] of boot.entries()) {
      const node=['Root','A','A1','A2','B','B1','B2','B2'][i];
      if(row.node!==node || row.parent!==rules.parents[node] || row.status!==(i===6?'failed':'ready')) throw new Error('Physical attempt differs at '+row.id);
      const bootDir=path.join(dir,'evidence','boots');
      const file=row.id+'.json',serial='logs/'+row.id+'.txt';
      if(row.receipt!==file || row.serial!==serial) throw new Error('Unexpected boot attachment for '+row.id);
      const detail=fs.readFileSync(path.join(bootDir,file)),log=fs.readFileSync(path.join(bootDir,serial));
      if(hash(detail)!==row.receipt_sha256 || hash(log)!==row.serial_sha256) throw new Error('Boot attachment differs for '+row.id);
      const actual=JSON.parse(detail);
      if(actual.id!==row.id || actual.node!==node || actual.parent!==row.parent || actual.work_admitted!==(i!==6) || actual.accepted_onboarding!==(i!==6)) throw new Error('Boot admission differs for '+row.id);
    }
    const experiment=sources[rules.paths.react],probes=experiment.probes;
    const original=probes.original.move,candidate=probes.candidate.move;
    if(!rules.same(original.displayed_open,['RN-58']) || !rules.same(candidate.displayed_open,['RN-41']) || original.matches!==false || candidate.matches!==true) throw new Error('The deposited exhibit does not support the expected comparison.');
    for(const name of ['no_move','open_after_move','move','duplicate','tied','repeat','restored','no_selection']) {
      const observation=probes.candidate[name];
      if(observation.matches!==true || !rules.same(observation.expected_open,observation.displayed_open)) throw new Error('Candidate control differs at '+name);
    }
    for(const name of ['index.html','desk.js','exhibit.css','runtime/react.production.min.js','runtime/react-dom.production.min.js','runtime/provenance.json']) {
      if(hash(fs.readFileSync(path.join(dir,'react',name)))!==experiment.source_sha256[name]) throw new Error('React exhibit file differs at '+name);
    }
    console.log(JSON.stringify({...result,receipt_sha256:receipt.sha256,verified_source_files:Object.values(rules.paths),scope:'Exercise record and deposited evidence. No authenticated human signature or production authority.'},null,2));
  })().catch(error=>{console.error(error.message);process.exitCode=1;});
}
