/** Final WebP-backed reading, PDF/source synchronization, gestures and exact return. */
import assert from'node:assert/strict';import fs from'node:fs/promises';import path from'node:path';import{createHash}from'node:crypto';import{chromium}from'playwright';import{installFonts,fontsReady}from'./fixtures/fonts.mjs';
const base=process.env.TECHPACK_QA_URL||'http://127.0.0.1:4339',out=process.env.TECHPACK_QA_OUTPUT||'.qa-director/completion/reader';await fs.mkdir(out,{recursive:true});
const entries = JSON.parse(await fs.readFile('src/data/techpacks.json', 'utf8'));
const url = (file, hash) => '/techpacks/' + file + '?v=' + hash.slice(0, 12);
const manifest = entries.map(entry => {
  const style = entry.styleCode + '-' + entry.revision;
  return {
    ...entry,
    pdfUrl: url(style + '.pdf', entry.pdf),
    previewUrl: url('previews/' + style + '.webp', entry.cover),
    pageCount: entry.pages.length,
    pageImages: entry.pages.map((page, i) =>
      url('pages/' + style + '/page-' + String(i + 1).padStart(2, '0') + '.webp', page.image)),
    pagePreviews: entry.pages.map((page, i) =>
      url('reader/' + style + '/page-' + String(i + 1).padStart(2, '0') + '.webp', page.preview)),
  };
});
const sha=b=>createHash('sha256').update(b).digest('hex');let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++};const screenshots=[],errors=[],assets=[];const local=url=>base+new URL(url,'https://aberbach.co').pathname+new URL(url,'https://aberbach.co').search;
check(manifest.length === 15 && manifest.reduce((n, d) => n + d.pageCount, 0) === 136,
  'fifteen styles and 136 document pages');
for (const doc of manifest) {
  const response = await fetch(local(doc.pdfUrl));
  const bytes = Buffer.from(await response.arrayBuffer());
  check(response.ok && /application\/pdf/.test(response.headers.get('content-type')), 'PDF response '+doc.styleCode);
  check(sha(bytes) === doc.pdf, doc.styleCode+' final PDF SHA');
  check((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length===doc.pageCount,doc.styleCode+' PDF page count');
  check(new Set(doc.pageImages).size===doc.pageCount,doc.styleCode+' unique pages');
  const cover = await fetch(local(doc.previewUrl));
  check(cover.ok && /image\/webp/.test(cover.headers.get('content-type')) &&
    sha(Buffer.from(await cover.arrayBuffer())) === doc.cover, 'cover '+doc.styleCode);
  assets.push({style:doc.styleCode,pdfSHA256:doc.pdf,pages:doc.pageCount,revision:doc.revision});
}
const browser=await chromium.launch();const shot=async(p,name)=>{const file=path.join(out,name+'.png');await p.screenshot({path:file});screenshots.push(file)};
async function jump(p,n){const input=p.locator('[data-tp-page]');await input.fill(String(n));await input.press('Enter');await input.blur();const image=p.locator(`.tp-reader-page[data-page="${n}"] img`);await image.waitFor({state:'visible'});await image.evaluate(im=>im.decode());await p.waitForTimeout(90);return image;}
async function swipe(p,c,x,y,dx,dy){const cd=await c.newCDPSession(p);await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=7;i++){await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/7,y:y+dy*i/7}]});await p.waitForTimeout(20)}await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cd.detach();await p.waitForTimeout(150);}
try{
for (const locale of ['en', 'fr', 'es']) {
  const c = await browser.newContext({ viewport: { width: 1024, height: 768 }, reducedMotion:'reduce' });
  await installFonts(c);
  const p = await c.newPage();
  await p.goto(base + (locale === 'en' ? '' : '/'+locale) + '/portfolio/#tech-packs');
  const chapter = p.locator('#tech-packs[data-open]');
  await chapter.waitFor();
  await fontsReady(p);
  for (const doc of manifest) {
    const row = chapter.locator('[data-doc="'+doc.id+'"]');
    const door = row.locator('[data-open-pdf]');
    const button = chapter.locator('[data-pack-target="'+doc.id+'"]');
    // The chapter can still be revealing its controls when data-open is set.
    await button.waitFor({ state: 'visible' });
    const label = (await button.textContent()).trim();
    check(label===doc[locale].category,locale+' category '+doc.id+' expected '+doc[locale].category+' got '+JSON.stringify(label));
    check(await row.locator('h3').textContent()===doc[locale].title,locale+' title '+doc.id);
    check((await row.textContent()).includes(doc[locale].description),locale+' description '+doc.id);
    check(await door.getAttribute('href')===doc.pdfUrl,locale+' PDF '+doc.id);
    check(await door.locator('img').getAttribute('src')===doc.previewUrl,locale+' cover '+doc.id);
    check(await door.getAttribute('data-page-images')===JSON.stringify(doc.pageImages),locale+' images '+doc.id);
    check(await door.getAttribute('data-page-previews')===JSON.stringify(doc.pagePreviews),locale+' previews '+doc.id);
    await button.click();
    check(await door.evaluate(el=>document.activeElement===el),locale+' index targets '+doc.id);
  }
  await p.keyboard.press('Enter');
  await p.locator('[data-reader][open]').waitFor();
  await jump(p,2);
  check(await p.locator('[data-reader-title]').textContent()===manifest.at(-1)[locale].title,locale+' reader');
  await p.keyboard.press('Escape');
  await c.close();
}
for(const[width,height]of[[1440,900],[1280,800],[1024,768],[768,1024],[390,844],[375,812]]){
 const mobile=width<600,c=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1,acceptDownloads:true,reducedMotion:'reduce'});await installFonts(c);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));const requests=[];p.on('request',r=>requests.push(r.url()));await p.goto(base+'/portfolio/#tech-packs');await fontsReady(p);const chapter=p.locator('[data-world="tech-packs"]');await p.waitForFunction(()=>document.querySelector('[data-world="tech-packs"]')?.hasAttribute('data-open'));await p.waitForTimeout(200);
 check(await chapter.locator('.pf-doc').count()===15,width+': all fifteen listed');check(!requests.some(u=>/\/techpacks\/(pages|reader)\/|\.pdf(?:\?|$)/.test(u)),width+': no documents preloaded');await shot(p,`listing-${width}x${height}`);
 const selected=[1440,390].includes(width)?manifest:[manifest[0]];
 for(const doc of selected){const row=chapter.locator(`[data-doc="${doc.id}"]`),door=row.locator('[data-open-pdf]');await row.scrollIntoViewIfNeeded();const saved=await chapter.evaluate(e=>e.scrollTop);check(await row.getAttribute('data-document-revision')===doc.revision,'final document metadata');const before=requests.length;await door.click();const reader=p.locator('[data-reader]');await p.waitForFunction(()=>document.querySelector('[data-reader]')?.open);await jump(p,1);
 check(await reader.locator('object,iframe').count()===0,'reading requires no browser PDF plug-in');check(await reader.locator('.tp-reader-page').count()===doc.pageCount,'all pages mounted in order');check(await p.locator('[data-tp-page]').inputValue()==='1','starts at page 1');check(await p.locator('.tp-reader-page img[src]').count()<doc.pageCount,'distant full-resolution pages are not all activated');
 const scope=await reader.locator('.tp-reader-page img').evaluateAll(is=>is.map(i=>i.dataset.src));check(JSON.stringify(scope)===JSON.stringify(doc.pageImages),'reader uses final corrected WebP revision');check(!requests.slice(before).some(u=>/\.pdf(?:\?|$)/.test(u)),'read without PDF download');check(!requests.slice(before).some(u=>/\/techpacks\/(pages|reader)\//.test(u)&&!u.includes(doc.styleCode)),'only selected document requested');
 if(doc===selected[0])await shot(p,`reader-${width}x${height}`);
 for(let n=1;n<=doc.pageCount;n++){const im=await jump(p,n);check(await p.locator('[data-tp-page]').inputValue()===String(n),doc.styleCode+'/'+width+': page indicator '+n);const state=await im.evaluate(i=>({loaded:i.complete&&i.naturalWidth>0,ratio:i.getBoundingClientRect().width/i.getBoundingClientRect().height,current:i.currentSrc}));check(state.loaded&&Math.abs(state.ratio-3508/2480)<.01,'sharp proportional page '+n);check(state.current.includes(doc.styleCode)&&(/\.png\?v=|\.webp\?v=/).test(state.current),'verified selected image asset');}
 if(width===1440&&doc===manifest[0]){for(const[n,name]of[[2,'fabric-bom'],[4,'construction'],[6,'labels'],[8,'measurement'],[9,'pom']]){await jump(p,n);await shot(p,'document-'+name)}}
 const scroll=reader.locator('.tp-reader-scroll');await scroll.focus();await p.keyboard.press('Home');await p.waitForTimeout(100);check(await p.locator('[data-tp-page]').inputValue()==='1','Home reaches first page');await p.keyboard.press('PageDown');await p.waitForTimeout(100);check(await p.locator('[data-tp-page]').inputValue()==='2','PageDown advances reading');await p.keyboard.press('End');await p.waitForTimeout(100);check(await p.locator('[data-tp-page]').inputValue()===String(doc.pageCount),'End reaches last page');
 await p.locator('[data-tp-fit]').click();check(Number(await scroll.getAttribute('data-zoom'))<=1,'Fit page fits complete artwork');await p.waitForTimeout(60);check(await p.locator('[data-tp-page]').inputValue()===String(doc.pageCount),'Fit page preserves the selected page');check(await reader.locator(`.tp-reader-page[data-page="${doc.pageCount}"]`).evaluate(f=>{const v=f.closest('.tp-reader-scroll').getBoundingClientRect(),r=f.getBoundingClientRect();return r.top>=v.top-2&&r.bottom<=v.bottom+2&&r.left>=v.left-2&&r.right<=v.right+2;}),'Fit page displays the complete selected page inside the reading viewport');await p.locator('[data-tp-in]').click();const zoom=Number(await scroll.getAttribute('data-zoom'));await p.locator('[data-tp-out]').click();check(Number(await scroll.getAttribute('data-zoom'))<zoom,'zoom in/out works');await p.locator('[data-tp-width]').click();check(Number(await scroll.getAttribute('data-zoom'))===1,'Fit width resets zoom');
 if(doc===selected[0]){await jump(p,1);if(mobile){const box=await scroll.boundingBox();const old=await scroll.evaluate(e=>e.scrollTop);await swipe(p,c,width/2,height-100,0,-240);check(await scroll.evaluate(e=>e.scrollTop)>old+80,'native one-finger scrolling while fitted');await jump(p,1);const cd=await c.newCDPSession(p),x=width/2,y=box.y+box.height*.4;await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-30,y},{x:x+30,y}]});for(let i=1;i<=7;i++){await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-30-i*6,y},{x:x+30+i*6,y}]});await p.waitForTimeout(25)}await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cd.detach();check(Number(await scroll.getAttribute('data-zoom'))>1.7,'two-finger document pinch');check(await p.evaluate(()=>visualViewport.scale)===1,'pinch stays inside document reader');const left=await scroll.evaluate(e=>e.scrollLeft);await swipe(p,c,width/2,y,-55,-35);check(await scroll.evaluate(e=>e.scrollLeft)>left+15,'one-finger pan while zoomed');}else{await p.locator('[data-tp-in]').click();await p.locator('[data-tp-in]').click();const box=await scroll.boundingBox(),old=await scroll.evaluate(e=>e.scrollLeft);await p.mouse.move(width/2,box.y+150);await p.mouse.down();await p.mouse.move(width/2-70,box.y+120,{steps:12});await p.mouse.up();check(await scroll.evaluate(e=>e.scrollLeft)>old+20,'desktop drag pans zoomed artwork');await scroll.focus();await p.keyboard.press('+');check(Number(await scroll.getAttribute('data-zoom'))>1.7,'keyboard zoom');}
 await p.locator('[data-tp-width]').click();check(await scroll.evaluate(e=>e.scrollLeft)===0,'Fit restores horizontal origin');
 }
 const link=reader.locator('[data-reader-download]');check(await reader.locator('[data-reader-tab]').getAttribute('href')===local(doc.pdfUrl),'optional Open PDF URL');check(await link.getAttribute('href')===local(doc.pdfUrl),'optional Download PDF URL');const closeBox=await reader.locator('[data-reader-close]').boundingBox();check(closeBox.x>=0&&closeBox.x+closeBox.width<=width+1,'Close stays accessible');
 if([1440,390].includes(width)){const[download]=await Promise.all([p.waitForEvent('download'),link.click()]);check(download.suggestedFilename()===new URL(doc.pdfUrl,base).pathname.split('/').pop(),'download filename');const dest=path.join(out,download.suggestedFilename());await download.saveAs(dest);check(sha(await fs.readFile(dest))===doc.pdf,'download equals final verified PDF');}
 await p.keyboard.press('Escape');await p.waitForTimeout(180);check(!await reader.isVisible()&&await reader.locator('.tp-reader-page').count()===0,'close releases images');check(Math.abs(await chapter.evaluate(e=>e.scrollTop)-saved)<3,'close restores document-list position');check(await door.evaluate(e=>e===document.activeElement),'close restores opener focus');
 }
 check(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),width+': no page overflow');await c.close();
}
check(errors.length===0,'no runtime errors: '+errors.join(';'));await fs.writeFile(path.join(out,'verification.json'),JSON.stringify({checks,assets,viewports:[[1440,900],[1280,800],[1024,768],[768,1024],[390,844],[375,812]],all136PagesReadDesktop:true,all136PagesReadMobile:true,downloadsVerified:30,pinch:'Chromium touch emulation',screenshots,errors},null,2));console.log(checks+' Tech Pack asset, internal reading, gesture, download and return checks passed');
}finally{await browser.close()}
