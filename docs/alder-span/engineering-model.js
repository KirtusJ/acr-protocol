'use strict';
(() => {
  function station(row, record) {
    if (!row || row.configuration !== record.required_configuration) return 'unavailable';
    const value=row.opening_tenths_mm, allowance=row.allowance_tenths_mm;
    if (!Number.isInteger(value) || !Number.isInteger(allowance) || allowance<0) return 'unavailable';
    if (value-allowance >= record.minimum_tenths_mm) return 'meets';
    if (value+allowance < record.minimum_tenths_mm) return 'below';
    return 'boundary';
  }
  function assess(record) {
    const statuses=record.required_stations.map(id=>{
      const matches=record.rows.filter(r=>r.station===id);
      return {id,status:station(matches.length===1 ? matches[0] : null,record)};
    });
    const adverse=statuses.filter(s=>s.status==='below');
    if (adverse.length) return {finding:'REFUTED_IN_SCOPE',decisive:adverse.map(s=>s.id),statuses};
    const open=statuses.filter(s=>s.status!=='meets');
    if (open.length) return {finding:'UNRESOLVED',decisive:open.map(s=>s.id),statuses};
    return {finding:'SUPPORTED_IN_SCOPE',decisive:record.required_stations.slice(),statuses};
  }
  if (typeof module!=='undefined' && module.exports) module.exports={station,assess};
  else window.alderInspection={station,assess};
})();
