// Optional end-to-end QA. Requires Playwright in NODE_PATH; no app runtime dependency.
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

(async () => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'scv-browser-'));
  const seedPath = path.join(root, 'data/products/xlab-rs7.json');
  const seedBytes = await fs.readFile(seedPath);
  const seed = JSON.parse(seedBytes);
  const token = randomBytes(32).toString('hex');
  const port = process.env.SCV_QA_PORT || '18080';
  const env = {...process.env, SCV_ADMIN_TOKEN:token, SCV_PORT:port, SCV_STORE_PATH:path.join(work,'private.sqlite3')};
  const publish = spawnSync(process.env.PYTHON || 'python3', ['-m','backend.publish',seedPath], {cwd:root,env,encoding:'utf8'});
  assert(publish.status === 0, `Seed publication failed: ${publish.stderr || publish.stdout}`);
  const server = spawn(process.env.PYTHON || 'python3', ['-m','backend.server'], {cwd:root,env,stdio:'ignore'});
  let browser;
  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i=0;i<80;i++) {
      try { if ((await fetch(`${base}/api/health`)).ok) { ready=true; break; } } catch {}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert(ready,'QA server did not become ready');
    assert((await fetch(`${base}/api/admin/drafts`)).status===401,'Private drafts are publicly accessible');
    const apiBytes=Buffer.from(await (await fetch(`${base}/api/products/xlab-rs7`)).arrayBuffer());
    assert(apiBytes.equals(seedBytes),'Published API rewrote seed bytes');
    browser=await chromium.launch({headless:true,...(process.env.SCV_CHROME_CHANNEL?{channel:process.env.SCV_CHROME_CHANNEL}:{})});
    const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base,{waitUntil:'networkidle'});
    await page.locator('#component-list .component-row').first().waitFor();
    assert(await page.locator('#component-list .component-row').count()===seed.nodes.filter(n=>n.kind==='component').length,'Missing component records');
    assert((await page.locator('#integrity-label').textContent()).includes('PASSED'),'Live linkage check did not pass');
    await page.screenshot({path:path.join(work,'desktop.png'),fullPage:true});
    await page.locator('#component-list .component-row').first().click();
    await page.locator('#evidence-drawer.open').waitFor();
    const firstNode=seed.nodes.find(n=>n.kind==='component');
    const claim=seed.claims.find(c=>c.id===firstNode.claim_ids[0]);
    assert((await page.locator('#drawer-content').textContent()).includes(claim.citations[0].quote),'Exact citation quote missing from inspector');
    assert((await page.locator('#drawer-content').textContent()).includes(claim.citations[0].locator),'Citation locator missing from inspector');
    const snapshot=seed.snapshots.find(s=>s.id===claim.citations[0].snapshot_id);
    assert((await page.locator('#drawer-content').textContent()).includes(snapshot.sha256),'Snapshot hash missing from inspector');
    assert((await page.locator('#drawer-content').textContent()).includes(snapshot.retrieved_at),'Exact timestamp missing from inspector');
    await page.locator('.snapshot-excerpt summary').first().click();
    assert(await page.locator('.snapshot-excerpt p').first().isVisible(),'Captured excerpt cannot be inspected');
    for (let i=0;i<8;i++) await page.keyboard.press('Tab');
    assert(await page.evaluate(()=>document.querySelector('#evidence-drawer').contains(document.activeElement)),'Drawer keyboard focus escaped');
    await page.screenshot({path:path.join(work,'evidence.png'),fullPage:true});
    await page.keyboard.press('Escape');
    for (const view of ['network','places']) {
      await page.locator(`.tab[data-view="${view}"]`).click();
      assert(await page.locator(`#pane-${view}`).isVisible(),`${view} tab failed`);
      await page.screenshot({path:path.join(work,`${view}.png`),fullPage:true});
      if (view==='network') {
        assert(await page.locator('.network-node').count()===seed.nodes.length,'Network omitted nodes');
        assert(await page.locator('.network-relationship').count()===seed.edges.length,'Network omitted relationships');
        await page.locator('.network-relationship').first().focus();
        await page.keyboard.press('Enter');
        await page.locator('#evidence-drawer.open').waitFor();
        const edgeClaim=seed.claims.find(c=>c.id===seed.edges[0].claim_ids[0]);
        assert((await page.locator('#drawer-content').textContent()).includes(edgeClaim.citations[0].quote),'Relationship evidence missing');
        await page.keyboard.press('Escape');
      }
    }
    const downloadPromise=page.waitForEvent('download');
    await page.locator('#download-button').click();
    const download=await downloadPromise;
    const downloadBytes=await fs.readFile(await download.path());
    assert(downloadBytes.equals(seedBytes),'Downloaded bundle rewrote source or JSON bytes');
    await page.locator('#review-toggle').click();
    await page.locator('#admin-token').fill(token);
    await page.locator('#draft-file').setInputFiles(seedPath);
    await page.locator('#submit-draft').click();
    await page.waitForFunction(()=>document.querySelector('#review-result').textContent.includes('Draft saved:'));
    const drafts=await (await fetch(`${base}/api/admin/drafts`,{headers:{Authorization:`Bearer ${token}`}})).json();
    const draftBytes=Buffer.from(await (await fetch(`${base}/api/admin/drafts/${drafts[0].id}`,{headers:{Authorization:`Bearer ${token}`}})).arrayBuffer());
    assert(draftBytes.equals(seedBytes),'Browser draft import rewrote original bytes');
    await page.locator('#publish-draft').click();
    await page.waitForFunction(()=>document.querySelector('#review-result').textContent.includes('Published:'));
    const republished=Buffer.from(await (await fetch(`${base}/api/products/xlab-rs7`)).arrayBuffer());
    assert(republished.equals(seedBytes),'Review publication rewrote original bytes');
    await page.locator('#review-close').click();
    await page.locator('.tab[data-view="bike"]').click();
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'));
    await page.screenshot({path:path.join(work,'mobile.png'),fullPage:true});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Mobile layout overflows horizontally');
    await page.locator('#component-search').fill('cassette');
    assert(await page.locator('#component-list .component-row').count()===1,'Component search failed');
    assert(errors.length===0,`Browser errors: ${errors.join('; ')}`);
    console.log(JSON.stringify({ok:true,components:seed.nodes.filter(n=>n.kind==='component').length,raw_sha256:hash(seedBytes),screenshots:work,checks:['published raw bytes','public/private boundary','component index','quote + locator + hash + timestamp','captured excerpt','drawer focus trap','tabs','all network nodes and relationships','keyboard relationship evidence','unchanged download','browser draft byte fidelity','publication byte fidelity','mobile overflow','search','no JavaScript errors']},null,2));
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
})().catch(error=>{console.error(error.message);process.exitCode=1});
