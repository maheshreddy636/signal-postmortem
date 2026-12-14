// Produce a self-contained function without changing the local entry point.
import {readFileSync} from 'node:fs';
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const entry=source('./serve.mjs');
const api=source('./api.mjs').replace('export async function feedback','async function feedback');
const schema=source('./schema.sql');
if(!entry.includes("import {feedback} from './api.mjs';") || !entry.includes('const schema=readFileSync('))
  throw Error('Entry point has changed. Check imports and schema loading.');
process.stdout.write(entry.replace("import {feedback} from './api.mjs';",()=>api)
  .replace("import {readFileSync} from 'node:fs';",'')
  .replace(/^const schema=readFileSync\(.*$/m,()=> 'const schema='+JSON.stringify(schema)+';'));
