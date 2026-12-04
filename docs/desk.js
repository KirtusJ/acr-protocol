'use strict';
(() => {
  const el = id => document.getElementById(id);
  const packets = window.WEST_HALL;
  const stages = ['evidence', 'assessment', 'handoff'];
  const homeTitle = document.title;
  let active, state, stage;
  const drafts = new Map();
  const make = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  const verdictNames = {
    SUPPORTED_IN_SCOPE: 'Supported within the register',
    REFUTED_IN_SCOPE: 'Refuted within the register',
    UNRESOLVED: 'Unresolved at the cutoff'
  };
  const labels = {'WH-01':'Figure 6 · Full register','WH-02':'Figure 6 · Partial extract','WH-03':'Figure 9 · Full register'};
  function blank() {
    return {placement:'', checks:[], finding:'', reason:'', limit:'', owner:'', step:0, first:null, last:null, attempts:0};
  }
  function currentResponse() {
    return {case:active.id, finding:state.finding, placement_row:state.placement, check_rows:[...state.checks],
      reason:state.reason.trim(), scope_limit:state.limit.trim(), decision_owner:state.owner};
  }
  function sourceRow(parent, cells, type, group, selected) {
    const label = document.createElement('label'); label.className='source-row';
    const input = document.createElement('input'); input.type=type; input.name=group; input.value=cells[0]; input.checked=selected;
    const headings = group === 'placement' ? ['Proof', 'Position', 'Object', 'Intended use'] : ['Object', 'Intended use', 'Recorded words'];
    const fields = document.createElement('span');
    fields.className = 'record-fields';
    for (const [index, heading] of headings.entries()) {
      const field = document.createElement('span');
      field.append(make('small', heading), make('span', cells[index + 1]));
      fields.append(field);
    }
    label.append(input, make('strong',cells[0]), fields);
    parent.append(label);
  }
  function storeInputs() {
    if (!state) return;
    state.placement = document.querySelector('input[name=placement]:checked')?.value || '';
    state.checks = [...document.querySelectorAll('input[name=check]:checked')].map(i=>i.value);
    state.finding = document.querySelector('input[name=verdict]:checked')?.value || '';
    state.reason=el('reason').value; state.limit=el('limit').value; state.owner=el('owner').value;
  }
  function step(next) {
    stage=next; state.step=next;
    stages.forEach((id,i)=>{el(id).hidden=i!==next;});
    document.querySelectorAll('.progress li').forEach((item,i)=>{if(i===next)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');});
    if(next===1)el('citation-line').textContent='Your citations from the packet are '+[state.placement,...state.checks].join(', ')+'.';
    const heading=el(stages[next]).querySelector('h2');heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'});
  }
  function openCase(id) {
    if(!Object.hasOwn(packets,id))return;
    active=packets[id]; if(!drafts.has(id))drafts.set(id,blank());state=drafts.get(id);
    el('welcome').hidden=true;el('desk').hidden=false;el('packet-ref').textContent=id+' / Proof B';el('case-title').textContent=labels[id];
    el('claim').textContent=active.claim;el('packet').href='cases/'+id.toLowerCase()+'/';el('extent').textContent=active.extent;
    el('placements').replaceChildren();el('checks').replaceChildren();
    active.placements.forEach(row=>sourceRow(el('placements'),row,'radio','placement',row[0]===state.placement));
    active.checks.forEach(row=>sourceRow(el('checks'),row,'checkbox','check',state.checks.includes(row[0])));
    document.querySelectorAll('input[name=verdict]').forEach(i=>i.checked=state.finding===i.value);
    el('reason').setCustomValidity('');el('limit').setCustomValidity('');
    el('reason').value=state.reason;el('limit').value=state.limit;el('owner').value=state.owner;
    el('evidence-error').textContent='';el('export-status').textContent='';
    if(state.step===2)showHandoff();else step(state.step);
    if(state.step===0){el('case-title').focus({preventScroll:true});window.scrollTo(0,0);}
  }
  function evaluate(response) {
    const key=active.review;
    const cites=[...response.check_rows].sort().join(',')===[...key.checks].sort().join(',');
    return [{title:'Placement',pass:response.placement_row===key.placement,detail:'You cited '+response.placement_row+'. The placement map identifies '+key.placement+'.'},
      {title:'Check register',pass:cites,detail:'You cited '+response.check_rows.join(', ')+'. Required for this finding: '+key.checks.join(', ')+'.'},
      {title:'Finding',pass:response.finding===key.finding,detail:'Your finding: '+verdictNames[response.finding]+'. Reference finding: '+verdictNames[key.finding]+'.'},
      {title:'Decision owner',pass:response.decision_owner==='The release editor',detail:'You named '+response.decision_owner.toLowerCase()+'. The commission reserves release to the release editor.'}];
  }
  function showHandoff() {
    const response=state.last.response;const checks=evaluate(response);
    el('summary').textContent=checks.every(c=>c.pass)?'The finding, citations and decision owner agree with the reference assessment.':'Review the differences before handing the finding to the editor.';
    const box=el('feedback');box.replaceChildren();
    const why=make('p',active.review.explanation);why.className='result-explain';box.append(why);
    for(const c of checks){const row=make('div','');row.className='checkline';row.append(make('strong',c.title+' · '+(c.pass?'Matches':'Needs review')),make('span',c.detail));box.append(row);}
    el('your-reason').textContent='Reasoning: '+response.reason;el('your-limit').textContent='Scope: '+response.scope_limit;
    el('response-detail').open=false;step(2);
  }
  function caseURL(id) {
    const url = new URL(location.href);
    url.hash = '';
    if (id) url.searchParams.set('case', id);
    else url.searchParams.delete('case');
    return url;
  }
  function route() {
    const id = new URL(location.href).searchParams.get('case');
    if (id && Object.hasOwn(packets, id)) {
      document.title = 'West Hall ' + id + ' · ACR Review Desk';
      openCase(id);
    } else {
      el('desk').hidden = true;
      el('welcome').hidden = false;
      document.title = homeTitle;
      if (active) el('choices').querySelector('[data-case="' + active.id + '"]').focus();
    }
  }
  function navigate(id) {
    storeInputs();
    history.pushState(null, '', caseURL(id));
    route();
  }
  for (const trigger of document.querySelectorAll('[data-case]')) {
    trigger.hidden = false;
    if (trigger.tagName === 'A') trigger.href = caseURL(trigger.dataset.case);
    trigger.addEventListener('click', event => {
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      navigate(trigger.dataset.case);
    });
  }
  window.addEventListener('popstate', () => {
    const current = new URL(location.href).searchParams.get('case');
    if (!el('desk').hidden && current === active?.id) return;
    storeInputs();
    route();
  });
  document.querySelector('a[href="#sources"]').addEventListener('click',()=>{el('sources').querySelector('details').open=true;});
  el('cases').addEventListener('click',()=>navigate(null));
  route();
  el('to-finding').addEventListener('click',()=>{
    storeInputs();
    if(!state.placement||!state.checks.length){
      el('evidence-error').textContent='Select a placement row and at least one check row to cite.';
      const first=document.querySelector(state.placement?'input[name=check]':'input[name=placement]');first.focus();return;
    }
    el('evidence-error').textContent='';step(1);
  });
  el('back').addEventListener('click',()=>{storeInputs();step(0);});
  el('response').addEventListener('submit',event=>{
    event.preventDefault();storeInputs();
    for(const id of ['reason','limit']){if(!el(id).value.trim()){el(id).setCustomValidity('Enter a sentence about this packet.');el(id).reportValidity();return;}}
    const attempt={response:currentResponse(),submitted_utc:new Date().toISOString()};
    if(!state.first)state.first=attempt;state.last=attempt;state.attempts++;showHandoff();
  });
  for(const id of ['reason','limit'])el(id).addEventListener('input',()=>el(id).setCustomValidity(''));
  el('retry').addEventListener('click',()=>{el('export-status').textContent='';step(0);});
  el('export').addEventListener('click',()=>{
    const handoff={protocol:'ACR Protocol v1.0.0',exercise:'West Hall practice desk',assigned_packet:active.id,packet_sha256:active.sha256,
      evidence_cutoff:'2026-12-03T09:00:00Z',first_submission:state.first,latest_submission:state.last,attempts:state.attempts,
      reference_checks:evaluate(state.last.response),assessor_review:'Reasoning and scope require assessment by a reader.',
      release_authority:'Release editor',release_decision:null,conditions:'Guided practice; answer keys are included in the site. No blinded or independent evaluation is claimed.'};
    const url=URL.createObjectURL(new Blob([JSON.stringify(handoff,null,2)+'\n'],{type:'application/json'}));
    const a=make('a','');a.href=url;a.download=active.id.toLowerCase()+'-review.json';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);el('export-status').textContent='Review record prepared for download. Keep this file before closing the tab.';
  });
})();
