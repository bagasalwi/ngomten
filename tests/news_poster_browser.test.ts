import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { renderImageSlideHtml, getBuiltInTemplateDefaults } from "../packages/template-engine/src";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

test("News Poster loads its font offline, fits preview, and exports one PNG", async () => {
  const bundle = await Bun.build({ entrypoints: ["apps/web/src/lib/client-renderer.ts"], target: "browser" });
  expect(bundle.success).toBe(true);
  const server = Bun.serve({ port: 0, fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/client.js") return new Response(bundle.outputs[0], { headers: { "Content-Type": "text/javascript" } });
    if (path.startsWith("/logos/")) return new Response(Bun.file(`apps/web/static${path}`));
    return new Response('<!doctype html><html><body></body></html>', { headers: { "Content-Type": "text/html" } });
  }});
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('https://fonts.googleapis.com/**', (route:any) => route.abort());
    await page.goto(server.url.href);
    const image = await page.evaluate(() => { const c=document.createElement('canvas'); c.width=1080;c.height=800;const ctx=c.getContext('2d')!;ctx.fillStyle='#255663';ctx.fillRect(0,0,1080,800);ctx.fillStyle='#DEB479';ctx.fillRect(100,120,420,680);return c.toDataURL(); });
    const content = { title: 'FILM BARU INI BAWA **CERITA BERBEDA** KE LAYAR LEBAR', subtitle: 'Contoh editorial: melihat cerita, karakter, dan dunia dari sudut pandang baru.', badge: 'MOKULTUR NEWS', source: 'Contoh desain · Mokultur', image: 'fixture' };
    const config = getBuiltInTemplateDefaults('tmpl_mokultur_news_poster_images');
    const html = renderImageSlideHtml({ design: 'news-poster', slideType: 'cover', content, images: { primary: image }, style: config.editorialStyle as any, logoUrl: new URL('/logos/logo-mokultur.png',server.url).href, footerUrl: new URL('/logos/footer-mokultur.png',server.url).href });
    await mkdir('docs/validation/news-poster', { recursive: true });
    for (const width of [1080, 360]) {
      await page.setViewportSize({ width, height: width * 1.25 });
      await page.setContent(html);
      await page.waitForFunction(() => document.body.dataset.layoutReady === 'true');
      const layout = await page.evaluate(() => ({ font: document.fonts.check('72px "Lilita One"'), emphasis: getComputedStyle(document.querySelector('h1 strong')!).color, fits: document.querySelector('.copy')!.scrollHeight <= document.querySelector('.copy')!.clientHeight + 1, width: document.documentElement.scrollWidth }));
      expect(layout).toEqual({ font: true, emphasis: 'rgb(173, 23, 28)', fits: true, width });
      await page.screenshot({ path: `docs/validation/news-poster/poster-${width}.png` });
    }
    await page.goto(server.url.href);
    const templates = ['tmpl_mokultur_white_images','tmpl_mokultur_spotlight_images','tmpl_mokultur_cinema_images','tmpl_mokultur_notes_images','tmpl_mokultur_fact_card_images','tmpl_mokultur_news_new_images'].map(id => ({id,config:getBuiltInTemplateDefaults(id)}));
    templates.push({id:'tmpl_mokultur_news_poster_images',config:{editorialStyle:{headline:{fontFamily:'barlow-condensed',fontWeight:700,lineSpacing:-12,emphasisBackgroundEnabled:true,emphasisBackgroundColor:'#FFE000'},category:{textAlign:'right',backgroundRadius:20,backgroundEnabled:false},source:{textAlign:'center'}}}});
    const result = await page.evaluate(async ({ content, config, image, templates }) => {
      const { renderClientCarousel } = await import('/client.js');
      const blobs = await renderClientCarousel({ type:'carousel', templateId:'tmpl_mokultur_news_poster_images', width:1080, height:1350, config, slides:[{id:'one',templateSlideType:'cover',content,styleOverrides:{}}], sources:[{id:'fixture',url:image}], logoUrl:'/logos/logo-mokultur.png',footerUrl:'/logos/footer-mokultur.png',limits:{maxArtifactBytes:25000000} }, () => {});
      const bitmap = await createImageBitmap(blobs[0]);
      const png = await new Promise<string>(resolve => { const reader=new FileReader();reader.onload=()=>resolve(reader.result as string);reader.readAsDataURL(blobs[0]); });
      const otherExports = [];
      for (const template of templates) {
        const exported = await renderClientCarousel({ type:'carousel', templateId:template.id, width:1080, height:1350, config:template.config, slides:[{id:'one',templateSlideType:'cover',content,styleOverrides:{}}], sources:[{id:'fixture',url:image}], logoUrl:'/logos/logo-mokultur.png',footerUrl:'/logos/footer-mokultur.png',limits:{maxArtifactBytes:25000000} }, () => {});
        const dimensions = await createImageBitmap(exported[0]);
        otherExports.push({count:exported.length,width:dimensions.width,height:dimensions.height,size:exported[0].size});
      }
      const ink=[];
      for(const enabled of [false,true]) {
        const [blob]=await renderClientCarousel({type:'carousel',templateId:'tmpl_mokultur_news_poster_images',width:1080,height:1350,config:{editorialStyle:{headline:{fontFamily:'barlow-condensed',fontWeight:700,fontSize:100,autoFit:false,lineHeight:1,lineSpacing:-20,emphasisBackgroundEnabled:enabled,emphasisBackgroundColor:'#FFE000'}}},slides:[{id:'ink',templateSlideType:'cover',content:{...content,title:'BARIS HITAM\n**PENEKANAN**\nBARIS HITAM'},styleOverrides:{}}],sources:[{id:'fixture',url:image}],logoUrl:'/logos/logo-mokultur.png',footerUrl:'/logos/footer-mokultur.png',limits:{maxArtifactBytes:25000000}},()=>{});
        const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0);
        const rgba=ctx.getImageData(0,760,1080,450).data;let black=0,yellow=0;
        for(let i=0;i<rgba.length;i+=4){if(rgba[i]<8&&rgba[i+1]<8&&rgba[i+2]<8)black++;if(rgba[i]>230&&rgba[i+1]>180&&rgba[i+2]<80)yellow++;}
        ink.push({black,yellow});
      }
      return { count:blobs.length,width:bitmap.width,height:bitmap.height,size:blobs[0].size,png,otherExports,ink };
    }, { content, config, image, templates });
    for (const exported of result.otherExports) {
      expect(exported.count).toBe(1);
      expect([exported.width,exported.height]).toEqual([1080,1350]);
      expect(exported.size).toBeGreaterThan(15000);
    }
    expect(result.ink[0].black).toBeGreaterThan(1000);
    expect(result.ink[1].black).toBeGreaterThanOrEqual(result.ink[0].black*.98);
    expect(result.ink[1].yellow).toBeGreaterThan(1000);
    expect(result.count).toBe(1);
    expect([result.width,result.height]).toEqual([1080,1350]);
    expect(result.size).toBeGreaterThan(20000);
    await Bun.write('docs/validation/news-poster/client-export.png',Buffer.from(result.png.split(',')[1],'base64'));
  } finally { await browser.close(); server.stop(true); }
}, 60000);
