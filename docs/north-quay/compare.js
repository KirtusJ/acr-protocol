'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const lab = byId('lab');
  const code = lab.dataset.case;
  const expectedRecord = code === 'NQ-03' ? 'NOTE-17' : 'DR-17';
  const cutoff = '2026-12-03T09:00:00Z';
  const button = byId('calculate');
  const form = byId('finding-form');
  let measurement = null;
  let first = null, latest = null, attempts = 0;

  async function bytes(path) {
    const response = await fetch(path, {cache:'no-cache'});
    if (!response.ok) throw new Error('The assigned file could not be read.');
    return response.arrayBuffer();
  }
  async function digest(input) {
    const result = await crypto.subtle.digest('SHA-256', input);
    return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2,'0')).join('');
  }
  function describe(term, value, list) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = value;
    list.append(dt, dd);
  }
  lab.hidden = false;
  if (!window.crypto?.subtle) {
    button.disabled = true;
    byId('measurement').textContent = 'This browser cannot calculate SHA-256 here. Download the packet and use a local SHA-256 tool to complete the comparison.';
    return;
  }
  button.addEventListener('click', async () => {
    button.disabled = true;
    const output = byId('measurement');
    output.textContent = 'Reading the assigned enclosure and reference record…';
    try {
      const [enclosure, recordBytes] = await Promise.all([bytes('received-copy.bin'), bytes('reference.json')]);
      const r = JSON.parse(new TextDecoder().decode(recordBytes));
      if (r.algorithm !== 'SHA-256' || !/^[0-9a-f]{64}$/.test(r.expected_sha256) ||
          r.deposit !== 'NQ-17' || r.record_id !== expectedRecord || r.evidence_cutoff !== cutoff) {
        throw new Error('The reference does not identify the assigned comparison.');
      }
      const [observed, referenceFile] = await Promise.all([digest(enclosure), digest(recordBytes)]);
      if (referenceFile !== lab.dataset.referenceSha256) {
        throw new Error('The retrieved reference differs from the record issued with this case.');
      }
      measurement = {case_id:code, deposit:r.deposit, evidence_cutoff:r.evidence_cutoff, received_file:'received-copy.bin',
        received_bytes:enclosure.byteLength, algorithm:r.algorithm, observed_sha256:observed,
        expected_sha256:r.expected_sha256, reference_record:r.record_id, reference_source:r.source,
        provenance:r.provenance, reference_file_sha256:referenceFile, values_agree:observed===r.expected_sha256};
      const values = document.createElement('dl');
      values.className = 'source observed';
      describe('Received file length', measurement.received_bytes+' bytes', values);
      describe('Calculated SHA-256', observed, values);
      describe('Comparison with '+r.record_id, measurement.values_agree ? 'Full digests agree.' : 'Full digests differ.', values);
      output.replaceChildren(values);
      button.hidden = true;
      form.hidden = false;
      form.querySelector('input').focus();
    } catch (error) {
      output.textContent = error.message+' No comparison was recorded. Retry or use the downloadable packet.';
      button.disabled = false;
    }
  });
  const pending = document.createElement('p');
  pending.setAttribute('role', 'status');
  form.after(pending);
  function markUnsubmitted() {
    if (!latest) return;
    latest = null;
    byId('handoff').hidden = true;
    pending.textContent = 'Record the amended assessment to update the finding and its download.';
  }
  form.addEventListener('input', markUnsubmitted);
  form.addEventListener('change', markUnsubmitted);
  const rationale = byId('reason');
  rationale.addEventListener('input',()=>rationale.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!measurement) return;
    if (!rationale.value.trim()) {
      rationale.setCustomValidity('Enter your reasoning before recording the finding.');
      rationale.reportValidity();
      return;
    }
    const finding = new FormData(form).get('finding');
    const referenceFinding = expectedRecord === 'NOTE-17' ? 'UNRESOLVED' :
      measurement.values_agree ? 'SUPPORTED_IN_SCOPE' : 'REFUTED_IN_SCOPE';
    pending.textContent = '';
    latest = {finding, reason:rationale.value.trim(),submitted_utc:new Date().toISOString()};
    if (!first) first = {...latest};
    attempts++;
    const meaning = expectedRecord === 'NOTE-17'
      ? (measurement.values_agree ? 'The full digest agrees with the sender’s reference. ' : 'The full digest differs from the sender’s reference. ')+'The publisher-controlled record is unavailable, so agreement with that record remains unresolved.'
      : measurement.values_agree
        ? 'The full digest agrees with the admitted publisher record for NQ-17. The changed filename does not change the bytes being compared.'
        : 'The full digest differs from the admitted publisher record for NQ-17. That refutes the stated match. The mismatch alone cannot identify its cause.';
    byId('feedback').textContent = (finding===referenceFinding ? 'Your finding matches the reference assessment. ' : 'Your finding differs from the reference assessment. ')+meaning;
    byId('handoff').hidden = false;
    byId('handoff').querySelector('h3').focus();
  });
  byId('export').addEventListener('click', () => {
    if (!latest) return;
    const report = {protocol:'ACR Protocol v1.0.0',discipline:'Cryptography',modules:['Scarlett Core','Scarlett Cryptography'],
      claim:byId('claim').textContent,measurement,first_submission:first,latest_submission:latest,attempts,
      decision_owner:'Deposit editor',release_decision:null,conditions:'Guided fictional case. The browser computed the observed digest from the assigned file retrieved during this session. Reference custody is stipulated by the packet. First submission means the first recorded on this page load. The packet supplies the decision owner. This export cannot establish who received which materials or whether the reviewer had previously seen the key. Reasoning requires human assessment.'};
    const href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=href;a.download=code.toLowerCase()+'-comparison.json';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(href),10000);
  });
})();
