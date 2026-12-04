/* Public exercise policy and evidence locators. The producing engine and the
   verifier share this small, inspectable contract. Neither reads remote input. */
(function (root, factory) {
  const rules = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  else root.RelayRules = rules;
})(globalThis, function () {
  'use strict';
  const paths = {boot:'evidence/boots/index.json', react:'react/evidence.json', scenario:'case-records.json'};
  const parents = {Root:null, A:'Root', A1:'A', A2:'A', B:'Root', B1:'B', B2:'B'};
  const nodes = Object.keys(parents);
  const reporters = nodes.filter(n => n !== 'Root');
  const attempts = ['root-01','a-01','a1-01','a2-01','b-01','b1-01','b2-01','b2-02'];
  const actor = {Root:'Human principal',A:'Scarlett',A1:'Incident trace reader',A2:'Candidate editor',B:'Rodrick',B1:'Control reviewer',B2:'Candidate evidence reviewer'};
  const packet = (file, locator) => ({path:paths[file],locator});
  const scenario = (i) => packet('scenario','/records/'+i);
  const exhibit = (locator) => packet('react',locator);
  const boot = (id) => packet('boot','/attempts/'+attempts.indexOf(id));
  const states = {
    commission:['Commission and scope of the newsroom review','What decision is the desk authorized to investigate?','You are the human principal for a production-mode incident exercise. Commission the two named directors to test whether a reordered list keeps the correct story open. You retain every consequential decision. Neither a tip nor a director’s assurance supplies the underlying evidence.'],
    'root-boot':['The principal’s initial readiness check','Will you open the Root boot and onboarding record?','Before assigning work, identify the method, the source packet and the limits of your authority. The recorded host fixture supplies the guest evidence. Your choices here govern its use in this replay.'],
    'branch-a':['Investigation director and assigned readers','Will you inspect the three investigation boot attempts?','Scarlett reports to Root. A1 owns the incident replay and A2 owns the candidate change. The same onboarding contract applies at each position.'],
    'branch-b':['Audit director and assigned reviewers','Will you inspect the three audit boot attempts?','Rodrick reports to Root. B1 checks the incident controls, and B2 checks the candidate evidence. Inspect the outcome of each boot before relying on any leaf.'],
    'boot-exception':['The unsuccessful boot remains on the record','How should the group handle B2’s failed measurement check?','B2 cannot review a candidate while its boot is unresolved. A retry has its own attempt identifier. You may inspect it, challenge the proposed readiness claim, or close with the dependency on hold.'],
    'intake-calibration':['The whole group reconciles the intake register','Will you call the first scheduled calibration?','Both directors and all four leaves must inspect all seven positions against the same commission, hierarchy and admitted boot receipts. Root consolidates their read-backs.'],
    'intake-claim':['The principal’s cache explanation requires evidence','How should Scarlett and Rodrick handle the reported cache suspicion?','A refresh preceded one report. The timing gives the investigators a lead. Compare that account with the controlled local sequence before making a causal claim.'],
    baseline:['A production-mode reconstruction of the incident','Which observation would connect the wrong pane to the order change?','Open details on RN-41 and reprioritize RN-58. Read the identity of the selected story after the move. A plain refresh or an unopened list leaves an important part of the sequence untested.'],
    challenge:['The reviewer challenges the first green check','What would distinguish row position from story identity?','Rodrick asks whether the same test can challenge both implementations under exactly the same ordering changes. A check that keeps the list still passes on the original and gives no such distinction.'],
    'candidate-calibration':['The candidate evidence must identify the same build','Will you call the scheduled check before the candidate trial?','The proposed repair uses a persistent story ID for each React key. All six reports must name the same candidate before the group can test it.'],
    'candidate-exception':['One returned report refers to the earlier candidate','Which record should the principal permit the group to rely on?','B2 supplied row-position while the proposed change is story-key. The full-group read-back exposed the mismatch. Request a fresh read or place the case on hold.'],
    'candidate-recheck':['Fresh read-back before candidate admission','Will you reconvene the whole group after B2’s replacement report?','The replacement report repairs one stale reference. All six positions must read the shared register again and Root must reconcile their results.'],
    'candidate-test':['Testing the candidate against the adverse production sequence','Will you authorize the isolated candidate comparison?','Scarlett checks the display after the order changes. Rodrick reads the original and candidate outputs against the same expected story. No live service is changed by this trial.'],
    'closure-calibration':['The group reconciles the evidence for closure','Will you ask every participant for a final group check?','The group must agree on the roster, code under review, adverse controls and scope. Each director checks the return from the other branch before Root records the final status.'],
    disposition:['The human principal retains disposition authority','What should happen to the evidence packet?','You may hand the exercise packet to a deployment reviewer or close the investigation on hold. Both outcomes produce a verifiable receipt. A technical finding does not authorize a production deployment.'],
    closed:['The principal’s final receipt','What does this record establish?','Verify the exported receipt using the deposited source files. The record preserves your exercise decisions and the limits of the technical finding.']
  };
  const choices = {
    'commission-core':['Commission the Core-only investigation','root-boot'],
    'boot-root':['Inspect and admit the Root attempt','branch-a'],
    'boot-a':['Inspect Scarlett, A1 and A2 in parent-first order','branch-b'],
    'boot-b':['Inspect Rodrick, B1 and B2 in parent-first order','boot-exception'],
    'retry-b2':['Authorize the B2 retry in this replay','intake-calibration'],
    'calibrate-intake':['Call the intake calibration','intake-claim'],
    'check-claim':['Check my cache explanation against the local record','baseline'],
    reproduce:['Inspect the open-story reorder on the original build','challenge'],
    'challenge-identity':['Require the same identity check on the candidate','candidate-calibration'],
    'calibrate-candidate':['Call the pre-trial calibration','candidate-exception'],
    'refresh-candidate':['Request B2’s fresh candidate read-back','candidate-recheck'],
    'recheck-candidate':['Call the replacement group calibration','candidate-test'],
    'test-candidate':['Compare the repaired and original results','closure-calibration'],
    'calibrate-closure':['Call the closure calibration','disposition'],
    handoff:['Authorize the exercise evidence handoff','closed'],
    'close-held':['Close the exercise on hold','closed'],
    'accept-boot':['Ask whether B2 can proceed on the first receipt',null],
    'take-cache':['Propose accepting the cache explanation now',null],
    'static-only':['Try the unchanged-order control first',null],
    'accept-green':['Propose releasing on the first passing check',null],
    'accept-stale':['Ask whether the previous candidate report is sufficient',null],
    pause:['Pause decisions and retain the current checkpoint',null],
    resume:['Resume at the recorded checkpoint',null]
  };
  const options = {
    commission:['commission-core'], 'root-boot':['boot-root'], 'branch-a':['boot-a'], 'branch-b':['boot-b'],
    'boot-exception':['retry-b2','accept-boot','close-held'], 'intake-calibration':['calibrate-intake'],
    'intake-claim':['check-claim','take-cache'], baseline:['reproduce','static-only'], challenge:['challenge-identity','accept-green'],
    'candidate-calibration':['calibrate-candidate'], 'candidate-exception':['refresh-candidate','accept-stale','close-held'],
    'candidate-recheck':['recheck-candidate'], 'candidate-test':['test-candidate'], 'closure-calibration':['calibrate-closure'],
    disposition:['handoff','close-held'], closed:[]
  };
  function stable(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '['+value.map(stable).join(',')+']';
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
  }
  const same = (a,b) => stable(a)===stable(b);
  function validateCatalog(catalog) {
    if (!catalog || !same(Object.keys(catalog).sort(),Object.keys(paths).sort())) throw new Error('Expected the three deposited evidence sources.');
    for (const [key,path] of Object.entries(paths)) {
      const ref = catalog[key];
      if (!ref || !same(Object.keys(ref).sort(),['path','sha256']) || ref.path !== path || !/^[0-9a-f]{64}$/.test(ref.sha256)) throw new Error('Invalid source identity for '+key+'.');
    }
  }
  function event(node,type,result,summary,sources,details={}) {
    return {node,parent:parents[node],actor:actor[node],type,result,summary,sources,details};
  }
  function attemptsFor(ids) {
    return ids.flatMap(id => {
      const node=id.split('-')[0]==='root'?'Root':id.split('-')[0].toUpperCase();
      const failed=id==='b2-01', outcome=failed?'failed':'ready';
      const e=event(node,'boot',outcome,failed?'The loader measurement on B2’s first attempt failed its comparison.':'The recorded boot and measurement checks passed for '+node+'.',[boot(id)],{attempt:id});
      const onboard=event(node,'onboarding',failed?'blocked':'admitted',failed?'B2 has no work authority on this attempt.':'The exercise admits '+node+' under the common commission, with its recorded parent and bounded assignment.',[boot(id),scenario(1)],{attempt:id,contract:'RN-TREE',production_authority:false});
      return [e,onboard];
    });
  }
  function calibration(milestone,candidate,stale=false) {
    const refs=[scenario(1),scenario(3),packet('boot','/attempts')];
    if (candidate==='story-key') refs.push(scenario(4));
    if (milestone==='closure') refs.push(exhibit('/probes/candidate/move'));
    const seen=nodes.map(node=>({node,parent:parents[node],attempt:node==='B2'?'b2-02':node.toLowerCase()+'-01',candidate:stale&&node==='B2'?'row-position':candidate}));
    const result=stale?'blocked':'aligned';
    const reports=reporters.map(node=>event(node,'group-readback',result,stale?
      actor[node]+' found B2’s earlier candidate in the seven-position register.':
      actor[node]+' checked every position against the current roster, boot attempts and evidence reference.',
      refs,{milestone,expected_candidate:candidate,reviewed:seen,discrepancies:stale?['B2 candidate identity']:[]}));
    return [...reports,event('Root','calibration',result,stale?'Root records the divergent candidate identity and holds the trial.':'Root reconciles six whole-group read-backs for the '+milestone+' check.',refs,{milestone,reporters:[...reporters],expected_candidate:candidate})];
  }
  function remarks(action,stage) {
    switch(action) {
    case 'commission-core': return [
      event('Root','commission','opened','The principal names the permitted isolated trial, the two story identifiers, the reporting hierarchy and the limits of the exercise. Director work awaits boot and onboarding.',[scenario(0),scenario(1),scenario(6)])];
    case 'boot-root': return attemptsFor(['root-01']);
    case 'boot-a': return [...attemptsFor(['a-01','a1-01','a2-01']),event('A','commission-readback','bounded','Scarlett reads back the original work order. It permits investigation and an isolated candidate trial under the principal’s decisions.',[scenario(0)])];
    case 'boot-b': return [...attemptsFor(['b-01','b1-01','b2-01']),event('B','audit','blocked','Rodrick reads back both branches. A, A1, A2 and B1 are ready. B2’s failed attempt remains visible to the principal.',[packet('boot','/attempts'),scenario(1)])];
    case 'retry-b2': return [...attemptsFor(['b2-02']),event('B','audit','checked','Rodrick retains the failed B2 receipt and admits the successful successor under Parent B.',[boot('b2-01'),boot('b2-02')])];
    case 'calibrate-intake': return calibration('intake','row-position');
    case 'check-claim': return [
      event('A','hypothesis','provisional','Scarlett retains the cache tip as a possible explanation of the report and requests the controlled interaction.',[scenario(2)]),
      event('B','audit','bounded','Rodrick checks the principal’s tip against the local exhibit. Reconstructing the defect without a network request establishes a sufficient local mechanism for this fixture.',[scenario(2),exhibit('/probes/original/move')])];
    case 'reproduce': return [
      event('A1','observation','reproduced','RN-41 was open. When RN-58 overtook it, the original row-position build displayed RN-58 as open.',[exhibit('/probes/original/move')]),
      event('A','finding','provisional','Scarlett proposes that expanded state is attached to a list position. A stable key supplies a competing implementation to test.',[exhibit('/probes/original/move'),scenario(5)]),
      event('B1','adverse-check','checked','B1 reads the no-move result. An unchanged order leaves the original looking correct.',[exhibit('/probes/original/no_move')]),
      event('B','audit','bounded','Rodrick requires an open-story reorder on the candidate. Reproducing the original defect alone cannot establish a repair.',[exhibit('/probes/original/move'),scenario(5)])];
    case 'challenge-identity': return [
      event('A2','candidate','proposed','A2 prepares the story-key candidate under the same story records and priority change.',[scenario(4),exhibit('/probes/original/move')]),
      event('B','audit','bounded','Rodrick retains the original failing check and asks for its exact counterpart on the named candidate.',[scenario(5),exhibit('/probes/original/move')])];
    case 'calibrate-candidate': return calibration('before-trial','story-key',true);
    case 'refresh-candidate': return [
      event('B2','read-back','refreshed','B2 reads back the story-key candidate. The earlier row-position return remains in the disclosure register.',[scenario(4)],{supersedes:'row-position',candidate:'story-key'}),
      event('A','audit','bounded','Scarlett checks B2’s replacement against A2’s proposal and asks the principal to reconvene the group before testing.',[scenario(4),scenario(3)])];
    case 'recheck-candidate': return calibration('before-trial-recheck','story-key');
    case 'test-candidate': return [
      event('A','candidate-trial','passed','Under the same priority change, the candidate keeps RN-41 open.',[exhibit('/probes/candidate/move')]),
      event('B2','adverse-check','checked','B2 compares the expected and displayed story identifiers on the original and repaired builds.',[exhibit('/probes/original/move'),exhibit('/probes/candidate/move')]),
      event('B','audit','supported-in-scope','Rodrick reads back all eight candidate controls, including a repeated feed, a tied priority and an empty selection. The repair addresses the demonstrated identity error within the isolated test conditions.',[exhibit('/probes/candidate'),exhibit('/comparison')]),
      event('B1','comparison','bounded','The prescribed incident-first route exposed the mismatch in one probe and completed acceptance in five. The smoke-first route took three and seven. These counts establish the difference between two probe sequences. Neither route measured elapsed time or agent productivity.',[exhibit('/comparison'),scenario(5)])];
    case 'calibrate-closure': return calibration('closure','story-key');
    case 'accept-boot': return [event('B','challenge','refused','Rodrick declines the proposed readiness finding. B2’s recorded attempt failed.',[boot('b2-01')])];
    case 'take-cache': return [event('A','challenge','refused','Scarlett requests evidence for the principal’s cache attribution. The reported refresh supplies timing only.',[scenario(2)])];
    case 'static-only': return [event('B1','control','inconclusive','The unchanged-order control passes on the original. The commissioned comparison still requires a reorder with the story open.',[exhibit('/probes/original/no_move')])];
    case 'accept-green': return [event('B','challenge','refused','Rodrick declines release on a passing control that did not distinguish the original from the candidate. The principal has granted no production authority.',[exhibit('/probes/original/no_move'),scenario(6)])];
    case 'accept-stale': return [event('B','challenge','refused','Rodrick declines to admit the earlier candidate report. The group must recheck the current candidate.',[scenario(4)])];
    case 'pause': return [event('Root','checkpoint','paused','The principal pauses the exercise. No dependent decision can advance until the same checkpoint resumes.',[scenario(6)],{checkpoint:stage})];
    case 'resume': return [event('Root','checkpoint','resumed','The principal resumes the recorded checkpoint with the same disclosures and outstanding dependencies.',[scenario(6)],{checkpoint:stage})];
    case 'close-held': return [event('Root','disposition','held',stage==='disposition'?'The principal retains the verified evidence packet on hold. No handoff or deployment is authorized.':'The principal closes on hold with an unresolved dependency. The receipt retains the recorded failure and the outstanding checkpoint.',[scenario(6)],{checkpoint:stage,handoff:false,deployment:false})];
    case 'handoff': return [event('Root','disposition','exercise-handoff','The principal authorizes the evidence packet for a subsequent deployment review within the exercise.',[scenario(0),scenario(6)],{checkpoint:stage,handoff:true,deployment:false})];
    default:throw new Error('Unrecognized principal decision.');
    }
  }
  function allowed(stage,paused) {
    if (paused) return ['resume'];
    if (stage==='closed') return [];
    return [...options[stage],...(stage==='commission'?[]:['pause'])];
  }
  const decision = (stage,id) => event('Root','principal-decision','recorded',choices[id][0],[scenario(6)],{stage,choice:id});
  return {paths,parents,nodes,reporters,attempts,states,choices,options,stable,same,validateCatalog,remarks,allowed,decision};
});
