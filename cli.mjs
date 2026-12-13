import {readFileSync,statSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {compare,ledger} from './site/compare.mjs';
import {parse,report} from './site/audit.mjs';

try {
  const {positionals,values} = parseArgs({allowPositionals:true,options:{
    rule:{type:'string'},threshold:{type:'string'},ledger:{type:'boolean'},
    time:{type:'string'},value:{type:'string'},'interval-ms':{type:'string'},help:{type:'boolean'}
  }});
  if (values.help || positionals.length!==1) {
    console.error('node cli.mjs readings.csv [--time timestamp] [--value value] [--interval-ms 300000] [--rule raw|first|last|peak|safe] [--threshold 47] [--ledger]');
    if (!values.help) process.exitCode=2;
  } else {
    if (statSync(positionals[0]).size>8*1024**2) throw Error('Choose a CSV up to 8 MiB.');
    const data = parse(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(positionals[0])),values.time,values.value);
    const interval=values['interval-ms']===undefined ? null : Number(values['interval-ms']);
    const result=report(data,{interval});
    if (values.rule!==undefined || values.threshold!==undefined || values.ledger) {
      const threshold=values.threshold===undefined?null:Number(values.threshold);
      if (values.threshold?.trim()==='' || !Number.isFinite(threshold??0))
        throw Error('Threshold must be a finite number.');
      const view=compare(data,values.rule??'raw',threshold);
      if (values.ledger) process.stdout.write(ledger(data,view));
      result.comparison=view.summary;
    }
    if (!values.ledger) console.log(JSON.stringify(result,null,2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
