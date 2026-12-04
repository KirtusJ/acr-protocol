'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const assignment = '__CASE__';
  const admittedReference = '__REFERENCE__';
  let sequence = 0;
  let observed = null;
  const status = $('status');

  function readyToSave() {
    $('save').disabled = !(observed && $('finding').value && $('reason').value.trim());
    $('paper-finding').textContent = 'Reviewer’s finding: ' + ($('finding').selectedIndex > 0 ? $('finding').selectedOptions[0].text : '');
    $('paper-reason').textContent = 'Reasoning and limits: ' + $('reason').value;
  }
  function reset() {
    sequence++;
    observed = null;
    $('values').replaceChildren();
    $('result').hidden = $('assessment').hidden = true;
    $('manual').hidden = false;
    $('finding').value = $('reason').value = '';
    status.textContent = '';
    readyToSave();
    $('calculate').disabled = !($('enclosure').files.length && $('reference').files.length);
  }
  async function digest(bytes) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('');
  }
  function field(name, value, hex = false) {
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = name; detail.textContent = value;
    if (hex) detail.className = 'hex';
    $('values').append(term,detail);
  }
  if (!window.crypto?.subtle || !window.File?.prototype.arrayBuffer) {
    status.textContent = 'The local calculation is unavailable in this browser. Use the PowerShell procedure below and the printable fields.';
    return;
  }
  $('controls').hidden = false;
  $('enclosure').addEventListener('change',reset);
  $('reference').addEventListener('change',reset);
  $('finding').addEventListener('change',readyToSave);
  $('reason').addEventListener('input',readyToSave);

  $('calculate').addEventListener('click', async () => {
    const token = ++sequence;
    const enclosure = $('enclosure').files[0], reference = $('reference').files[0];
    if (!enclosure || !reference) return;
    $('calculate').disabled = true;
    status.textContent = 'Reading the two selected files…';
    try {
      const referenceBytes = await reference.arrayBuffer();
      const fingerprint = await digest(referenceBytes);
      if (fingerprint !== admittedReference) throw new Error('The selected reference bytes differ from the record supplied for this packet. Select its reference.json and compare again.');
      const record = JSON.parse(new TextDecoder().decode(referenceBytes));
      const selected = await enclosure.arrayBuffer();
      const calculated = await digest(selected);
      if (token !== sequence) return;
      observed = {enclosure_name:enclosure.name, enclosure_bytes:selected.byteLength, algorithm:record.algorithm,
        observed_sha256:calculated, reference_filename:reference.name, reference_file_sha256:fingerprint,
        expected_sha256:record.expected_sha256, reference_id:record.record_id, source:record.source,
        provenance:record.provenance, values_agree:calculated===record.expected_sha256, evidence_cutoff:record.evidence_cutoff};
      field('Selected enclosure',enclosure.name+' · '+selected.byteLength+' bytes');
      field('Observed SHA-256',calculated,true);field('Reference SHA-256',record.expected_sha256,true);
      field('Selected reference',reference.name+' · '+record.record_id+' · '+record.source);
      field('Custody stated in the packet',record.provenance);
      field('Comparison of the full values',observed.values_agree ? 'Agree' : 'Differ');
      $('result').hidden = $('assessment').hidden = false;
      $('manual').hidden = true;
      status.textContent = 'Comparison recorded for the selected files.';
    } catch (error) {
      if (token !== sequence) return;
      status.textContent = error.message;
      $('calculate').disabled = false;
    }
  });
  $('save').addEventListener('click', () => {
    if (!observed || !$('finding').value || !$('reason').value.trim()) return;
    const result = {protocol:'ACR Protocol v1.0.0',case:assignment,deposit:'NQ-17',
      measurement:observed,finding:$('finding').value,reasoning_and_limits:$('reason').value.trim(),
      recorded_utc:new Date().toISOString(),decision_owner:'Deposit editor',release_decision:null,
      conditions:'Offline practice worksheet. The enclosure is the file selected by the reader. The reference bytes match the record specified for this worksheet. Custody is stipulated by the exercise. The response is unscored and this export does not establish first exposure or original delivery.'};
    const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=assignment.toLowerCase()+'-local-assessment.json';
    document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
})();
