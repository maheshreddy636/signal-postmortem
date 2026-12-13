import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,keepLast} from '../site/audit.mjs';
import {cases} from '../site/cases.mjs';
import {compare,ledger} from '../site/compare.mjs';

const server=parse(cases.server.csv,undefined,undefined,cases.server.first);
test('EC2 threshold decisions reproduce the published example',()=>{
  for(const [rule,remaining,after] of [
    ['raw',44,6],['first',33,3],['last',33,4],['peak',33,4],['safe',44,6]
  ]){
    const result=compare(server,rule,47);
    assert.equal(result.output.length,remaining);
    assert.equal(result.summary.before,6);
    assert.equal(result.summary.after,after);
    assert.equal(result.summary.alertsLost,6-after);
  }
});
test('line decisions cover nonadjacent repeats and tie breaking',()=>{
  const rows=[null,1,5,5,null].map((value,i)=>({row:i+2,value,time:i%2}));
  const view=compare(rows,'peak',5);
  assert.deepEqual(view.output.map(x=>x.row),[4,5]);
  assert.equal(view.byRow.get(6).peer,4);
  assert.equal(view.summary.alertsLost,0);
  assert.deepEqual(compare(rows,'last').output,keepLast(rows));
  assert.deepEqual(rows.map(x=>x.row),[2,3,4,5,6]);
});
test('preserve mixed groups, collapse only unanimous values including all-missing',()=>{
  const rows=[5,5,null,null,8,null].map((value,i)=>({row:i+2,value,time:i>>1}));
  assert.deepEqual(compare(rows,'safe').output.map(x=>x.row),[2,4,6,7]);
  assert.deepEqual(compare(rows,'peak').output.map(x=>x.row),[2,4,6]);
});
test('ledger is in input order with one line per source row and its retained peer',()=>{
  const csv=ledger(server,compare(server,'last',47)).trim().split('\r\n');
  assert.equal(csv.length,45);
  assert.deepEqual(csv[17].split(',').slice(3),['12','true','last','drop','569','47','false']);
  assert.deepEqual(csv[28].split(',').slice(3),['12','true','last','keep','569','47','true']);
});
test('reject unknown rules and nonfinite limits',()=>{
  assert.throws(()=>compare(server,'constructor'));
  assert.throws(()=>compare(server,'raw',Infinity));
});

test('CLI threshold reports and decision ledgers use the same source lines as the browser',()=>{
  const rows=parse(readFileSync('test/example.csv','utf8'));
  const cli=(...args)=>spawnSync(process.execPath,['cli.mjs','test/example.csv',...args],{encoding:'utf8'});
  for(const rule of ['raw','first','last','peak','safe']){
    const args=['--rule',rule,'--threshold','18'];
    const view=compare(rows,rule,18);
    assert.deepEqual(JSON.parse(cli(...args).stdout).comparison,view.summary);
    assert.equal(cli(...args,'--ledger').stdout,ledger(rows,view));
  }
  for (const args of [['--rule','other'],['--threshold',''],['--threshold','NaN']]){
    const run=cli(...args);
    assert.equal(run.status,1);
    assert.equal(run.stdout,'');
  }
});
