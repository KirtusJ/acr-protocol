'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const source = JSON.parse(byId('case-record').textContent);
  const missing = source.rows.reduce((a,r)=>a+r.unknown,0);
  const hasUnknown = missing > 0;
  let first=null, latest=null, attempts=0;
  const monthly = (period, basis, add) => {
    const rows=source.rows.filter(r=>r.period===period);
    const onTime = r => r.on_time+(r.unknown ? add : 0);
    if(basis==='pooled')return [100*rows.reduce((v,r)=>v+onTime(r),0),rows.reduce((v,r)=>v+r.eligible,0)];
    const [a,b]=rows;
    return [source.weights_percent[a.stratum]*onTime(a)*b.eligible+source.weights_percent[b.stratum]*onTime(b)*a.eligible,a.eligible*b.eligible];
  };
  const compare = (basis,add) => {
    const [an,ad]=monthly('April',basis,0),[mn,md]=monthly('May',basis,add);
    const num=mn*ad-an*md,den=md*ad;
    return {april:an/ad,may:mn/md,points:num/den,meets:num>=source.threshold_pp*den};
  };
  const signed = v => (v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(1);
  const originalLow = compare('fixed',0),originalHigh=compare('fixed',missing);
  const reference = originalLow.meets?'SUPPORTED_IN_SCOPE':originalHigh.meets?'NOT_IDENTIFIED_IN_SCOPE':'REFUTED_IN_SCOPE';
  const explanation = {
    'LS-01':'At the agreed mix, April is 74% and May is 81%. Both strata improved while the actual intake shifted toward complex work.',
    'LS-02':'The fixed-mix comparison falls from 74% to 70%. The higher pooled rate reflects a shift toward routine work.',
    'LS-03':'At the agreed mix, the admissible gain runs from one to seven percentage points. Nine unknown requests on time give a 4.6-point gain and ten give five. Both outcomes fit the register.',
    'LS-04':'At the agreed mix, May reaches 79% against April’s 74%. Exactly five percentage points meets the inclusive threshold.'
  }[source.case];
  function selection(){
    const basis=document.querySelector('[name=basis]:checked').value;
    const assumption=hasUnknown?document.querySelector('[name=missing]:checked').value:null;
    const field=byId('unknown-count');
    const add=!hasUnknown||assumption==='lower'?0:assumption==='upper'?missing:field.valueAsNumber;
    if(!Number.isInteger(add)||add<0||add>missing)return null;
    const data=compare(basis,add);
    return {basis,assumption,assumed_on_time_among_unknown:hasUnknown?add:null,april_rate_pct:data.april,may_rate_pct:data.may,change_pp:data.points,meets_five_pp_in_selected_view:data.meets};
  }
  function show(){
    const s=selection();
    if(!s){
      byId('view-title').textContent='Assumption needs a whole count';
      byId('difference').textContent='—';
      byId('comparison-status').textContent='Enter a whole number from zero to '+missing+'.';
      byId('composition').textContent='';return;
    }
    byId('view-title').textContent=s.basis==='fixed'?'May less April · agreed mix':'May less April · actual intake';
    byId('difference').textContent=signed(s.change_pp)+' pp';
    const month='April '+s.april_rate_pct.toFixed(1)+'% · May '+s.may_rate_pct.toFixed(1)+'%. ';
    const interpretation=s.basis==='fixed'?(s.meets_five_pp_in_selected_view?'The selected comparison meets the threshold.':'The selected comparison falls short of the threshold.'):'This is the pooled comparison. The commission uses the agreed mix.';
    byId('comparison-status').textContent=month+interpretation;
    byId('composition').textContent=hasUnknown?s.assumed_on_time_among_unknown+' of '+missing+' unknown complex requests assumed on time. The original record still leaves all '+missing+' outcomes unknown.':s.basis==='fixed'?'Both months use 60 routine and 40 complex requests per hundred.':'Each month uses its own observed proportion of routine and complex requests.';
  }
  const tableRegion = document.querySelector('.table-scroll');
  const scrollHint = document.createElement('p');
  scrollHint.id = 'source-table-help';
  scrollHint.hidden = true;
  scrollHint.textContent = 'More source columns are available. Scroll the table horizontally to read every count.';
  tableRegion.before(scrollHint);
  function updateTableHint() {
    scrollHint.hidden = tableRegion.scrollWidth <= tableRegion.clientWidth;
    if (scrollHint.hidden) tableRegion.removeAttribute('aria-describedby');
    else tableRegion.setAttribute('aria-describedby', scrollHint.id);
  }
  updateTableHint();
  if (window.ResizeObserver) new ResizeObserver(updateTableHint).observe(tableRegion);
  else window.addEventListener('resize', updateTableHint);
  if (document.fonts) document.fonts.ready.then(updateTableHint);
  byId('explore').hidden=false;byId('review').hidden=false;
  document.querySelectorAll('[name=basis],[name=missing]').forEach(r=>r.addEventListener('change',()=>{
    if(hasUnknown && r.name==='missing' && r.value!=='custom')byId('unknown-count').value=r.value==='upper'?missing:0;
    show();
  }));
  if(hasUnknown)byId('unknown-count').addEventListener('input',()=>{
    document.querySelector('[name=missing][value=custom]').checked=true;show();
  });
  show();
  function markUnsubmitted() {
    if (!latest) return;
    latest = null;
    byId('save-review').hidden = true;
    document.getElementById('feedback').textContent = 'Record the amended assessment to update the finding and its download.';
  }
  byId('review').addEventListener('input', markUnsubmitted);
  byId('review').addEventListener('change', markUnsubmitted);
  byId('explore').addEventListener('input', markUnsubmitted);
  byId('explore').addEventListener('change', markUnsubmitted);
  byId('review').addEventListener('submit',event=>{
    event.preventDefault();const rows=[...document.querySelectorAll('[name=evidence]:checked')].map(x=>x.value),reason=byId('reason').value.trim(),s=selection();
    if(!s){byId('feedback').textContent='Correct the assumed count before recording this comparison.';return;}
    if(!rows.length||!reason){byId('feedback').textContent='Select at least one source row and explain the finding.';return;}
    latest={finding:byId('finding').value,cited_rows:rows,reason,exploration:s,recorded_utc:new Date().toISOString()};first ??= latest;attempts++;
    byId('feedback').textContent=(latest.finding===reference?'The finding agrees with the reference. ':'The finding differs from the reference. ')+explanation+' Only the finding label was checked automatically. A reader assesses the citations and reasoning.';
    byId('save-review').hidden=false;
  });
  byId('save-review').addEventListener('click',()=>{
    if(!latest)return;
    const handoff={case:source.case,protocol:'ACR Protocol v1.0.0',claim:source.claim,modules:source.modules,source_record:source,first_submission:first,latest_submission:latest,attempts,reference_finding:reference,fixed_mix_change_bounds_pp:[originalLow.points,originalHigh.points],decision_owner:source.owner,publication_decision:null,operational_decision:null};
    const url=URL.createObjectURL(new Blob([JSON.stringify(handoff,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=source.case.toLowerCase()+'-handoff.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
})();
