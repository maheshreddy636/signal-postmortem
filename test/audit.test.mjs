import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {parse,audit,keepLast,report} from '../site/audit.mjs';
import {cases} from '../site/cases.mjs';

const series=(values,minutes=values.map((_,i)=>i))=>parse('timestamp,value\n'+
  values.map((v,i)=>new Date(Date.UTC(2024,0,1,0,minutes[i])).toISOString()+','+v).join('\n'));
const sample=key=>parse(cases[key].csv,undefined,undefined,cases[key].first);

test('twelve readings, one timestamp, eleven different discarded values',()=>{
  const rows=sample('server'), r=report(rows);
  assert.equal(r.stats.discarded,11);
  assert.equal(r.stats.different,11);
  assert.deepEqual(r.events.find(e=>e.type==='repeat').lines,Array.from({length:12},(_,i)=>558+i));
  assert.equal(keepLast(rows).find(s=>s.label.endsWith('03:00:00')).row,569);
  assert.equal(rows.length,44);
});
test('a rewind survives in file order and disappears from the hypothetical view',()=>{
  const rows=sample('machine');
  assert.equal(audit(rows).stats.rewinds,1);
  assert.equal(audit(rows).stats.repeats,12);
  assert.equal(audit(keepLast(rows)).stats.rewinds,0);
});
test('hourly excerpt has two gaps',()=>assert.equal(audit(sample('office')).stats.gaps,2));
test('duplicate rows with equal values do not imply a conflict',()=>{
  const r=report(series([1,2,1],[1,2,1]));
  assert.equal(r.stats.conflicts,0);
  assert.equal(r.stats.discarded,1);
  assert.deepEqual(r.events[0].lines,[2,4]);
});
test('blank and NA are missing while zero is valid',()=>{
  assert.equal(audit(series(['',0,'NA','null','NaN'])).stats.missing,4);
});
test('accept quoted headers, escaped quotes and extra columns',()=>{
  const s=parse('\ufeff"time","v","notes"\r\n2020-02-29 00:00:00,"-2e3","a, ""b"""\r\n','time','v');
  assert.equal(s[0].value,-2000);
});
test('normalize explicit offsets, reject mixed date conventions',()=>{
  const text='timestamp,value\n2024-03-01T01:00:00+01:00,1\n2024-03-01T00:00:00Z,2';
  assert.equal(audit(parse(text)).stats.repeats,1);
  assert.throws(()=>parse(text.replace('Z','')),/consistent/);
});
test('reject invalid files before partial analysis',()=>{
  for(const line of ['2023-02-29 00:00:00,1','2024-03-01 00:00:00,3,4','2024-03-01 00:00:00,0xff',
    '2024-03-01 00:00:00,Infinity','2024-03-01 00:00:00,"3','2024-03-01 00:00:00,1e999'])
    assert.throws(()=>parse('timestamp,value\n'+line));
  assert.throws(()=>parse('timestamp,value,value\n1,2,3'));
  assert.throws(()=>parse(''));
});
test('one timestamp has no inferable interval',()=>assert.equal(audit(series([1])).stats.stepMs,null));
test('interval override and boundaries',()=>{
  const rows=series([1,2,3],[1,4,8]);
  assert.equal(audit(rows,{interval:120000}).stats.gaps,1);
  assert.throws(()=>audit(rows,{interval:0}));
});
test('only consecutive values count toward flatlines',()=>{
  const a=series([2,2,2,2,2,2]);
  assert.equal(audit(a).stats.flatlines,1);
  assert.equal(audit(series([2,2,2,2,2,2],[0,1,2,9,10,11])).stats.flatlines,0);
});
test('spike against constant neighbours and a step change',()=>{
  assert.equal(audit(series([3,3,3,90,3,3,3])).stats.spikes,1);
  assert.equal(audit(series([1,1,1,2,2,2,2])).stats.spikes,0);
});
test('never bridge a gap, missing value or reversal with a spike window',()=>{
  for(const t of [[0,1,2,4,5,6,7],[0,1,2,1,2,3,4],[0,1,2,2,3,4,5]])
    assert.equal(audit(series([1,1,1,8,1,1,1],t)).stats.spikes,0);
  assert.equal(audit(series([1,1,'',8,1,1,1])).stats.spikes,0);
});
test('CLI and browser engine agree on the synthetic fixture',()=>{
  const out=spawnSync(process.execPath,['cli.mjs','test/example.csv'],{encoding:'utf8'});
  assert.equal(out.status,0);
  assert.deepEqual(JSON.parse(out.stdout), report(parse(readFileSync('test/example.csv','utf8'))));
  assert.notEqual(spawnSync(process.execPath,['cli.mjs','test/example.csv','--time','none']).status,0);
});
test('exhaustive short clock sequences reproduce the last input at each time',()=>{
  for(let n=1;n<=7;n++)for(let code=0;code<3**n;code++){
    const times=Array.from({length:n},(_,j)=>Math.floor(code/3**j)%3);
    const rows=series(times.map((_,i)=>i),times);
    const wanted=[0,1,2].map(t=>times.lastIndexOf(t)).filter(i=>i>=0);
    assert.deepEqual(keepLast(rows).map(r=>r.value),wanted);
    assert.equal(audit(rows).stats.different,n-wanted.length);
  }
});
