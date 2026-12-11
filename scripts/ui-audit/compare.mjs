// Local-only visual comparison. No network, no browser credentials, no pixel-pass claim.
import {readFile, writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const [beforeDir,afterDir]=process.argv.slice(2);
if(!beforeDir||!afterDir||resolve(beforeDir)===resolve(afterDir)) throw new Error('Provide two distinct audit directories.');
const json=async(dir,file)=>JSON.parse((await readFile(join(dir,file),'utf8')).replace(/^\uFEFF/,''));
const [before,after,bmeta,ameta]=await Promise.all([json(beforeDir,'manifest.json'),json(afterDir,'manifest.json'),json(beforeDir,'source-metadata.json'),json(afterDir,'source-metadata.json')]);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const index=entries=>{const m=new Map();for(const e of entries){if(m.has(e.id))throw new Error('Duplicate manifest state: '+e.id);m.set(e.id,e);}return m;};
const old=index(before.entries),now=index(after.entries);
const ids=[...new Set([...old.keys(),...now.keys()])];
const report=[];let html='';
async function pictures(dir,e){
  if(!e||e.status!=='captured')return `<p>${esc(e?.reason||'Not captured')}</p>`;
  return (await Promise.all(e.files.map(async f=>{
    if(!/^\d{3}-[a-z0-9-]+\.png$/.test(f))throw new Error('Invalid image path');
    const data=await readFile(join(dir,'screenshots',f));
    if(data.length<24||data.readUInt32BE(0)!==0x89504e47)throw new Error('Invalid PNG');
    return `<figure><figcaption>${esc(f)} · ${data.readUInt32BE(16)} × ${data.readUInt32BE(20)}</figcaption><img loading="lazy" src="data:image/png;base64,${data.toString('base64')}" alt="${esc(e.id)}"></figure>`;
  }))).join('');
}
for(const id of ids){
  const a=old.get(id),b=now.get(id); let status='unmatched';
  if(a?.status==='captured'&&b?.status==='captured'){
    status=['path','role','viewport','state','lifecycle'].every(k=>(a[k]??'')===(b[k]??''))&&!a.truncated&&!b.truncated?'matched':'different state or truncated';
  }
  report.push({id,status,beforeHeight:a?.pageHeight??null,afterHeight:b?.pageHeight??null,beforeEnvironment:a?.environment??null,afterEnvironment:b?.environment??null});
  html+=`<section><h2>${esc(id)} <small>${esc(status)}</small></h2><p>${esc(a?.pageHeight??'—')} → ${esc(b?.pageHeight??'—')} px page height · ${esc(a?.lifecycle??'')} ${esc(b?.lifecycle??'')}</p><div class="pair"><div><h3>Before</h3>${await pictures(beforeDir,a)}</div><div><h3>After</h3>${await pictures(afterDir,b)}</div></div></section>`;
}
const summary={beforeCommit:bmeta.source_commit,afterCommit:ameta.source_commit,matched:report.filter(r=>r.status==='matched').length,unmatched:report.filter(r=>r.status!=='matched').length,entries:report};
await writeFile(join(afterDir,'comparison.json'),JSON.stringify(summary,null,2));
await writeFile(join(afterDir,'comparison.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>BlindStats local visual comparison</title><style>body{font:16px system-ui;margin:24px;color:#222}section{border-top:1px solid #ccc;margin:28px 0;padding-top:12px}small{font-size:14px;font-weight:400;color:#555}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pair>div{min-width:0}figure{margin:8px 0}figcaption{font-size:12px;color:#555}img{width:100%;height:auto;border:1px solid #ddd;box-sizing:border-box}@media(max-width:700px){.pair{grid-template-columns:1fr}}</style><h1>BlindStats visual comparison</h1><p>${esc(summary.beforeCommit)} → ${esc(summary.afterCommit)} · ${summary.matched} matched states · ${summary.unmatched} unmatched/limited states</p><p>Matching is by manifest state, path, role, viewport and lifecycle. Review images; no automatic visual acceptance. Environment, dynamic data and split-page differences may remain. Local synthetic material only; inspect before sharing.</p>${html}</html>`);
console.log(`VISUAL COMPARISON CREATED: ${summary.matched} matched; ${summary.unmatched} unmatched/limited.`);
