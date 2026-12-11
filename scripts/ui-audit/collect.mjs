// BlindStats UI audit: screenshot-only, synthetic Development data, no saved auth state.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const [toolDir, outputDir, previewUrl, role = 'lead', publicMode = 'production', extraId = '', extraName = ''] = process.argv.slice(2);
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
const { chromium } = await import(pathToFileURL(join(toolDir,'node_modules','playwright','index.mjs')).href);
const rl = createInterface({input:stdin,output:stdout});
const screenshotDir = join(outputDir,'screenshots');
await mkdir(screenshotDir,{recursive:true});
const manifest = [];
let seq = 0;
let browser;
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
async function capture(page,base,path,id,state,source,{heading=null,prepare=null,already=false}={}) {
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
    if(size.height<=2600){
      const filename=`${String(++seq).padStart(3,'0')}-${id}.png`;
      await page.screenshot({...opts,path:join(screenshotDir,filename),fullPage:true}); files.push(filename);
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
    record(id,base,path,state,source,'captured',{files,viewport:`${viewport.width}x${viewport.height}`,pageHeight:size.height,truncated:size.height>2600 && size.height>viewport.height+5*(viewport.height-120)});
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
  try{await go(page,origin,base,s.name);}catch{record(s.label,origin,base,'Study unavailable','src/app/studies/[studyId]/page.tsx','skipped',{reason:'Exact synthetic Study identity could not be verified'});return;}
  await capture(page,origin,base,`${s.label}-overview`,'Study overview','src/app/studies/[studyId]/page.tsx',{already:true});
  const workflowLinks=await page.locator('main a[href]').evaluateAll((els,base)=>els.map(el=>el.getAttribute('href')).filter(h=>h?.startsWith(base+'/blinding/')),base);
  const workflow=workflowLinks.find(h=>/\/blinding\/[0-9a-f-]{36}$/i.test(h));
  await capture(page,origin,base+'/team',`${s.label}-team`,'Study team','src/app/studies/[studyId]/team/page.tsx; src/components/portfolio/TeamForm.tsx',{heading:'Study team'});
  await capture(page,origin,base+'/publications',`${s.label}-publications`,'Saved project and publication list','src/app/studies/[studyId]/publications/page.tsx; src/components/portfolio/ProjectForms.tsx',{heading:'Project publications'});
  await capture(page,origin,base+'/publications',`${s.label}-publication-history`,'Expanded approved publication','src/app/studies/[studyId]/publications/page.tsx; src/components/portfolio/ProjectForms.tsx',{heading:'Project publications',prepare:p=>openSummary(p,/Test Pub/)});
  await capture(page,origin,base+'/publications',`${s.label}-submission`,'Expanded submission editor (if active)','src/components/portfolio/ProjectForms.tsx',{heading:'Project publications',prepare:p=>openSummary(p,/Submit research work/)});
  await capture(page,origin,base+'/randomization',`${s.label}-randomization`,'Randomization workspace','src/app/studies/[studyId]/randomization/page.tsx; src/components/randomization/RandomizationWorkspace.tsx',{heading:'Random assignment'});
  await capture(page,origin,base+'/collection',`${s.label}-collection`,'Collection workspace','src/app/studies/[studyId]/collection/page.tsx; src/components/collection/CollectionWorkspace.tsx',{heading:'Data collection'});
  await capture(page,origin,base+'/collection',`${s.label}-collection-expanded`,'Expanded collection sections','src/app/studies/[studyId]/collection/page.tsx; src/components/collection/CollectionWorkspace.tsx',{heading:'Data collection',prepare:async p=>{await expandButton(p,'Instrument development');await expandButton(p,/^(Collection records|Data collection)$/);}});
  await capture(page,origin,base+'/files',`${s.label}-files`,'Supporting files','src/app/studies/[studyId]/files/page.tsx; src/components/research-transfer/StudyFileDeliveryPage.tsx',{heading:'Supporting research files'});
  if(workflow) await capture(page,origin,workflow,`${s.label}-blinding`,'Existing blinding workflow','src/app/studies/[studyId]/blinding/[workflowId]/page.tsx');
  else record(`${s.label}-blinding`,origin,base,'Blinding workflow','src/app/studies/[studyId]/blinding/[workflowId]/page.tsx','skipped',{reason:'No existing blinding workflow; none created'});
}
try{
  // Use installed Edge, not the user's existing browser profile.
  browser=await chromium.launch({channel:'msedge',headless:false});
  const publicContext=await browser.newContext(contextOptions);
  const p=await publicContext.newPage();
  if(publicMode==='preview') {
    await p.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
    console.log('First complete Vercel authentication using your regular project account. Do not sign into BlindStats yet.');
    const answer=await rl.question('When the signed-out BlindStats landing page is visible, type VERCEL: ');
    if(answer.trim()!=='VERCEL') throw new Error('Preview public capture not confirmed.');
    await go(p,origin,'/','Your research management system.');
  }
  await readOnly(publicContext);
  await capture(p,publicBase,'/','public-landing','Signed-out landing','src/app/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Your research management system.'});
  await capture(p,publicBase,'/login','public-login','Empty sign-in form','src/app/login/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Sign in'});
  await capture(p,publicBase,'/login?mode=signup','public-signup','Empty signup form','src/app/login/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Create account'});
  await capture(p,publicBase,'/policies','public-policies','Public policies and pricing','src/app/policies/page.tsx; src/components/brand/BrandLink.tsx',{heading:'About BlindStats'});
  await p.setViewportSize({width:390,height:844});
  await capture(p,publicBase,'/','public-landing-mobile','Narrow mobile viewport','src/app/page.tsx; src/components/brand/BrandLink.tsx',{heading:'Your research management system.'});
  if(publicMode!=='preview'||role==='public') await publicContext.close();
  if(role!=='public'){
    const ctx=publicMode==='preview'?publicContext:await browser.newContext(contextOptions);
    const page=publicMode==='preview'?p:await ctx.newPage();
    if(publicMode==='preview') {
      await ctx.unrouteAll({behavior:'wait'});
      await page.setViewportSize(desktop);
    }
    await page.goto(origin+'/login',{waitUntil:'domcontentloaded',timeout:30000});
    console.log('\nIn Edge: use your regular Vercel project account if Vercel asks for authentication. On the BlindStats login page, sign in as '+expectedEmail+'.');
    console.log('Use only the synthetic Development account. Do not enter credentials in this terminal.');
    console.log('Do not enable browser sync or save passwords. No screenshots are taken during sign-in.');
    const answer=await rl.question('After sign-in, confirm that this account and the selected Study contain only shareable synthetic test material. Type SYNTHETIC (or anything else to skip private capture): ');
    if(answer.trim()==='SYNTHETIC'){
      await readOnly(ctx);
      try{
        await go(page,origin,'/profile','Profile');
        const email=page.locator('main').getByText(`Account email: ${expectedEmail}`,{exact:true});
        if(await email.count()!==1 || !(await email.isVisible())) throw new Error('Incorrect synthetic account');
        await checkPrivate(page);
      }catch{throw new Error('Private capture refused: exact synthetic account or Preview could not be verified.');}
      await capture(page,origin,'/profile',`${role}-profile`,'Saved profile and attribution state','src/app/profile/page.tsx; src/components/portfolio/ProfileForms.tsx; src/components/portfolio/ProjectForms.tsx; src/components/portfolio/ProfileView.tsx; src/components/portfolio/ProjectView.tsx',{already:true});
      await capture(page,origin,'/profile',`${role}-profile-preview`,'Expanded saved profile preview','src/app/profile/page.tsx; src/components/portfolio/ProfileView.tsx; src/components/portfolio/ProjectView.tsx',{heading:'Profile',prepare:p=>openSummary(p,/Show profile preview/)});
      await capture(page,origin,'/profile',`${role}-portfolio-editor`,'Expanded independent work form','src/app/profile/page.tsx; src/components/portfolio/ProfileForms.tsx',{heading:'Profile',prepare:p=>openSummary(p,/Add independent work/)});
      // Do not capture the Studies list unless every visible Study is a known test fixture.
      const checkStudies=async p=>{
        const rows=await p.locator('main a[href^="/studies/"]').evaluateAll(els=>els.map(el=>({href:el.getAttribute('href'),title:el.querySelector('h3')?.textContent?.trim()||''})));
        const testId='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
        const knownName=new RegExp('^\\[INTEGRATION TEST\\] (?:v48 randomization '+testId+'|v49 storage '+testId+' (?:one|two)|v49 '+testId+' [012])$','i');
        if(rows.some(({href,title})=>!(href===`/studies/${fixture.id}`&&title===fixture.name || extraId&&href===`/studies/${extraId}`&&title===extraName || new RegExp('^/studies/'+testId+'$','i').test(href)&&knownName.test(title))))throw new Error('Unrecognized Study title or link');
      };
      await capture(page,origin,'/studies',`${role}-studies`,'Study list (known fixture titles only)','src/app/studies/page.tsx',{heading:'Studies',prepare:checkStudies});
      await capture(page,origin,'/studies?create=1',`${role}-new-study`,'Empty new Study form','src/app/studies/page.tsx; src/components/studies/CreateStudyForm.tsx',{heading:'Studies',prepare:checkStudies});
      await capture(page,origin,'/membership',`${role}-membership`,'Synthetic account membership overview; no checkout','src/app/membership/page.tsx; src/components/membership/MembershipOverview.tsx',{heading:'Membership'});
      await runStudy(page,fixture);
      if(extraId) await runStudy(page,{id:extraId,name:extraName,label:'extra-synthetic'});
      // The former v51 public fixtures are private following release closeout.
      record('public-profile-and-project',origin,'/profile/[username]; /projects/[slug]','Published synthetic examples','src/app/profile/[username]/page.tsx; src/app/projects/[slug]/page.tsx','skipped',{reason:'Existing fixtures were hidden at closeout; no publication performed'});
    }else record('private-capture',origin,'/profile','Synthetic-only audit','src/app/profile/page.tsx','skipped',{reason:'Synthetic confirmation not supplied'});
    await ctx.close();
  }
} catch(err){ console.error('Audit stopped: '+(String(err.message).startsWith('Private capture refused')?err.message:'Browser or authentication step did not complete. Public captures may be available.')); process.exitCode=2; }
finally{
  rl.close(); if(browser) await browser.close().catch(()=>{});
  await writeFile(join(outputDir,'manifest.json'),JSON.stringify({capturedAt:new Date().toISOString(),preview:origin,publicOrigin:publicBase,role,entries:manifest},null,2),'utf8');
  console.log(`Capture complete: ${manifest.filter(x=>x.status==='captured').length} states; ${seq} image attempts. Review manifest for skipped states.`);
}
