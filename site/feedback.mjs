export function setupFeedback() {
  const el=id=>document.getElementById(id);
  const api=document.querySelector('meta[name=feedback]')?.content;
  if (!api) return ()=>{};
  el('feedback').hidden=false;
  const key='signal-feedback-v1';
  const show=({total,useful,unclear,missing,own})=>{
    el('counts').textContent=total===0?'No responses yet.':total+(total===1?' response · ':' responses · ')+useful+' useful · '+
      unclear+' unclear · '+missing+' missing a feature · '+own+' on personal files';
  };
  let voted=false, receipt, task, loaded=false;
  try {voted=localStorage.getItem(key)==='sent'} catch {}
  const update=()=>{
    el('send').hidden=voted || !task;
    el('prompt').textContent=voted?'Thank you for testing Signal Postmortem.':
      task?'Did comparing rules help you decide what to keep?':'Choose a cleanup rule to give feedback.';
  };
  update();
  async function request(options) {
    const res=await fetch(api,{signal:AbortSignal.timeout(20000),credentials:'omit',referrerPolicy:'no-referrer',...options});
    if(!res.ok) throw Error();
    return res.json();
  }
  function loadCounts() {
    if(loaded) return;
    loaded=true;
    el('counts').textContent='Loading response counts…';
    request().then(result=>{if(!receipt) show(result)}).catch(()=>{
      loaded=false;
      if(!receipt) el('counts').textContent='Counts are unavailable. You can still compare rules and export results.';
    });
  }
  for (const b of el('send').querySelectorAll('button')) b.onclick=async()=>{
    const buttons=el('send').querySelectorAll('button');
    buttons.forEach(x=>x.disabled=true);
    el('prompt').textContent='Sending feedback…';
    try {
      receipt??=crypto.randomUUID();
      const result=await request({method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({receipt,verdict:b.value,task})});
      voted=true;
      try {localStorage.setItem(key,'sent')}catch{}
      show(result);
      update();
    } catch {
      buttons.forEach(x=>x.disabled=false);
      el('counts').textContent='You can also suggest a change on GitHub.';
      el('prompt').textContent='Could not confirm your response. Please retry.';
    }
  };
  return context=>{task=context;update(); if(context) loadCounts()};
}
