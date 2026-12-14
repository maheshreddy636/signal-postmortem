// Run with Bun. Only the fixed-choice feedback route is exposed.
import {Database} from 'bun:sqlite';
import {feedback} from './api.mjs';
import {readFileSync} from 'node:fs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');

const origin='https://maheshreddy636.github.io';
const mount=process.env.RAILWAY_VOLUME_MOUNT_PATH;
const db=mount ? new Database(mount+'/responses.sqlite',{create:true}) : null;
if(db) {
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA busy_timeout = 2000');
  db.run(schema.replace('CREATE TABLE responses','CREATE TABLE IF NOT EXISTS responses'));
}
const adapter={
  prepare(sql){
    const statement=db.query(sql);
    return {bind:(...args)=>({run:()=>statement.run(...args)}),first:()=>statement.get()};
  }
};
const cors={
  'Access-Control-Allow-Origin':origin,
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type',
  'Access-Control-Max-Age':'3600',
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Vary':'Origin'
};

Bun.serve({
  hostname:'0.0.0.0',
  port:Number(process.env.PORT || 3000),
  maxRequestBodySize:1024,
  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(path!=='/api/feedback') return new Response('Not found',{status:404});
    const source=request.headers.get('origin');
    if(source && source!==origin) return new Response(null,{status:403});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    if(!db)return Response.json({error:'storage unavailable'},{status:503,headers:cors});
    try {
      const response=await feedback(request,adapter,origin);
      for(const [k,v] of Object.entries(cors)) response.headers.set(k,v);
      return response;
    } catch {
      return Response.json({error:'storage unavailable'},{status:503,headers:cors});
    }
  }
});
