// BlindStats UI audit: dedicated local Edge profile; synthetic Development only.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const [toolDir, outputDir, previewUrl, role = 'lead', publicMode = 'production', extraIdArg = '-', extraNameArg = '-', focus = 'all', seed = 'no'] = process.argv.slice(2);
const extraId=extraIdArg==='-'?'':extraIdArg;
const extraName=extraNameArg==='-'?'':extraNameArg;
if (!toolDir || !outputDir || !previewUrl || !['lead','contributor','public'].includes(role) || !['production','preview'].includes(publicMode)) throw new Error('Invalid audit arguments.');
const prod = 'https://blindstats.com';
const preview = new URL(previewUrl);
if (preview.protocol !== 'https:' || !/^blindstats-[a-z0-9]+-blindstats\.vercel\.app$/.test(preview.hostname) || preview.pathname !== '/' || preview.search || preview.hash || preview.username || preview.password || preview.port) throw new Error('Only a verified BlindStats Preview origin is accepted.');
const origin = preview.origin;
const publicBase = publicMode === 'preview' ? origin : prod;
const expectedEmail = role === 'contributor' ? 'blindst.test1@yopmail.com' : 'blindst.test2@yopmail.com';
const knownEmails = new Set(['blindst.test1@yopmail.com','blindst.test2@yopmail.com']);
const fixture = { id:'1f363945-853b-4d6d-b6b2-59639444f4cd', name:'V51 Portfolio Acceptance', label:'v51-fixture' };
if (extraId && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(extraId) || !extraName.trim() || extraId === fixture.id)) throw new Error('Specify an additional synthetic Study UUID and exact name.');
if (!extraId && extraName) throw new Error('An additional Study UUID is required.');
const activeName = '[UI AUDIT] Synthetic Study';
const activeDescription = 'Synthetic Development fixture for repeatable UI audits. No real research data.';
const baselineOrigin = 'https://blindstats-nadrpkqh6-blindstats.vercel.app';
if (!['all','active'].includes(focus) || !['yes','no'].includes(seed) || (seed==='yes' && (role!=='lead' || origin!==baselineOrigin || focus!=='active'))) throw new Error('Fixture creation restricted to the accepted v52 Development Preview and lead account.');
let activeFixture;
const setupActions=[];
const projectTitle='[UI AUDIT] Synthetic Project';
const projectDescription='Synthetic UI audit project. No real research data.';
const { chromium } = await import(pathToFileURL(join(toolDir,'node_modules','playwright','index.mjs')).href);
const rl = createInterface({input:stdin,output:stdout});
const screenshotDir = join(outputDir,'screenshots');
await mkdir(screenshotDir,{recursive:true});
const manifest = [];
let seq = 0;
let browser, ctx;
const localProfile = join(toolDir, `edge-profile-${role}`);
const desktop = { width:1440, height:960 };
const contextOptions = { viewport:desktop, deviceScaleFactor:1, colorScheme:'light', acceptDownloads:false, serviceWorkers:'block' };
const safeError = (err) => err?.name === 'TimeoutError' ? 'Timed out waiting for expected page or control' : 'Page or control unavailable; no screenshot saved';
function record(id, base, path, state, source, status, extra={}) {
  manifest.push({id, environment:base === prod ? 'Production (signed out)' : id.startsWith('public-') ? 'Development Preview (signed out)' : 'Development Preview', role:id.startsWith('public-') ? 'visitor' : role, path, state, source, status, ...extra});
  console.log(`${status.toUpperCase()}: ${id}${extra.reason ? ' - '+extra.reason : ''}`);
}
async function go(page,base,path,heading) {
  const target = new URL(path,base);
  if(target.origin !== base) throw new Error('Unexpected origin');
  const response = await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
  const actual = new URL(page.url());
  if (!response || response.status() >= 400 || actual.origin !== base || actual.pathname !== target.pathname || actual.search !== target.search) throw new Error('Unexpected response or redirect');
  await page.locator('main').first().waitFor({state:'visible',timeout:10000});
  if (heading) await page.getByRole('heading',{name:heading,level:1,exact:true}).first().waitFor({state:'visible',timeout:10000});
  await page.evaluate(async()=>{await document.fonts.ready;});
  await page.waitForTimeout(400);
}
async function checkPrivate(page) {
  const main = page.locator('main').first();
  const text = await main.innerText();
  const values = await main.locator('input,textarea').evaluateAll(els=>els.map(el=>el.value||'').join('\n'));
  const emails = (text+'\n'+values).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
  if (emails.some(email=>!knownEmails.has(email.toLowerCase()))) throw new Error('Unexpected email in private page');
  if (await main.locator('input[type=password]').count()) throw new Error('Password control on private page');
}
async function capture(page,base,path,id,state,source,{heading=null,prepare=null,already=false,viewportOnly=false}={}) {
  try {
    if(!already) await go(page,base,path,heading);
    if(prepare) await prepare(page);
    if(new URL(page.url()).origin!==base || new URL(page.url()).pathname!==new URL(path,base).pathname) throw new Error('Unexpected navigation');
    const publicState=id.startsWith('public-');
    if(!publicState) await checkPrivate(page);
    else if(await page.locator('input[type=password],input[type=email]').evaluateAll(els=>els.some(el=>el.value))) throw new Error('Unexpected populated authentication fields');
    const size=await page.evaluate(()=>({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));
    // Keep long-page text legible; split long pages into overlapping viewport slices, capped at six.
    const viewport=page.viewportSize();
    const opts={animations:'disabled',caret:'hide',mask:publicState?[]:[page.locator('input[type=password],input[type=email]')],maskColor:'#dddddd',timeout:20000};
    const files=[];
    if(viewportOnly||size.height<=2600){
      const filename=`${String(++seq).padStart(3,'0')}-${id}.png`;
      await page.screenshot({...opts,path:join(screenshotDir,filename),fullPage:!viewportOnly}); files.push(filename);
    }else{
      const step=viewport.height-120;
      const offsets=Array.from({length:Math.min(6,Math.ceil((size.height-viewport.height)/step)+1)},(_,i)=>Math.min(i*step,size.height-viewport.height));
      for(const [i,y] of [...new Set(offsets)].entries()){
        await page.evaluate(y=>window.scrollTo(0,y),y); await page.waitForTimeout(100);
        const filename=`${String(++seq).padStart(3,'0')}-${id}-part${i+1}.png`;
        await page.screenshot({...opts,path:join(screenshotDir,filename)}); files.push(filename);
      }
      await page.evaluate(()=>window.scrollTo(0,0));
    }
    record(id,base,path,state,source,'captured',{files,viewport:`${viewport.width}x${viewport.height}`,pageHeight:size.height,viewportOnly,truncated:!viewportOnly&&size.height>2600 && size.height>viewport.height+5*(viewport.height-120)});
  }catch(err){record(id,base,path,state,source,'skipped',{reason:safeError(err)});}
}
async function openSummary(page,label){
  const summary=page.locator('details > summary').filter({hasText:label}).first();
  await summary.waitFor({state:'visible',timeout:3000});
  if(!(await summary.evaluate(el=>el.parentElement.open))) await summary.click();
}
async function expandButton(page,name){
  const button=page.getByRole('button',{name,exact:false}).first();
  await button.waitFor({state:'visible',timeout:3000});
  if(await button.getAttribute('aria-expanded')==='false') await button.click();
  else if(await button.getAttribute('aria-expanded')!=='true') throw new Error('Not a disclosure toggle');
}
async function readOnly(context){
  await context.route('**/*',async route=>{
    if(['GET','HEAD','OPTIONS'].includes(route.request().method())) await route.continue();
    else await route.abort('blockedbyclient');
  });
}
async function runStudy(page,s){
  const base=`/studies/${s.id}`;
  const start=manifest.length;
  try{await go(page,origin,base,s.name);}catch{record(s.label,origin,base,'Study unavailable','src/app/studies/[studyId]/page.tsx','skipped',{reason:'Exact synthetic Study identity could not be verified'});return;}
  const lifecycle=await page.locator('main').getByText(/^(active|archived)$/i,{exact:true}).first().innerText({timeout:2000}).catch(()=> 'unknown');
  await capture(page,origin,base,`${s.label}-overview`,'Study overview','src/app/studies/[studyId]/page.tsx',{already:true});
  const workflowLinks=await page.locator('main a[href]').evaluateAll((els,base)=>els.map(el=>el.getAttribute('href')).filter(h=>h?.startsWith(base+'/blinding/')),base);
  const workflow=workflowLinks.find(h=>/\/blinding\/[0-9a-f-]{36}$/i.test(h));
  const protocolSource='src/app/studies/[studyId]/protocol/page.tsx; src/components/protocol/ProtocolWorkspace.tsx; src/components/protocol/StructuredEditor.tsx; src/lib/protocol/model.ts; src/lib/protocol/structured.ts; src/lib/protocol/structured-spec.ts';
  await capture(page,origin,base+'/protocol',`${s.label}-protocol`,'Protocol overview (saved or empty)',protocolSource,{heading:'Research protocol'});
  if(lifecycle.toLowerCase()==='active') await capture(page,origin,base+'/protocol',`${s.label}-protocol-edit`,'Unsaved protocol editor (no writes)',protocolSource,{heading:'Research protocol',prepare:async p=>{await p.getByRole('button',{name:/^(Create|Edit) draft$/}).click({timeout:3000});await openSummary(p,/Background and rationale/);await p.getByRole('textbox',{name:'Background and rationale',exact:true}).fill('Synthetic research rationale for visual inspection only.');await openSummary(p,/Research team/);await p.getByRole('button',{name:'+ Add planned team member',exact:true}).click();await openSummary(p,/Planned team member \(/);await p.getByLabel('Planned team member name').last().fill('Synthetic analyst');}});
  await capture(page,origin,base+'/protocol',`${s.label}-protocol-history`,'Expanded protocol version history (empty or committed)',protocolSource,{heading:'Research protocol',prepare:async p=>{await openSummary(p,/Version history/);const version=p.locator('details > summary').filter({hasText:/^Version \d+/}).first();if(await version.count()) await version.click();}});
  await capture(page,origin,base+'/protocol',`${s.label}-protocol-timeline`,'Reported records and authorized observations',protocolSource,{heading:'Research protocol',prepare:p=>openSummary(p,/Research timeline and deviations/)});
  if(lifecycle.toLowerCase()==='active') await capture(page,origin,base+'/protocol',`${s.label}-protocol-event-editor`,'Unsaved researcher-reported record',protocolSource,{heading:'Research protocol',prepare:async p=>{await openSummary(p,/Research timeline and deviations/);await openSummary(p,/Record milestone or deviation/);}});
  await capture(page,origin,base+'/team',`${s.label}-team`,'Study team','src/app/studies/[studyId]/team/page.tsx; src/components/portfolio/TeamForm.tsx',{heading:'Study team'});
  await capture(page,origin,base+'/publications',`${s.label}-publications`,'Saved project and publication list','src/app/studies/[studyId]/publications/page.tsx; src/components/portfolio/ProjectForms.tsx',{heading:'Project publications'});
  if(s.label==='audit-active') await capture(page,origin,base+'/publications',`${s.label}-project-edit`,'Unsaved private project editor','src/app/studies/[studyId]/publications/page.tsx; src/components/portfolio/ProjectForms.tsx; src/components/portfolio/ProfileForms.tsx',{heading:'Project publications',prepare:p=>p.getByRole('button',{name:'Edit project',exact:true}).click({timeout:3000})});
  if(s.label!=='audit-active') await capture(page,origin,base+'/publications',`${s.label}-publication-history`,'Expanded approved publication','src/app/studies/[studyId]/publications/page.tsx; src/components/portfolio/ProjectForms.tsx',{heading:'Project publications',prepare:p=>openSummary(p,/Test Pub/)});
  await capture(page,origin,base+'/publications',`${s.label}-submission`,'Expanded submission editor (if active)','src/components/portfolio/ProjectForms.tsx; src/components/portfolio/ProfileForms.tsx',{heading:'Project publications',prepare:p=>openSummary(p,/Submit research work/)});
  await capture(page,origin,base+'/randomization',`${s.label}-randomization`,'Randomization workspace','src/app/studies/[studyId]/randomization/page.tsx; src/components/randomization/RandomizationWorkspace.tsx',{heading:'Random assignment'});
  if(s.label==='audit-active') await capture(page,origin,base+'/randomization',`${s.label}-randomization-cancelled`,'Viewport after cancelling plan activation; no writes','src/app/studies/[studyId]/randomization/page.tsx; src/components/randomization/RandomizationWorkspace.tsx',{heading:'Random assignment',viewportOnly:true,prepare:async p=>{
    await p.getByLabel('Capacity',{exact:true}).fill('12',{timeout:3000});
    const activate=p.getByRole('button',{name:'Activate plan',exact:true});
    await activate.scrollIntoViewIfNeeded();
    const dismiss=async dialog=>{await dialog.dismiss();};
    p.on('dialog',dismiss);
    try{await activate.click({timeout:3000});}finally{p.off('dialog',dismiss);}
    const alert=p.locator('main').getByRole('status').filter({hasText:'Activation cancelled.'});
    await alert.waitFor({state:'visible',timeout:3000});
    const box=await alert.boundingBox(), view=p.viewportSize();
    if(!box||box.y<0||box.y+box.height>view.height||!(await p.evaluate(()=>window.scrollY>0)))throw new Error('Cancelled activation feedback not within the scrolled viewport');
  }});
  await capture(page,origin,base+'/collection',`${s.label}-collection`,'Collection workspace','src/app/studies/[studyId]/collection/page.tsx; src/components/collection/CollectionWorkspace.tsx',{heading:'Data collection'});
  if(s.label==='audit-active') await capture(page,origin,base+'/collection',`${s.label}-instrument-editor`,'Unsaved instrument editor','src/app/studies/[studyId]/collection/page.tsx; src/components/collection/CollectionWorkspace.tsx; src/components/collection/InstrumentEditor.tsx',{heading:'Data collection',prepare:async p=>{await expandButton(p,'Instrument development');await p.getByRole('button',{name:'Create instrument',exact:true}).click({timeout:3000});}});
  if(s.label!=='audit-active') await capture(page,origin,base+'/collection',`${s.label}-collection-expanded`,'Expanded collection sections','src/app/studies/[studyId]/collection/page.tsx; src/components/collection/CollectionWorkspace.tsx',{heading:'Data collection',prepare:async p=>{await expandButton(p,'Instrument development');await expandButton(p,/^(Collection records|Data collection)$/);}});
  await capture(page,origin,base+'/files',`${s.label}-files`,'Supporting files','src/app/studies/[studyId]/files/page.tsx; src/components/research-transfer/StudyFileDeliveryPage.tsx; src/components/research-transfer/MultiResearchFileWorkspace.tsx',{heading:'Supporting research files'});
  if(workflow) await capture(page,origin,workflow,`${s.label}-blinding`,'Existing blinding workflow','src/app/studies/[studyId]/blinding/[workflowId]/page.tsx');
  else record(`${s.label}-blinding`,origin,base,'Blinding workflow','src/app/studies/[studyId]/blinding/[workflowId]/page.tsx','skipped',{reason:'No existing blinding workflow; none created'});
  for(const entry of manifest.slice(start)) entry.lifecycle=lifecycle.toLowerCase();
}
async function verifyIdentity(page){
  await go(page,origin,'/profile','Profile');
  const email=page.locator('main').getByText(`Account email: ${expectedEmail}`,{exact:true});
  if(await email.count()!==1 || !(await email.isVisible())) throw new Error('Private capture refused: wrong synthetic account.');
  await checkPrivate(page);
}
async function waitForAccount(page){
  await page.goto(origin+'/studies',{waitUntil:'domcontentloaded',timeout:30000});
  console.log('Sign in only if Edge requests it: regular Vercel account, then '+expectedEmail+'. The audit detects sign-in automatically.');
  console.log('Do not enable browser sync or password saving. This dedicated local Edge profile retains session cookies.');
  const deadline=Date.now()+15*60*1000;
  while(Date.now()<deadline){
    if(page.isClosed()) throw new Error('Browser closed');
    if(new URL(page.url()).origin===origin && await page.getByRole('heading',{name:'Studies',level:1,exact:true}).isVisible().catch(()=>false)){
      await verifyIdentity(page); return;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error('Sign-in not detected');
}
async function findActive(page){
  await go(page,origin,'/studies','Studies');
  const rows=await page.locator('main a[href^="/studies/"]').evaluateAll(els=>els.map(el=>({href:el.getAttribute('href'),name:el.querySelector('h3')?.textContent?.trim(),description:el.querySelector('p')?.textContent?.trim(),lifecycle:el.querySelector('span')?.textContent?.trim()})));
  const matches=rows.filter(r=>r.name===activeName);
  if(matches.length>1) throw new Error('Duplicate audit fixture; refusing to choose or create.');
  if(!matches.length) return null;
  const row=matches[0];
  if(row.description!==activeDescription || row.lifecycle!=='active' || !/^\/studies\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.href)) throw new Error('Audit fixture identity or lifecycle mismatch.');
  return {id:row.href.split('/').pop(),name:activeName,label:'audit-active'};
}
async function seedActive(page){
  let found=await findActive(page);
  if(!found && seed==='yes'){
    await verifyIdentity(page);
    await go(page,origin,'/studies?create=1','Studies');
    await page.getByLabel('Study name',{exact:true}).fill(activeName);
    await page.locator('main textarea[name=description]').fill(activeDescription);
    await page.locator('main input[name=fileProtection][value=managed_at_rest_v1]').check();
    console.log('Creating one private synthetic Development Study (no research records).');
    await page.getByRole('button',{name:'Create Study',exact:true}).click();
    await page.waitForURL(origin+'/studies',{timeout:30000});
    found=await findActive(page);
    if(!found) throw new Error('Fixture creation not verified; no automatic retry.');
    setupActions.push('Created dedicated synthetic Study');
  }
  if(found && seed==='yes'){
    const base='/studies/'+found.id;
    await go(page,origin,base,activeName);
    const links=page.locator(`main a[href^="${base}/blinding/"]`);
    if(await links.count()===0){
      const create=page.getByRole('button',{name:'Create workflow',exact:true});
      if(await create.count()===1 && await create.isEnabled()){
        console.log('Creating empty blinding workflow in the dedicated fixture only.');
        await create.click();
        await page.waitForURL(url=>url.origin===origin && url.pathname.startsWith(base+'/blinding/'),{timeout:30000});
        await page.waitForTimeout(1000);
        await go(page,origin,base,activeName);
        if(await links.count()===0) throw new Error('Blinding creation not verified; no automatic retry.');
        setupActions.push('Created empty blinding workflow');
      }
    }
    // Only the synthetic lead in this exact Study. Never remove an existing capability.
    await go(page,origin,base+'/randomization','Random assignment');
    const access=page.locator('main section').filter({has:page.getByRole('heading',{name:'Randomization access',exact:true})});
    if(await access.count()===1){
      const account=access.getByRole('combobox',{name:'Account',exact:true});
      const selected=await account.locator('option:checked').innerText();
      if(selected!==expectedEmail+' (you)') throw new Error('Unexpected randomization account.');
      const configure=access.getByRole('checkbox',{name:'Configure and activate',exact:true});
      if(!(await configure.isChecked()) && (await access.locator('input[type=checkbox]:checked').count())===0){
        await configure.check();
        await access.getByRole('button',{name:'Save access',exact:true}).click();
        await page.getByRole('button',{name:'Activate plan',exact:true}).waitFor({state:'visible',timeout:30000});
        await go(page,origin,base+'/randomization','Random assignment');
        if(!(await page.getByRole('checkbox',{name:'Configure and activate',exact:true}).isChecked())) throw new Error('Configuration access not verified.');
        setupActions.push('Granted only randomization configuration capability to synthetic lead');
      }
    }
    // Private synthetic project, no publication, no external URL. The single operator
    // confirmation explicitly authorizes these exact synthetic contents and acknowledgement.
    await go(page,origin,base+'/publications','Project publications');
    const project=page.locator('main section').filter({has:page.getByRole('heading',{name:'Public project',exact:true})});
    if(await project.count()!==1) throw new Error('Project section unavailable.');
    if(await project.getByText('Not configured',{exact:true}).isVisible()){
      const form=project.locator('form');
      if(await form.count()!==1 || await form.locator('input[name=is_public]').isChecked()) throw new Error('Unexpected project form.');
      await form.locator('input[name=title]').fill(projectTitle);
      await form.locator('textarea[name=description]').fill(projectDescription);
      await form.locator('input[name=external_url]').fill('');
      await form.locator('input[name=ack]').check();
      if(await form.locator('input[name=is_public]').isChecked()) throw new Error('Project must remain private.');
      await form.getByRole('button',{name:'Save public project',exact:true}).click();
      await project.getByRole('heading',{name:projectTitle,exact:true}).waitFor({state:'visible',timeout:30000});
      await go(page,origin,base+'/publications','Project publications');
      if(!(await project.getByText('Private',{exact:true}).isVisible()) || !(await project.getByRole('heading',{name:projectTitle,exact:true}).isVisible())) throw new Error('Private project not verified.');
      setupActions.push('Saved private synthetic project; no publication submitted');
    }
  }
  return found;
}
async function capturePublic(authContext){
  browser=await chromium.launch({channel:'msedge',headless:true});
  const publicContext=await browser.newContext(contextOptions);
  try {
    if(publicMode==='preview'){
      // Same-origin Vercel protection cookie only; no Supabase session, no disk export.
      const protection=(await authContext.cookies(origin)).filter(c=>c.name==='_vercel_jwt' && c.domain.replace(/^\./,'')===preview.hostname && c.secure);
      if(!protection.length){record('public-preview',origin,'/','Signed-out Preview','src/app/page.tsx','skipped',{reason:'Same-origin Vercel protection cookie unavailable; no second login required'});return;}
      await publicContext.addCookies(protection);
    }
    const p=await publicContext.newPage(); await readOnly(publicContext);
    await capture(p,publicBase,'/','public-landing','Signed-out landing','src/app/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Your research management system.'});
    await capture(p,publicBase,'/login','public-login','Empty sign-in form','src/app/login/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Sign in'});
    await capture(p,publicBase,'/login?mode=signup','public-signup','Empty signup form','src/app/login/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Create account'});
    if(focus==='all'){
      await capture(p,publicBase,'/policies','public-policies','Public policies and pricing','src/app/policies/page.tsx; src/components/brand/BrandLink.tsx',{heading:'About BlindStats'});
      await p.setViewportSize({width:390,height:844});
      await capture(p,publicBase,'/','public-landing-mobile','Narrow mobile viewport','src/app/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Your research management system.'});
    }
  }finally{await publicContext.close();await browser.close();browser=null;}
}
try{
  if(role==='public' && publicMode==='production') await capturePublic(null);
  else {
    ctx=await chromium.launchPersistentContext(localProfile,{...contextOptions,channel:'msedge',headless:false,args:['--disable-sync']});
    const page=ctx.pages()[0] || await ctx.newPage();
    if(role==='public'){
      await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
      console.log('Complete Vercel login if requested; stop on the signed-out BlindStats landing page.');
      await page.getByRole('heading',{name:'Your research management system.',level:1,exact:true}).waitFor({timeout:15*60*1000});
      await capturePublic(ctx);
    }else{
      await waitForAccount(page);
      if(seed==='yes') console.log('One-time Development setup, only if missing: private Study '+activeName+'; empty blinding workflow; configure-only randomization access for test2; private project '+projectTitle+' with description '+projectDescription+' (no external URL). No plan activation, real data or publication. Confirmation authorizes these exact synthetic contents, the required acknowledgement, and these scoped setup actions.');
      const answer=await rl.question('Confirm the account, fixture and screenshots contain only shareable synthetic materials'+(seed==='yes'?' and authorize the setup above':'')+'. Type SYNTHETIC: ');
      if(answer.trim()!=='SYNTHETIC') throw new Error('Synthetic confirmation not supplied.');
      if(role==='lead'){
        try{activeFixture=await seedActive(page);}catch{console.warn('Active fixture setup not verified; no further writes attempted. Inspect Development before retrying setup.');record('audit-fixture-setup',origin,'/studies','Active fixture setup','src/app/studies/page.tsx','skipped',{reason:'Setup not verified; no automatic retry'});activeFixture=await findActive(page).catch(()=>null);}
      }
      await verifyIdentity(page);
      await readOnly(ctx);
      try{await capturePublic(ctx);}catch{record('public-capture',publicBase,'/','Signed-out capture','src/app/page.tsx','skipped',{reason:'Public browser unavailable; continuing private capture'});}
      await verifyIdentity(page);
      await capture(page,origin,'/profile',`${role}-profile`,'Saved profile and attribution state','src/app/profile/page.tsx; src/components/portfolio/ProfileForms.tsx; src/components/portfolio/ProjectForms.tsx; src/components/portfolio/ProfileView.tsx; src/components/portfolio/ProjectView.tsx',{already:true});
      await capture(page,origin,'/profile',`${role}-profile-edit`,'Unsaved profile editing form','src/app/profile/page.tsx; src/components/portfolio/ProfileForms.tsx',{heading:'Profile',prepare:p=>p.getByRole('button',{name:'Edit profile',exact:true}).click({timeout:3000})});
      if(focus==='all') await capture(page,origin,'/profile',`${role}-profile-preview`,'Expanded saved profile preview','src/app/profile/page.tsx; src/components/portfolio/ProfileView.tsx; src/components/portfolio/ProjectView.tsx',{heading:'Profile',prepare:p=>openSummary(p,/Show profile preview/)});
      await capture(page,origin,'/profile',`${role}-portfolio-editor`,'Expanded independent work form','src/app/profile/page.tsx; src/components/portfolio/ProfileForms.tsx',{heading:'Profile',prepare:p=>openSummary(p,/Add independent work/)});
      // Do not capture the Studies list unless every visible Study is a known test fixture.
      const checkStudies=async p=>{
        const rows=await p.locator('main a[href^="/studies/"]').evaluateAll(els=>els.map(el=>({href:el.getAttribute('href'),title:el.querySelector('h3')?.textContent?.trim()||''})));
        const testId='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
        const knownName=new RegExp('^\\[INTEGRATION TEST\\] (?:v48 randomization '+testId+'|v49 storage '+testId+' (?:one|two)|v49 '+testId+' [012])$','i');
        if(rows.some(({href,title})=>!(href===`/studies/${fixture.id}`&&title===fixture.name || extraId&&href===`/studies/${extraId}`&&title===extraName || activeFixture&&href===`/studies/${activeFixture.id}`&&title===activeFixture.name || new RegExp('^/studies/'+testId+'$','i').test(href)&&knownName.test(title))))throw new Error('Unrecognized Study title or link');
      };
      await capture(page,origin,'/studies',`${role}-studies`,'Study list (known fixture titles only)','src/app/studies/page.tsx',{heading:'Studies',prepare:checkStudies});
      await capture(page,origin,'/studies?create=1',`${role}-new-study`,'Empty new Study form','src/app/studies/page.tsx; src/components/studies/CreateStudyForm.tsx',{heading:'Studies',prepare:checkStudies});
      await capture(page,origin,'/membership',`${role}-membership`,'Synthetic account membership overview; no checkout','src/app/membership/page.tsx; src/components/membership/MembershipOverview.tsx',{heading:'Membership'});
      if(focus==='all') await runStudy(page,fixture);
      if(activeFixture) await runStudy(page,activeFixture);
      else if(focus==='active') record('audit-active',origin,'/studies','Active synthetic fixture','src/app/studies/page.tsx','skipped',{reason:'Dedicated fixture not found; no write requested'});
      if(extraId) await runStudy(page,{id:extraId,name:extraName,label:'extra-synthetic'});
      // The former v51 public fixtures are private following release closeout.
      record('public-profile-and-project',origin,'/profile/[username]; /projects/[slug]','Published synthetic examples','src/app/profile/[username]/page.tsx; src/app/projects/[slug]/page.tsx','skipped',{reason:'Existing fixtures were hidden at closeout; no publication performed'});
    }
  }
} catch(err){ console.error('Audit stopped: '+(String(err.message).startsWith('Private capture refused')?err.message:'Browser, authentication or confirmation step did not complete. Review manifest for partial captures.'));  process.exitCode=2; }
finally{
  rl.close(); if(ctx) await ctx.close().catch(()=>{}); if(browser) await browser.close().catch(()=>{});
  await writeFile(join(outputDir,'manifest.json'),JSON.stringify({capturedAt:new Date().toISOString(),preview:origin,publicOrigin:publicBase,role,focus,fixture:activeFixture||null,setupActions,entries:manifest},null,2),'utf8');
  console.log(`Capture complete: ${manifest.filter(x=>x.status==='captured').length} states; ${seq} image attempts. Review manifest for skipped states.`);
}
