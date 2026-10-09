import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { renderImageSlideHtml, resolveEditorialStyles, validateEditorialStyleOverrides } from "../packages/template-engine/src";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

test("decoration settings preserve false and zero and reject invalid inputs", () => {
  const input={category:{backgroundEnabled:false,backgroundRadius:0,textAlign:'right'},headline:{lineSpacing:-12,emphasisBackgroundEnabled:true,emphasisBackgroundColor:'#ffe000'},source:{textAlign:'center'}};
  expect(validateEditorialStyleOverrides(input)).toBeNull();
  const style=resolveEditorialStyles(input,'news-poster');
  expect(style.category.backgroundEnabled).toBe(false);
  expect(style.category.backgroundRadius).toBe(0);
  expect(style.headline.emphasisBackgroundColor).toBe('#FFE000');
  expect(resolveEditorialStyles({headline:{lineHeight:0.8,lineSpacing:-20,emphasisBackgroundEnabled:true}},'news-poster').headline).toMatchObject({lineHeight:0.8,lineSpacing:-20});
  expect(resolveEditorialStyles({headline:{lineHeight:1.8,emphasisBackgroundEnabled:true}},'news-poster').headline.lineHeight).toBe(1.8);
  expect(resolveEditorialStyles({headline:{lineHeight:0.8,emphasisBackgroundEnabled:false}},'news-poster').headline.lineHeight).toBe(0.8);

  for(const invalid of [{category:{backgroundEnabled:'false'}},{category:{backgroundRadius:-1}},{category:{backgroundRadius:101}},{category:{backgroundRadius:'bad'}},{headline:{lineSpacing:-61}},{headline:{lineSpacing:101}},{headline:{lineSpacing:'bad'}},{headline:{emphasisBackgroundEnabled:1}},{headline:{emphasisBackgroundColor:'red;display:none'}},{source:{textAlign:'justify'}}]) expect(validateEditorialStyleOverrides(invalid)).not.toBeNull();
});

test("category alignment/background and inline-only highlights render across image templates", async () => {
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1080,height:1350}});
    await page.route('https://fonts.googleapis.com/**',(route:any)=>route.abort());
    const branding={logoUrl:`data:image/png;base64,${Buffer.from(await Bun.file('apps/web/static/logos/logo-mokultur.png').arrayBuffer()).toString('base64')}`,footerUrl:`data:image/png;base64,${Buffer.from(await Bun.file('apps/web/static/logos/footer-mokultur.png').arrayBuffer()).toString('base64')}`};
    const content={title:'Judul biasa **Bagian penting yang melintasi beberapa baris pada poster** akhir judul',badge:' FILM , , ANIME, ',source:'Sumber: dokumentasi resmi',facts:'A: Satu\nB: Dua\nC: Tiga\nD: Empat'};
    for(const design of ['classic','spotlight','news-new','fact-card','cinema','notes','news-poster'] as const) {
      const badge=design==='classic'||design==='spotlight'?'.badge span':design==='news-new'?'.highlight':design==='news-poster'?'.category':'.badge';
      for(const align of ['left','center','right'] as const) {
        const style={category:{textAlign:align,backgroundEnabled:align!=='center',backgroundColor:'#123456',backgroundRadius:12},source:{textAlign:align},headline:{fontSize:72,lineHeight:0.8,emphasisBackgroundEnabled:true,emphasisBackgroundColor:'#ffe000'}};
        await page.setContent(renderImageSlideHtml({...branding,design,slideType:'cover',content,images:{},style}));
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForFunction(()=>document.body.dataset.highlightReady==='true');
        expect(await page.locator(badge).allTextContents()).toEqual(['FILM','ANIME']);
        expect(await page.locator(badge).evaluateAll(nodes => nodes.every(node => getComputedStyle(node).backgroundColor === getComputedStyle(nodes[0]).backgroundColor))).toBe(true);
        const actual=await page.evaluate((badge:string)=>{
          const category=document.querySelector(badge)!;const source=document.querySelector('.source')!;const title=document.querySelector('h1')!;const strong=title.querySelector('strong')!;
          const categoryCss=getComputedStyle(category);const row=category.parentElement!;
          const box=category.getBoundingClientRect(),last=row.lastElementChild!.getBoundingClientRect(),parent=row.getBoundingClientRect();
          return {source:getComputedStyle(source).textAlign,background:categoryCss.backgroundColor,radius:parseFloat(categoryCss.borderRadius),title:getComputedStyle(title).backgroundColor,highlight:title.querySelector('.editorial-highlight-layer rect')?.getAttribute('fill'),layer:getComputedStyle(title.querySelector('.editorial-highlight-layer')!).zIndex,strongBackground:getComputedStyle(strong).backgroundColor,left:box.left-parent.left,right:parent.right-last.right};
        },badge);
        expect(actual.source).toBe(align);
        expect(actual.background).toBe(align==='center'?'rgba(0, 0, 0, 0)':'rgb(18, 52, 86)');
        expect(actual.radius).toBeCloseTo(12,1);
        expect(actual.title).toBe('rgba(0, 0, 0, 0)');
        expect(actual.highlight).toBe('#FFE000');
        expect(actual.layer).toBe('-1');
        expect(actual.strongBackground).toBe('rgba(0, 0, 0, 0)');
        if(align==='left') expect(actual.left).toBeLessThan(actual.right);
        if(align==='right') expect(actual.right).toBeLessThan(actual.left);
        if(align==='center') expect(Math.abs(actual.left-actual.right)).toBeLessThan(2);
      }
    }
    await mkdir('docs/validation/news-poster',{recursive:true});
    for(const width of [1080,360]) {
      await page.setViewportSize({width,height:width*1.25});
      await page.setContent(renderImageSlideHtml({...branding,design:'news-poster',slideType:'cover',content,images:{},style:{category:{textAlign:'right',backgroundColor:'#123456',color:'#FFFFFF',backgroundRadius:20},source:{textAlign:'left'},headline:{lineSpacing:-12,emphasisBackgroundEnabled:true,emphasisBackgroundColor:'#ffe000'}}}));
      await page.waitForFunction(()=>document.body.dataset.layoutReady==='true' && document.body.dataset.highlightReady==='true');
      expect(await page.locator('h1 strong').evaluate((e:HTMLElement)=>e.getClientRects().length)).toBeGreaterThan(1);
      expect(await page.locator('h1 strong').evaluate((e:HTMLElement)=>getComputedStyle(e).boxDecorationBreak)).toBe('clone');
      expect(await page.locator('.editorial-highlight-layer rect').count()).toBeGreaterThan(1);
      await page.screenshot({path:`docs/validation/news-poster/decorations-${width}.png`});
    }
  } finally {await browser.close();}
},60000);
