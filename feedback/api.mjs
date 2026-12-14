// No log content, free text, address, or contact details in the application database.
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function feedback(request, db, origin = new URL(request.url).origin) {
  if (request.method==='POST') {
    if (request.headers.get('origin')!==origin) return json({error:'origin'},403);
    if (request.headers.get('content-type')!=='application/json') return json({error:'type'},415);
    const length=Number(request.headers.get('content-length')??-1);
    if (length>192) return json({error:'size'},413);
    const reader=request.body?.getReader();
    if(!reader) return json({error:'empty'},400);
    const data=new Uint8Array(192);
    let size=0;
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      if (size+value.length>192) {await reader.cancel(); return json({error:'size'},413)}
      data.set(value,size);size+=value.length;
    }
    let body;
    try {body=JSON.parse(new TextDecoder().decode(data.subarray(0,size)))}
    catch {return json({error:'json'},400)}
    if (!body || typeof body!=='object' || Object.keys(body).sort().join()!=='receipt,task,verdict' ||
        typeof body.receipt!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.receipt) ||
        !['useful','unclear','missing'].includes(body.verdict) ||
        !['sample','own'].includes(body.task)) return json({error:'fields'},400);
    await db.prepare('INSERT INTO responses (receipt,verdict,task) VALUES (?,?,?) ON CONFLICT(receipt) DO NOTHING')
      .bind(body.receipt,body.verdict,body.task).run();
  } else if(request.method!=='GET') return json({error:'method'},405);
  const counts=await db.prepare(`SELECT COUNT(*) AS total,
    COUNT(CASE WHEN verdict='useful' THEN 1 END) AS useful,
    COUNT(CASE WHEN verdict='unclear' THEN 1 END) AS unclear,
    COUNT(CASE WHEN verdict='missing' THEN 1 END) AS missing,
    COUNT(CASE WHEN task='own' THEN 1 END) AS own
    FROM responses`).first();
  return json(counts);
}
