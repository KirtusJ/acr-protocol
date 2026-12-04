'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const q=JSON.parse(byId('parameters').textContent), model=window.alderInspection;
  const fmt=v=>(v/10).toFixed(1);
  const rowMap=new Map(q.rows.map(r=>[r.station,r]));
  const locations={axon:[[.365133,.345926],[.508333,.478519],[.651533,.611111]],detail:[[.142,.527496],[.5,.490370],[.858,.453244]]};
  let selected='M',view='axon',first=null,latest=null,attempts=0;
  const caption={axon:'Bridge deck and the transverse expansion joint.',detail:'Enlarged joint detail showing the three witness locations.'};
  function selectStation(id,moveFocus=false){
    selected=id;
    const r=rowMap.get(id),lower=r.opening_tenths_mm-r.allowance_tenths_mm,upper=r.opening_tenths_mm+r.allowance_tenths_mm;
    byId('station-title').textContent=r.location;
    byId('locator').textContent='Joint J-04  /  '+q.case;
    byId('value').textContent=fmt(r.opening_tenths_mm);
    byId('allow').textContent='± '+fmt(r.allowance_tenths_mm)+' mm';
    byId('bounds').textContent=fmt(lower)+'–'+fmt(upper)+' mm';
    byId('conf').textContent=r.configuration+(r.configuration!==q.required_configuration?' · review requires '+q.required_configuration:'');
    byId('row').textContent=r.row_id;
    // The visual scale spans 17–23 mm, with 20 mm at the midpoint.
    const scale=v=>(v-170)*100/60;
    byId('band').style.left=scale(lower)+'%';byId('band').style.width=(scale(upper)-scale(lower))+'%';byId('point').style.left=scale(r.opening_tenths_mm)+'%';
    document.querySelectorAll('[data-station]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.station===id)));
    document.querySelectorAll('tbody tr').forEach(tr=>tr.classList.toggle('inspected',tr.cells[0].textContent===r.row_id));
    if(moveFocus)byId('station-title').focus({preventScroll:true});
  }
  function showView(name){
    view=name;
    byId('plate').srcset='art/alder-'+name+'-low.webp 720w, art/alder-'+name+'-high.webp 2400w';
    byId('plate').src='art/alder-'+name+'-low.webp';
    byId('plate').alt=caption[name]+' Orange witness marks identify the west end, joint midlength and east end.';
    byId('drawing-caption').textContent=caption[name];
    document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
    byId('pins').querySelectorAll('button').forEach((b,i)=>{
      const [x,y]=locations[view][i];b.style.left=x*100+'%';b.style.top=y*100+'%';
    });
  }
  for(const [id,r] of rowMap){
    const b=document.createElement('button');b.type='button';b.dataset.station=id;b.setAttribute('aria-label','Inspect '+r.location.toLowerCase()+' on drawing');b.textContent=id;byId('pins').append(b);
  }
  document.querySelectorAll('[data-station]').forEach(b=>b.addEventListener('click',()=>selectStation(b.dataset.station)));
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
  for(const id of ['pins','views','stations','reading','form'])byId(id).hidden=false;
  document.querySelector('.fallback').hidden=true;
  showView(view);selectStation(selected);
  const answer=model.assess(q);
  const form=byId('form');
  function interpretation(){
    const rows=answer.decisive.map(id=>rowMap.get(id));
    if(answer.finding==='SUPPORTED_IN_SCOPE')return 'All three configuration B lower endpoints meet the minimum. The smallest is '+fmt(Math.min(...rows.map(r=>r.opening_tenths_mm-r.allowance_tenths_mm)))+' mm. Equality at the lower acceptance boundary is allowed.';
    const r=rows[0],lo=fmt(r.opening_tenths_mm-r.allowance_tenths_mm),hi=fmt(r.opening_tenths_mm+r.allowance_tenths_mm);
    if(r.configuration!==q.required_configuration)return r.row_id+' identifies configuration '+r.configuration+'. A qualifying midlength observation for configuration B, or evidence of equivalence, is missing.';
    if(answer.finding==='REFUTED_IN_SCOPE')return r.row_id+' spans '+lo+'–'+hi+' mm. Even the upper endpoint is below 20.0 mm, so this one station refutes the all-stations claim. The other stations do not cancel that result.';
    return r.row_id+' spans '+lo+'–'+hi+' mm. Its reading alone is above 20.0 mm, but the interval also includes values below it. The owner needs a resolved midlength comparison before accepting the all-stations claim.';
  }
  function markUnsubmitted() {
    if (!latest) return;
    latest = null;
    byId('feedback').hidden = true;
    document.getElementById('error').textContent = 'Record the amended assessment to update the finding and its download.';
  }
  form.addEventListener('input', markUnsubmitted);
  form.addEventListener('change', markUnsubmitted);
  form.addEventListener('submit',e=>{
    e.preventDefault();const data=new FormData(form),cited=data.getAll('cite');
    if(!cited.length||!byId('reason').value.trim()){
      byId('error').textContent='Select a station and enter the reasoning behind your finding.';return;
    }
    byId('error').textContent='';
    latest={finding:data.get('finding'),stations:cited,reason:byId('reason').value.trim(),recorded_utc:new Date().toISOString()};
    if(!first)first={...latest,stations:[...cited]};
    attempts++;
    byId('result').textContent=(latest.finding===answer.finding?'Your finding agrees with the reference assessment. ':'Your finding differs from the reference assessment. ')+({SUPPORTED_IN_SCOPE:'Supported within this inspection.',REFUTED_IN_SCOPE:'Refuted within this inspection.',UNRESOLVED:'The available evidence leaves the claim unresolved.'})[answer.finding];
    byId('explain').textContent=interpretation();
    const ids=answer.decisive.map(id=>rowMap.get(id).row_id);
    const covered=answer.finding==='REFUTED_IN_SCOPE'?answer.decisive.some(id=>cited.includes(id)):answer.decisive.every(id=>cited.includes(id));
    byId('citations').textContent=(covered?'The citation covers the decisive evidence. ':'Revisit the decisive evidence. ')+ids.join(', ')+'.';
    byId('feedback').hidden=false;byId('feedback').querySelector('h3').focus();
  });
  byId('export').addEventListener('click',()=>{
    if(!latest)return;
    const report={protocol:'ACR Protocol v1.0.0',discipline:q.discipline,modules:q.modules,case:q.case,claim:q.claim,
      evidence_cutoff:q.inspection_utc,requirement:q.requirement,required_configuration:q.required_configuration,rule:'Inclusive lower limit with the stipulated bilateral allowance; one admitted definite failure refutes the all-stations claim.',
      minimum_mm:q.minimum_tenths_mm/10,admitted_log:q.rows.map(r=>({...r,applicable:r.configuration===q.required_configuration})),first_submission:first,latest_submission:latest,attempts,reference_finding:answer.finding,
      reference_decisive_rows:answer.decisive.map(id=>rowMap.get(id).row_id),report_decision_owner:q.report_decision_owner,report_acceptance:null,service_authorization:null,
      conditions:'Guided practice using a synthetic case. First submission is first on this page load. The exercise supplies the owner. Written reasoning requires separate assessment.'};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=q.case.toLowerCase()+'-handoff.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
})();
