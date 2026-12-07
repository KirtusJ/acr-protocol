'use strict';
(() => {
  const get=id=>document.getElementById(id);
  const q=JSON.parse(get('case-record').textContent);
  const routeKey=r=>r.desk+'-'+r.mode;
  const trialStart=instant(q.trial_start), cutoff=instant(q.cutoff);
  function instant(text){
    if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) return null;
    const millis = Date.parse(text);
    if (!Number.isFinite(millis)) return null;
    // Date.parse retains three fractional digits. The rest break ties within a millisecond.
    const fraction = text.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/i);
    const remainder = fraction ? fraction[1].slice(3).replace(/0+$/, '') : '';
    return {millis, remainder};
  }
  function atOrBefore(a, b){
    return a.millis < b.millis || (a.millis === b.millis && a.remainder <= b.remainder);
  }
  function inWindow(text){
    const time=instant(text);
    return time && trialStart && cutoff && atOrBefore(trialStart,time) && atOrBefore(time,cutoff);
  }
  function utcLabel(text){
    const time=instant(text);
    return time ? new Date(time.millis).toISOString().slice(11,16)+' UTC' : 'Time unavailable';
  }
  function firstEvidence(route){
    return q.observations.filter(o=>o.desk===route.desk && o.mode===route.mode && o.stage==='first' && o.specimen_id===route.first_specimen_id && o.trial===q.trial && o.configuration===q.configuration && inWindow(o.inspected_at));
  }
  const coverage=q.required_routes.map(route=>{
    const rows=firstEvidence(route);
    const addresses=new Set(rows.map(o=>o.observed_address));
    let status='missing';
    if(addresses.size>1)status='conflicting';
    else if(rows.length)status=rows[0].observed_address===q.expected_address?'conforming':'nonconforming';
    return {route:routeKey(route),specimen:route.first_specimen_id,evidence_ids:rows.map(o=>o.evidence_id),status};
  });
  const covered=coverage.filter(s=>s.evidence_ids.length).length;
  const failed=coverage.filter(s=>s.status==='nonconforming');
  const reference=failed.length?'REFUTED_IN_SCOPE':coverage.every(s=>s.status==='conforming')?'SUPPORTED_IN_SCOPE':'UNRESOLVED';
  let selected='South-fallback',first=null,latest=null,attempts=0;
  function node(type,text,cl){
    const e=document.createElement(type);e.textContent=text;if(cl)e.className=cl;return e;
  }
  function specimen(title,rows,stage){
    const box=node('article','','spec'+(rows.length?'':' missing'));
    box.append(node('h4',title));
    if(!rows.length){
      box.append(node('p',stage==='first'?'The log contains no qualifying observation for this first specimen.':'The log contains no reprint observation for this route.','stage'));
      return box;
    }
    const bySpecimen=new Map();
    rows.forEach(o=>{
      if(!bySpecimen.has(o.specimen_id))bySpecimen.set(o.specimen_id,[]);
      bySpecimen.get(o.specimen_id).push(o);
    });
    for(const [id,observations] of bySpecimen){
      box.append(node('p','Observed return address','stage'),node('p',[...new Set(observations.map(o=>o.observed_address))].join(' / '),'address'),node('p','Specimen '+id,'spec-id'));
      box.append(node('p',observations.map(o=>o.evidence_id+' · '+o.inspector+' · '+utcLabel(o.inspected_at)).join(' / '),'inspectors'));
    }
    return box;
  }
  function selectRoute(id){
    if (selected !== id) markUnsubmitted();
    selected=id;
    const route=q.required_routes.find(r=>routeKey(r)===id);
    const data=q.observations.filter(o=>o.desk===route.desk && o.mode===route.mode);
    const title=route.desk+' desk · '+(route.mode==='connected'?'Connected':'Fallback');
    const firstRows=firstEvidence(route);
    const reprints=data.filter(o=>o.stage==='manual_reprint');
    document.querySelectorAll('[data-route]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.route===id)));
    get('route-title').textContent=title;
    get('pair').replaceChildren(specimen('First print',firstRows,'first'),specimen('Manual reprint',reprints,'manual_reprint'));
    get('coverage').textContent='First-print coverage · '+covered+' of '+q.required_routes.length+' routes';
    get('route-announcement').textContent=title+'. '+firstRows.length+' first-print observations and '+reprints.length+' manual reprint observations.';
    [...document.querySelectorAll('#source-log tbody tr')].forEach((r,i)=>r.classList.toggle('active',data.includes(q.observations[i])));
  }
  for(const b of document.querySelectorAll('[data-route]'))b.addEventListener('click',()=>selectRoute(b.dataset.route));
  get('routes').hidden=false;get('specimens').hidden=false;get('form').hidden=false;selectRoute(selected);
  const explanations={
    'FD-01':'All four prescribed first specimens carry 18 Willow Lane. The result supports the automated output in this trial. No field recurrence study or signed disposition is included.',
    'FD-02':'FD-02-E04 records 81 Willow Lane on the South fallback first print. The later 18 Willow Lane in FD-02-E05 corrects the label. It cannot change the address observed on the first print.',
    'FD-03':'FD-03-E04 establishes the correct address on a manual reprint. The register leaves the South fallback first print unobserved. Recover the original inspection record, or define the scope of a new trial.',
    'FD-04':'FD-04-E03 and FD-04-E04 both refer to the same South connected first specimen. Four observation rows therefore cover three distinct routes. The missing South fallback observation leaves the claim unresolved.'
  };
  function markUnsubmitted() {
    if (!latest) return;
    latest = null;
    get('receipt').hidden = true;
    document.getElementById('feedback').textContent = 'Record the amended assessment to update the finding and its download.';
  }
  get('form').addEventListener('input', markUnsubmitted);
  get('form').addEventListener('change', markUnsubmitted);
  get('form').addEventListener('submit',event=>{
    event.preventDefault();
    const evidence=[...document.querySelectorAll('[name=evidence]:checked')].map(box=>box.value);
    const reason=get('reason').value.trim();
    if(!evidence.length || !reason){get('feedback').textContent='Select at least one observation and explain the scope of your finding.';return;}
    latest={finding:get('finding').value,evidence_ids:evidence,reason,route_last_inspected:selected,recorded_utc:new Date().toISOString()};
    if(!first)first=latest;
    attempts++;
    const judgment=latest.finding===reference?'Your finding agrees with the reference. ':'Your finding differs from the reference. ';
    get('feedback').textContent=judgment+explanations[q.case]+' The automatic check compares the finding label. A reader assesses the citations, reasoning and proposed handoff.';
    get('receipt').hidden=false;
  });
  get('save-review').addEventListener('click',()=>{
    if(!latest)return;
    const handoff={case:q.case,protocol:'ACR Protocol v1.0.0',modules:q.modules,claim:q.claim,evidence_cutoff:q.cutoff,source_record:q,first_submission:first,latest_submission:latest,attempts,route_coverage:coverage,reference_finding:reference,reference_reason:explanations[q.case],decision_owner:q.owner,exception_closure:null,containment_retirement:null,release_authorization:null};
    const url=URL.createObjectURL(new Blob([JSON.stringify(handoff,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=q.case.toLowerCase()+'-handoff.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
})();
