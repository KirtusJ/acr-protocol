'use strict';
(() => {
  const get = id => document.getElementById(id);
  const q = JSON.parse(get('register').textContent);
  const uncertain = q.matrix.some(row => row.includes('pending'));
  const inputs = [], selects = [];
  function assumption() {
    return uncertain ? document.querySelector('input[name=world]:checked').value : null;
  }
  function allowed(i,j) {
    const cell = q.matrix[i][j];
    return cell==='eligible' || (cell==='pending' && assumption()==='eligible');
  }
  function state() {
    const group=q.papers.filter((_,i)=>inputs[i].checked);
    const people=q.reviewers.filter((_,j)=>q.papers.some((p,i)=>group.includes(p) && allowed(i,j)));
    const proposal=Object.fromEntries(q.papers.map((p,i)=>[p,selects[i].value || null]));
    return {assumption_for_pending:assumption(),group,distinct_eligible_reviewers:people,proposal};
  }
  function render() {
    const s=state(), m=s.group.length,n=s.distinct_eligible_reviewers.length;
    const condition=uncertain?' In this completion, ':' ';
    const members=s.distinct_eligible_reviewers.join(', ')||'none';
    const count=m+' '+(m===1?'manuscript':'manuscripts')+' and '+n+' '+(n===1?'eligible reviewer':'eligible reviewers')+' ('+members+').';
    get('count').textContent=m===0?'The empty group has no shortage. Select manuscripts to inspect their options.':count+condition+(n<m?'This shortage proves that a complete assignment is impossible.':'This group passes the count. Other groups may still have a shortage.');
    const chosen=Object.values(s.proposal).filter(Boolean);
    const issues=[];
    for(const person of new Set(chosen))if(chosen.filter(x=>x===person).length>1)issues.push(person+' is assigned to more than one paper.');
    q.papers.forEach((paper,i)=>{
      const name=s.proposal[paper];
      if(name && !allowed(i,q.reviewers.indexOf(name)))issues.push(name+' is ineligible for '+paper+' under the selected record or assumption.');
    });
    if(!chosen.length)get('pairs').textContent='Choose reviewers to check coverage and eligibility.';
    else if(issues.length)get('pairs').textContent=issues.join(' ')+' This proposal does not establish feasibility.';
    else if(chosen.length<q.papers.length)get('pairs').textContent='All chosen pairs are admissible. '+(q.papers.length-chosen.length)+' manuscripts still need a reviewer.';
    else get('pairs').textContent='All four manuscripts have a different eligible reviewer.'+(uncertain?' This proves feasibility in this completion.':' This assignment proves feasibility for the register.');
  }
  q.papers.forEach((paper,i)=>{
    const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';label.append(box,' '+paper);get('group').append(label);inputs.push(box);
    const row=document.createElement('label'),select=document.createElement('select');row.append(paper,select);select.add(new Option('Select reviewer',''));q.reviewers.forEach(person=>select.add(new Option(person,person)));get('assignment').append(row);selects.push(select);
  });
  get('interactive').hidden=false;get('completion').hidden=!uncertain;
  get('interactive').addEventListener('change',render);render();
  const reference={
    'MR-01':['REFUTED_IN_SCOPE','Atlas, Birch and Cedar share only Imani and Jules. Three separate assignments cannot fit into those two places.'],
    'MR-02':['SUPPORTED_IN_SCOPE','Atlas can take Jules, Birch can take Imani, Cedar can take Noor and Delta can take Ravi. Each name occurs once and each pair is eligible.'],
    'MR-03':['NOT_IDENTIFIED_IN_SCOPE','Excluding Cedar and Noor leaves three papers with only two people. Confirming them permits Jules for Atlas, Imani for Birch, Noor for Cedar and Ravi for Delta. Both completions agree with the original register.']
  }[q.case];
  let first=null,latest=null,attempts=0;
  function markUnsubmitted() {
    if (!latest) return;
    latest = null;
    get('download').hidden = true;
    document.getElementById('feedback').textContent = 'Record the amended assessment to update the finding and its download.';
  }
  get('interactive').addEventListener('input', markUnsubmitted);
  get('interactive').addEventListener('change', markUnsubmitted);
  get('review').addEventListener('submit',event=>{
    event.preventDefault();const reason=get('reason').value.trim();if(!reason){get('feedback').textContent='Enter the evidence behind the finding.';return;}
    latest={finding:get('verdict').value,reason,exploration:state(),recorded_utc:new Date().toISOString()};
    first ??= latest;attempts++;
    get('feedback').textContent=(latest.finding===reference[0]?'The finding agrees with the reference. ':'The finding differs from the reference. ')+reference[1]+' The finding label was checked automatically. A reader assesses the written proof.';
    get('download').hidden=false;
  });
  get('download').addEventListener('click',()=>{
    if (!latest) return;
    const rec={glossary:q.glossary,case:q.case,protocol:'ACR Protocol v1.0.0',modules:q.modules,claim:q.claim,source_register:q,first_submission:first,latest_submission:latest,attempts,reference_finding:reference[0],reference_reason:reference[1],decision_owner:q.owner,appointments_authorized:null};
    const url=URL.createObjectURL(new Blob([JSON.stringify(rec,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=q.case.toLowerCase()+'-handoff.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
})();
