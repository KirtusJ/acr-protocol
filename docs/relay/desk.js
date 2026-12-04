'use strict';
(() => {
  const checkpointKey = 'scarlett.relay.principal.checkpoint';
  const get = id => document.getElementById(id);
  const catalog = window.RelayCatalog;
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const work = get('work'), checked = get('checked'), entries = get('entries');
  const stageTitle = get('stage-title');
  let receipt, finalReceipt, busy = false, importSequence = 0;
  const evidencePaths = new Set(Object.values(catalog).map(item => item.path));
  const stageLinks = {
    'root-boot':['evidence/boots/index.html','Read the Root boot and onboarding evidence'],
    'branch-a':['evidence/boots/index.html','Inspect the investigation branch receipts'],
    'branch-b':['evidence/boots/index.html','Inspect the review branch receipts'],
    'boot-exception':['evidence/boots/index.html','Inspect the failed attempt before deciding'],
    'baseline':['react/index.html','Try the original newsroom sequence'],
    'challenge':['react/evidence.json','Inspect the recorded browser comparisons'],
    'candidate-test':['react/index.html','Try the fixed build and its controls'],
    'disposition':['briefing.html#receipt','Read the receipt validation instructions']
  };
  function button(text, action, primary=false) {
    const item=make('button',text,primary?'primary':undefined);
    item.type='button';
    item.addEventListener('click',action);
    return item;
  }
  function evidenceLink(path,label) {
    const a=make('a',label); a.href=path; return a;
  }
  const nodes={Root:'Principal',A:'Scarlett',A1:'Reproduction',A2:'Candidate',B:'Rodrick',B1:'Challenge',B2:'Replay'};
  function showRoster(events) {
    get('group').hidden=!events.length;
    const roster=get('roster'), history=get('calibration');roster.replaceChildren();history.replaceChildren();
    for(const [node,label] of Object.entries(nodes)){
      const boots=events.filter(e=>e.node===node && e.type==='boot');
      const status=boots.length ? boots.map(b=>b.details.attempt+' · '+b.result).join(' → ') : 'Awaiting boot receipt';
      roster.append(make('dt',node+' · '+label),make('dd',status));
    }
    for(const e of events.filter(x=>x.type==='calibration')){
      const group=make('details'); const last=events.filter(x=>x.type==='group-readback' && x.sequence<e.sequence).slice(-6);
      group.append(make('summary',e.details.milestone+' · '+e.result+' · '+last.length+' group read-backs'));
      for(const record of last) {
        const rows=record.details.reviewed.map(r=>r.node+' '+r.candidate).join(', ');
        group.append(make('p',record.actor+' reviewed '+rows+'.'));
      }
      history.append(group);
    }
  }
  function recordExcerpt(source) {
    const contents=window.RelayDeposits[source.path];
    const value=source.locator.split('/').slice(1).reduce((entry,part)=>entry?.[part.replaceAll('~1','/').replaceAll('~0','~')],contents);
    const detail=make('details',undefined,'backed');
    detail.append(make('summary','Inspect '+source.path+' · '+source.locator),make('pre',JSON.stringify(value,null,2),'evidence-data'),evidenceLink(source.path,'Open the complete source file'));
    return detail;
  }
  function logEvents(events) {
    entries.replaceChildren();get('earlier').replaceChildren();
    entries.start=events.length;get('earlier').start=Math.max(1,events.length-4);
    get('history').hidden=events.length<=4;
    get('older-count').textContent='Read all '+Math.max(0,events.length-4)+' earlier entries';
    for (const event of Array.from(events).reverse()) {
      const li=make('li');
      li.append(make('strong',event.actor+' Â· '+event.type),make('p',event.summary));
      for (const s of event.sources || []) {
        if(!evidencePaths.has(s.path)) continue;
        const p=make('p');p.append(evidenceLink(s.path,s.path),document.createTextNode(' Â· '),make('code',s.locator));li.append(p);
      }
      (entries.children.length<4?entries:get('earlier')).append(li);
    }
    get('journal').hidden=!events.length;
  }
  function storeCheckpoint() {
    try {sessionStorage.setItem(checkpointKey,JSON.stringify({receipt,finalReceipt}));} catch {}
  }
  function download(data) {
    const file=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
    const a=evidenceLink(file,'Save receipt'); a.download='relay-newswire-final-receipt.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(file),3000);
  }
  function errorMessage(err) {
    const n=make('p','The desk could not complete that operation. '+err.message,'note');
    n.setAttribute('role','alert');work.append(n);
  }
  function show(moveFocus=true) {
    const v=RelayCase.view(receipt);
    stageTitle.textContent=v.title; work.replaceChildren();
    const context=Array.isArray(v.context)?v.context:[v.context];
    for (const line of context) if(line) work.append(make('p',line));
    const ref=stageLinks[v.stage]; if(ref) {
      const p=make('p');p.append(evidenceLink(ref[0],ref[1]));work.append(p);
    }
    if(v.paused) work.append(make('p','Paused at this checkpoint. Only the principal can resume.','flagline'));
    if(v.closed) work.append(make('p',v.outcome.decision==='held'?'The principal placed the handoff on hold.':'The principal authorized the exercise evidence handoff.','note'));
    if(v.question && !v.closed && !v.paused) work.append(make('p',v.question,'question'));
    const controls=make('div',undefined,'actions');work.append(controls);
    if(!v.closed) {
      for (const [i,choice] of v.choices.entries()) {
        controls.append(button(choice.label,()=>act(choice.id),i===0));
      }
    } else {
      const status=make('p',finalReceipt?'Final receipt sealed and successfully replayed.':'The decision is recorded. Seal and replay the receipt before exporting it.','note');
      status.setAttribute('role','status');work.append(status);
      if(finalReceipt)controls.append(button('Download the validated receipt',()=>download(finalReceipt),true));
      else controls.append(button('Seal and validate the final receipt',async () => {
        if(busy)return;busy=true;
        try {
          const sealed=await RelayCase.seal(receipt,catalog);
          const result=await RelayVerify.verify(sealed,catalog);
          if(!result.ok) throw Error(result.errors.join(' Â· '));
          finalReceipt=sealed;storeCheckpoint();show();
        } catch(e) {errorMessage(e)} finally {busy=false}
      },true));
      controls.append(button('Start a separate review',()=>{receipt=RelayCase.start(catalog);finalReceipt=undefined;storeCheckpoint();show()}));
    }
    showRoster(v.events);logEvents(v.events);
    if(moveFocus)stageTitle.focus({preventScroll:true});
  }
  function act(id) {
    if(busy)return;
    try{receipt=RelayCase.decide(receipt,id,catalog);storeCheckpoint();show()}catch(e){errorMessage(e)}
  }
  try {
    const saved=JSON.parse(sessionStorage.getItem(checkpointKey));
    if(saved?.receipt) {
      const state=RelayVerify.inspect(saved.receipt,catalog);
      work.append(button('Reopen the decision record from this tab',async ()=>{
        receipt=saved.receipt;
        finalReceipt=saved.finalReceipt && (await RelayVerify.verify(saved.finalReceipt,catalog)).ok ? saved.finalReceipt : undefined;
        show();
      }));
      work.append(make('p','This tab has a saved checkpoint after '+state.decisions+' principal decisions. Starting a separate review replaces it.'));
    }
  } catch {}
  get('begin').hidden=false;
  get('begin').addEventListener('click',()=>{
    try{receipt=RelayCase.start(catalog);storeCheckpoint();show()}catch(e){errorMessage(e)}
  });
  get('receipt-file').addEventListener('change',async e=>{
    const token=++importSequence;
    checked.textContent='';
    const file=e.target.files[0]; if(!file)return;
    try{
      if(file.size>4*1024*1024)throw Error('This file exceeds the 4 MiB reader limit.');
      const data=JSON.parse(await file.text());
      const result=await RelayVerify.verify(data,catalog);
      if(token!==importSequence)return;
      checked.textContent=result.ok?'Verified. The recorded choices and evidence references replay successfully.':'Receipt rejected. '+result.errors.join(' Â· ');
    }catch(err){if(token===importSequence)checked.textContent='Receipt could not be validated. '+err.message;}
  });
})();
