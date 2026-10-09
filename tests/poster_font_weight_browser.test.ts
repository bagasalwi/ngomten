import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { EDITORIAL_FONT_IMPORT, renderNewsPosterHtml } from "../packages/template-engine/src";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

test("poster bold changes actual glyphs and Barlow uses distinct embedded weights", async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1080,height:1350}});
    await page.route('https://fonts.googleapis.com/**', (route:any) => route.abort());
    await page.setContent(renderNewsPosterHtml({design:'news-poster',headline:'REGULAR **BOLD**',style:{headline:{fontWeight:400,autoFit:false}}}));
    await page.waitForFunction(()=>document.body.dataset.layoutReady==='true');
    expect(await page.locator('h1 strong').evaluate((e:HTMLElement)=>getComputedStyle(e).fontWeight)).toBe('700');
    const pixels = await page.evaluate(async () => {
      const coverage:Record<string,number>={};
      for (const family of ['Lilita One','Barlow Condensed']) {
        for (const weight of [400,700,900]) {
          const loaded = await document.fonts.load(`${weight} 90px "${family}"`);
          if (!loaded.length) throw new Error(`Font not loaded: ${family}`);
          const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=140;
          const ctx=canvas.getContext('2d')!;ctx.font=`${weight} 90px "${family}"`;ctx.fillText('MIKI MUSIC HISTORY',10,100);
          const rgba=ctx.getImageData(0,0,1500,140).data;
          let ink=0;for(let i=3;i<rgba.length;i+=4) ink+=rgba[i];
          coverage[`${family}-${weight}`]=ink;
        }
      }
      return coverage;
    });
    expect(pixels['Lilita One-700']).toBeGreaterThan(pixels['Lilita One-400']*1.02);
    expect(pixels['Barlow Condensed-700']).toBeGreaterThan(pixels['Barlow Condensed-400']*1.2);
    expect(pixels['Barlow Condensed-900']).toBeGreaterThan(pixels['Barlow Condensed-700']*1.1);
    await mkdir('docs/validation/news-poster',{recursive:true});
    const sample = '22 YEARS LATER, MIKI MATSUBARA’S “STAY WITH ME” MAKES MUSIC HISTORY AGAIN';
    await page.setViewportSize({width:1080,height:950});
    await page.setContent(`<html><head><style>${EDITORIAL_FONT_IMPORT}*{box-sizing:border-box}body{margin:0;padding:40px;color:#111;background:white;font-family:Arial,sans-serif}h1{font-size:26px;margin:0 0 28px}section{padding:22px 0;border-top:1px solid #ddd}h2{font:16px Arial;margin:0 0 12px;color:#555}p{font-size:54px;line-height:1.04;margin:0}b{color:#ad171c}</style></head><body><h1>Perbandingan font judul referensi</h1><section><h2>Lilita One · Regular (400) · bentuk paling mendekati referensi</h2><p style="font-family:'Lilita One';font-weight:400">${sample}</p></section><section><h2>Lilita One · Bold (700) · penebalan browser</h2><p style="font-family:'Lilita One';font-weight:700">${sample}</p></section><section><h2>Barlow Condensed · Black (900) · alternatif bobot asli</h2><p style="font-family:'Barlow Condensed';font-weight:900">${sample}</p></section><section><h2>Barlow Condensed · Regular (400) dan Bold (700)</h2><p style="font-family:'Barlow Condensed';font-weight:400">REGULAR <b>BOLD</b></p></section></body></html>`);
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:'docs/validation/news-poster/font-comparison.png',fullPage:true});
  } finally { await browser.close(); }
},30000);
