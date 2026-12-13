// Preserve the file's order. A timestamp is a claim made by the device.
const stamp = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d{1,3})?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

function cells(line, row) {
  // Single-line RFC-style fields with doubled quotes. Reject partial records.
  const fields = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
  for (;;) {
    const match = field.exec(line);
    if (!match) throw Error('Invalid quoting at line ' + row);
    fields.push((match[1] ?? match[2]).replaceAll('""','"').trim());
    if (fields.length > 128) throw Error('Limit the file to 128 columns.');
    if (!match[3]) return fields;
  }
}

export function parse(text, timeKey='timestamp', valueKey='value', first=2) {
  if (text.length > 8 * 1024 ** 2) throw Error('Choose a CSV up to 8 MiB.');
  const lines = text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  if (lines.length < 2 || lines.length > 100001) throw Error('Include a header and 1 to 100,000 readings.');
  const header = cells(lines[0],1);
  const ti = header.indexOf(timeKey), vi = header.indexOf(valueKey);
  if (ti < 0 || vi < 0 || ti === vi || new Set(header).size !== header.length)
    throw Error('Use unique column names including timestamp and value, or specify the two headers.');
  let zoned;
  return lines.slice(1).map((line,i) => {
    const row = first + i, cols = cells(line,row);
    if (cols.length !== header.length) throw Error('Unexpected column count at line ' + row);
    const label = cols[ti], raw = cols[vi], m = stamp.exec(label);
    if (!m || new Date(m[1]+'T00:00:00Z').toISOString().slice(0,10) !== m[1])
      throw Error('Invalid date at line ' + row + '. Use YYYY-MM-DD HH:MM:SS.');
    zoned ??= !!m[6];
    if (zoned !== !!m[6]) throw Error('Use consistent time zones. Check line ' + row);
    const time = Date.parse(label.replace(' ','T') + (zoned ? '' : 'Z'));
    const value = /^(?:NA|null|NaN|)$/i.test(raw) ? null : Number(raw);
    if (value !== null && (!decimal.test(raw) || !Number.isFinite(value) || Math.abs(value)>1e100))
      throw Error('Expected a number or blank at line ' + row);
    return {row, label, time, value};
  });
}

function median(a) {
  const s = [...a].sort((x,y)=>x-y), m = s.length >> 1;
  return (s[m] + s[s.length-1-m])/2;
}

export function audit(samples, {interval=null, flat=5, threshold=6}={}) {
  if (!samples.length) throw Error('No readings.');
  if (interval !== null && (!Number.isSafeInteger(interval) || interval<=0))
    throw Error('Interval must be a positive integer in milliseconds.');
  if (!(Number.isInteger(flat) && flat>=2 && Number.isFinite(threshold) && threshold>0))
    throw Error('Invalid flatline length or spike threshold.');
  const byTime = new Map(), deltas = [], events = [];
  let missing = 0, lost = 0, conflicts = 0, changed = 0;
  for (let i=0; i<samples.length; i++) {
    const {time} = samples[i];
    if (!byTime.has(time)) byTime.set(time,[]);
    byTime.get(time).push(i);
    if (i && time>samples[i-1].time) deltas.push(time-samples[i-1].time);
  }
  const step = interval ?? (deltas.length ? median(deltas) : null);
  const event = (type, from, to, detail, data={}) => events.push({type,from,to,detail,...data});
  for (const indices of byTime.values()) {
    if (indices.length===1) continue;
    const end = indices.at(-1), last = samples[end];
    const different = indices.filter(i=>samples[i].value !== last.value).length;
    lost += indices.length-1;
    changed += different;
    if (different) conflicts++;
    event('repeat', indices[0],end,
      indices.length+' rows share a timestamp. Keeping line '+last.row+' would remove '+
      (indices.length-1)+' rows, including '+different+' with a different value.',{indices,different});
  }
  // Split into contiguous runs, so a gap or clock reset cannot create a false flatline or spike.
  let segment=0, run=0;
  const finish = (end) => {
    if (end-run>=flat && samples[run].value!==null)
      event('flatline',run,end-1,(end-run)+' consecutive readings equal '+samples[run].value+'.');
  };
  for (let i=0;i<samples.length;i++) {
    const {value,time} = samples[i], prev=samples[i-1];
    const dt=i ? time-prev.time : 0;
    const split= !prev || prev.value===null || value===null || dt<=0 || !step || dt>1.5*step || dt<0.5*step;
    if (i && dt<0) event('rewind',i-1,i,'The clock moves backward by '+(-dt/1000)+' seconds.');
    if (i && step && dt>1.5*step)
      event('gap',i-1,i,(dt/1000)+' seconds between readings. Typical spacing is '+(step/1000)+' seconds.');
    if (value===null) { missing++; event('missing',i,i,'The value is missing.'); }
    if (split || value!==prev.value) { finish(i); run=i; }
    if (split) segment=i;
    if (i-segment<6) continue;
    const j=i-3, v=samples[j].value;
    const peers=[-3,-2,-1,1,2,3].map(k=>samples[j+k].value);
    const center=median(peers), mad=median(peers.map(x=>Math.abs(x-center)));
    // Require an immediate return to the same side of the candidate.
    const limit=threshold*1.4826*mad;
    if (Math.abs(v-center)>limit && (v>Math.max(...peers) || v<Math.min(...peers)))
      event('spike',j,j,'Reading '+v+' lies outside all six neighbours. Their median is '+
        Number(center.toPrecision(6))+' and MAD is '+Number(mad.toPrecision(5))+'.',{center,mad});
  }
  finish(samples.length);
  events.sort((a,b)=>a.from-b.from || a.to-b.to);
  const count = type => events.filter(e=>e.type===type).length;
  return {stats:{rows:samples.length,stepMs:step,discarded:lost,different:changed,conflicts,
    repeats:count('repeat'),rewinds:count('rewind'),gaps:count('gap'),missing,
    spikes:count('spike'),flatlines:count('flatline')},events};
}

export function keepLast(samples) {
  const map = new Map();
  for (const s of samples) map.set(s.time,s);
  return [...map.values()].sort((a,b)=>a.time-b.time);
}

// JSON uses physical line numbers, even for excerpts that begin halfway through a file.
export function report(samples, options) {
  const {stats,events}=audit(samples,options);
  return {stats, events:events.map(({from,to,indices,...details})=>({
    ...details,firstLine:samples[from].row,lastLine:samples[to].row,
    ...(indices ? {lines:indices.map(i=>samples[i].row)} : {})
  }))};
}
