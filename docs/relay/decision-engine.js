(function(root,factory) {
  if(typeof module!=='undefined' && module.exports) module.exports=factory(require('./case-rules.js'),require('./receipt-validator.js'));
  else root.RelayCase=factory(root.RelayRules,root.RelayVerify);
})(globalThis,function(rules,verifier) {
  'use strict';
  const copy=value=>JSON.parse(JSON.stringify(value));
  function start(catalog) {
    rules.validateCatalog(catalog);
    const bytes=new Uint8Array(16);
    const crypto=globalThis.crypto||(typeof require==='function'?require('node:crypto').webcrypto:null);
    crypto.getRandomValues(bytes);
    return {format:verifier.format,case:'relay-newswire',modules:['Scarlett Core'],
      principal:'human-reader',autopilot:false,boundary:verifier.boundary,
      session:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''),
      sources:copy(catalog),events:[],disposition:null};
  }
  function view(receipt) {
    const state=verifier.inspect(receipt,receipt.sources);
    const [title,question,context]=rules.states[state.stage];
    return {...state,title,question,context,
      choices:rules.allowed(state.stage,state.paused).map(id=>({id,label:rules.choices[id][0]})),
      events:copy(receipt.events)};
  }
  function decide(receipt,id,catalog) {
    const st=verifier.inspect(receipt,catalog);
    if(!rules.allowed(st.stage,st.paused).includes(id) || Object.hasOwn(receipt,'sha256')) throw new Error('This decision is unavailable at the current checkpoint.');
    const next=copy(receipt);
    const observations=[rules.decision(st.stage,id),...rules.remarks(id,st.stage)];
    for(const event of observations) next.events.push({sequence:next.events.length+1,...copy(event)});
    if(id==='handoff'||id==='close-held') next.disposition={decision:id==='handoff'?'exercise-handoff':'held',at:st.stage,finding:st.stage==='disposition'?'supported-in-scope':'unresolved',production_deployment:false};
    verifier.inspect(next,catalog);
    return next;
  }
  async function seal(receipt,catalog) {
    const st=verifier.inspect(receipt,catalog);
    if(!st.closed) throw new Error('Only a closed case may receive a final receipt.');
    if('sha256' in receipt) {
      const result=await verifier.verify(receipt,catalog);
      if(!result.ok) throw new Error(result.errors[0]);
      return copy(receipt);
    }
    const out=copy(receipt);out.sha256=await verifier.sha256(rules.stable(receipt));
    return out;
  }
  return {start,view,decide,seal};
});
