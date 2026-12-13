// Preserve full source rows. A tie for maximum keeps the earliest measurement.
export const rules = {
  raw: 'File order', first: 'Keep first', last: 'Keep last', peak: 'Keep peak',
  safe: 'Keep conflicts'
};

export function compare(rows, rule, limit = null) {
  if (!Object.hasOwn(rules,rule)) throw Error('Unknown rule');
  if (limit !== null && !Number.isFinite(limit)) throw Error('Choose a finite threshold');
  const groups = new Map();
  for (const s of rows) {
    if (!groups.has(s.time)) groups.set(s.time,[]);
    groups.get(s.time).push(s);
  }
  const byRow = new Map();
  const output = [];
  let different=0, atRisk=0, before=0, after=0;
  const above = s => limit !== null && s.value !== null && s.value >= limit;
  for (const group of groups.values()) {
    const first=group[0], last=group.at(-1);
    const conflict = group.some(s=>s.value!==first.value);
    const all = rule==='raw' || (rule==='safe' && conflict);
    const peak = group.reduce((best,s)=>s.value!==null &&
      (best.value===null || s.value>best.value) ? s : best);
    const winner=rule==='last'?last:rule==='peak'?peak:first;
    for (const s of group) {
      const keep=all || s===winner;
      if (keep) output.push(s);
      if (!keep && s.value!==winner.value) different++;
      if (above(s)) {before++; if (keep) after++; else atRisk++}
      byRow.set(s.row,{keep, peer:keep?s.row:winner.row, groupSize:group.length,
        conflict, above:limit===null?null:above(s)});
    }
  }
  if (rule!=='raw') output.sort((a,b)=>a.time-b.time);
  return {output:rule==='raw'?rows:output, byRow, summary:{
    rule, limit, removed:rows.length-output.length, different,
    before:limit===null?null:before, after:limit===null?null:after,
    alertsLost:limit===null?null:atRisk
  }};
}

// Only validated timestamps, finite measurements and controlled labels are exported.
export function ledger(rows,view) {
  const {rule,limit}=view.summary;
  const lines=['line,timestamp,value,group_size,conflict,rule,decision,retained_line,threshold,at_or_above'];
  for (const s of rows) {
    const d=view.byRow.get(s.row);
    lines.push([s.row,s.label,s.value,d.groupSize,d.conflict,rule,d.keep?'keep':'drop',
      d.peer,limit,d.above].join(','));
  }
  return lines.join('\r\n')+'\r\n';
}
