import {readFileSync,statSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {parse,report} from './site/audit.mjs';

try {
  const {positionals,values} = parseArgs({allowPositionals:true,options:{
    time:{type:'string'},value:{type:'string'},'interval-ms':{type:'string'},help:{type:'boolean'}
  }});
  if (values.help || positionals.length!==1) {
    console.error('node cli.mjs readings.csv [--time timestamp] [--value value] [--interval-ms 300000]');
    if (!values.help) process.exitCode=2;
  } else {
    if (statSync(positionals[0]).size>8*1024**2) throw Error('Choose a CSV up to 8 MiB.');
    const data = parse(readFileSync(positionals[0],'utf8'),values.time,values.value);
    const interval=values['interval-ms']===undefined ? null : Number(values['interval-ms']);
    console.log(JSON.stringify(report(data,{interval}),null,2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
