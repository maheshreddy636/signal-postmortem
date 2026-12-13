// Offline audit of unmodified, pinned NAB inputs. Optionally fetch them into memory.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deepStrictEqual, strictEqual} from 'node:assert';
import {parse, audit, keepLast} from '../site/audit.mjs';
const revision = 'ea702d75cc2258d9d7dd35ca8e5e2539d71f3140';
const manifest = JSON.parse(readFileSync(new URL('manifest.json', import.meta.url)));
const dir = process.argv[2];
if (!dir) throw Error('Pass a NAB checkout path or --fetch');
const result=[];
for (const [name,expected] of Object.entries(manifest)) {
  const path = 'data/realKnownCause/'+name+'.csv';
  let data;
  if (dir==='--fetch') {
    const response=await fetch('https://raw.githubusercontent.com/numenta/NAB/'+revision+'/'+path);
    if (!response.ok) throw Error('Fetch failed for '+name+' '+response.status);
    data=Buffer.from(await response.arrayBuffer());
  } else data=readFileSync(dir+'/'+path);
  strictEqual(createHash('sha256').update(data).digest('hex'),expected,'File changed: '+name);
  const samples=parse(data.toString('utf8'));
  const {stats}=audit(samples);
  const after=keepLast(samples);
  strictEqual(after.length,stats.rows-stats.discarded);
  const {rows,stepMs,repeats,discarded,different,rewinds,gaps}=stats;
  result.push({name,rows,stepMs,repeats,discarded,different,rewinds,gaps});
}
console.table(result);
if (process.argv[3]==='--print') console.log(JSON.stringify(result,null,2));
else deepStrictEqual(result,JSON.parse(readFileSync(new URL('results.json',import.meta.url))));
