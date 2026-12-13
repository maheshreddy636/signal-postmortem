import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {feedback} from '../feedback/api.mjs';

const origin='https://example.org';
const vote={receipt:'d8e874af-2d35-43ae-af53-42c004c97281',verdict:'useful',task:'sample'};
const post=(body,ref=origin)=>new Request(origin+'/api/feedback',{
  method:'POST',headers:{'content-type':'application/json',origin:ref},body:JSON.stringify(body)
});
test('feedback rejects extra data, invalid labels, forged origins and oversize payloads before storage',async()=>{
  for (const input of [{...vote,filename:'private.csv'},{...vote,task:'anything'},
    {...vote,receipt:123},{...vote,verdict:'unlisted'},null])
    assert.equal((await feedback(post(input))).status,400);
  assert.equal((await feedback(post(vote,'https://example.net'))).status,403);
  assert.equal((await feedback(post('x'.repeat(200)))).status,413);
  assert.equal((await feedback(new Request(origin,{method:'DELETE'}))).status,405);
});
test('feedback is idempotent and returns only totals',async t=>{
  let sqlite;
  try {sqlite=await import('node:sqlite')}catch{return t.skip('node:sqlite unavailable')}
  const db=new sqlite.DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(readFileSync(new URL('../feedback/schema.sql',import.meta.url),'utf8'));
  const adapter={prepare(sql){
    const st=db.prepare(sql);
    return {bind:(...args)=>({run:()=>st.run(...args)}),first:()=>st.get()};
  }};
  const read=async req=>(await feedback(req,adapter)).json();
  assert.equal((await read(new Request(origin))).total,0);
  await read(post(vote));
  const one=await read(post(vote));
  assert.deepEqual(one,{total:1,useful:1,missing:0,unclear:0,own:0});
  const two=await read(post({...vote,receipt:crypto.randomUUID(),task:'own',verdict:'unclear'}));
  assert.deepEqual(two,{total:2,useful:1,missing:0,unclear:1,own:1});
});
