import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

import { openTask, openTaskAdvanced } from "./helpers/studio-tasks";
test("Desktop content workspace fits viewport and keeps controls reachable", async () => {
  const root = resolve("apps/web"), prefix = "compact-validation";
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  let fixture: any = {
    content: { id: "fixture", title: "Cerita di balik layar", sourceType: "text", contentStatus: "editing" },
    outputs: [{ id: "carousel", type: "carousel", templateId: "tmpl_mokultur_white_images", name: "Carousel", status: "draft", config: { imageMode: "carousel" } }],
    slides: [
      { id: "slide-1", outputId: "carousel", position: 1, templateSlideType: "cover", content: { title: "Cerita di balik layar", badge: "FILM", subtitle: "Dari naskah ke layar lebar", image: "image" }, styleOverrides: {} },
      { id: "slide-2", outputId: "carousel", position: 2, templateSlideType: "textImage", content: { title: "STALE TITLE", headline: "STALE HEADLINE", heading: "Detail yang membuat cerita hidup", body: "Setiap adegan dimulai dari sebuah gagasan.", image: "image" }, styleOverrides: {} },
    ],
    assets: [{ id: "image", role: "source", type: "image", storageKey: "fixture.svg", originalFilename: "fixture.svg", width:1080, height:1350 }], captions: [],
    metadata: [{ key: "title", value: "Another", confidence: 1 }, { key: "entity_type", value: "anime", confidence: 1 }, { key: "genre_status", value: "Season 1", confidence: 1 }],
    templates: [{id:"tmpl_mokultur_news_poster_images",type:"carousel",isActive:true,name:"Mokultur News Poster"},{id:"tmpl_mokultur_cinema_images",type:"carousel",isActive:true,name:"Mokultur Cinema"},{id:"tmpl_mokultur_notes_images",type:"carousel",isActive:true,name:"Mokultur Editorial Notes"},{ id: "tmpl_mokultur_white_images", type: "carousel", isActive: true, name: "Classic White" }, { id: "tmpl_mokultur_spotlight_images", type: "carousel", isActive: true, name: "Spotlight" }],
  };
  await write('nav.ts', 'export const invalidateAll = async () => { await (window as any).__refresh?.(); }; export const goto = async (url: string) => { (window as any).__goto = url; }; export const replaceState = (url: string | URL) => { (window as any).__replaced = String(url); }; export const afterNavigate = (fn: (nav: unknown) => void) => { queueMicrotask(() => fn({})); };');
  await write('stores.ts', 'import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { subscribe: writable(false).subscribe, check: async () => false }; export const page = writable({data:{user:{role:"editor"}},url:new URL("http://localhost/content/fixture")});');
  // The layout's shell reads SvelteKit's environment and page state (pwa.ts, AppSidebar).
  await write('env.ts', 'export const dev = false; export const browser = true; export const building = false; export const version = "test";');
  await write('state.ts', 'export const page = { data: { user: { role: "editor" } }, url: new URL("http://localhost/content/fixture"), params: {}, route: { id: null }, status: 200, error: null, form: null, state: {} }; export const navigating = { from: null, to: null, type: null, willUnload: null, delta: null, complete: null }; export const updated = { current: false, check: async () => false };');
  await write('svelte', `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import Detail from './src/routes/content/[id]/+page.svelte';
    let data = ${JSON.stringify(fixture)};
    (window as any).__refresh = async () => { data = await (await fetch('/api/content/fixture')).json(); };
    const mode = new URLSearchParams(location.search).get('mode');
  </script>
  <Layout data={{user:{role:"editor",username:"editor"}}}>
  {#if mode === 'video'}<Detail data={{...data, outputs:[{id:'video',type:'video',name:'Reels',status:'rendered',templateId:'tmpl_mokultur_reels_card',config:{layoutStyle:'mokultur-reels-card',headline:'Cerita di balik layar',mediaAssetId:'image'}}],assets:[...data.assets,{id:'render',outputId:'video',role:'render',type:'video',mimeType:'video/mp4',storageKey:'render.mp4'}]}} />
  {:else}<Detail {data} />{/if}
  </Layout>`);
  await write('ts', `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, {target:document.getElementById('app')!});`);
  await write('html', `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write('vite.ts', `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{'$lib':${JSON.stringify(resolve(root,'src/lib'))},'$app/navigation':${JSON.stringify(resolve(root,`${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root,`${prefix}.stores.ts`))},'$app/environment':${JSON.stringify(resolve(root,`${prefix}.env.ts`))},'$app/state':${JSON.stringify(resolve(root,`${prefix}.state.ts`))}}},server:{host:'127.0.0.1',port:3142,strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH}:{}), args:['--no-sandbox']});
  const errors: string[] = [];
  try {
    for(let i=0;i<60;i++){ try {if((await fetch(`http://localhost:3142/${prefix}.html`)).ok) break;}catch{} await Bun.sleep(500); }
    const page = await browser.newPage({viewport:{width:1440,height:1000}});
    page.on('pageerror', (e: Error) => { errors.push(e.message); console.log('Browser error:',e.message); });
    await page.route('**/api/**', async (route: any) => {
      const req = route.request(), url = new URL(req.url());
      if(url.pathname.includes('/storage/')) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/><circle cx="540" cy="500" r="280" fill="#bd9b74"/></svg>'});
      if(req.headers().referer?.includes('mode=video')) return route.fulfill({json:{...fixture,outputs:[{id:'video',type:'video',name:'Reels',status:'rendered',templateId:'tmpl_mokultur_reels_card',config:{layoutStyle:'mokultur-reels-card',headline:'Cerita di balik layar',mediaAssetId:'image'}}],assets:[...fixture.assets,{id:'render',outputId:'video',role:'render',type:'video',mimeType:'video/mp4',storageKey:'render.mp4'}]}});
      return route.fulfill({json:fixture});
    });
    await mkdir('/tmp/mokusocial-layout-validation/screenshots', {recursive:true});
    const failures: string[] = [];
    const check = (condition: boolean, message: string) => { if(!condition) failures.push(message); };
    for (const mode of ['', 'video']) {
      for (const [width,height] of [[1440,900],[1366,768],[1280,720],[1024,600],[390,844]]) {
        await page.setViewportSize({width,height});
        await page.goto(`http://localhost:3142/${prefix}.html?mode=${mode}`);
        await page.locator(mode ? '.canva-preview-panel iframe' : '.carousel-preview iframe').waitFor({timeout:10000}).catch(async e=>{await page.screenshot({path:'/tmp/mokusocial-layout-validation/screenshots/failure.png'});console.log(await page.locator('body').innerText());throw e;});
        await page.waitForTimeout(800);
        const geometry = await page.evaluate(() => ({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,panels:Array.from(document.querySelectorAll('.editor-page,.outputs-workspace,.studio,.studio-body,.canva-preview-panel,.carousel-workspace,.carousel-artboard')).map(el=>({class:el.className,top:el.getBoundingClientRect().top,height:el.getBoundingClientRect().height,bottom:el.getBoundingClientRect().bottom}))}));
        console.log(mode || 'carousel',JSON.stringify(geometry));
        check(geometry.scrollWidth<=width, `${mode} ${width} horizontal overflow`);
        if(width>=1200) {
          check(geometry.scrollHeight<=height+1, `${mode} ${width} page overflow`);
          const panel=page.locator(mode ? '.canva-preview-panel' : '.carousel-artboard');
          const canvas=await panel.locator('iframe').first().boundingBox();
          check(!!canvas && canvas.height >= (mode ? 300 : 120), `${mode} ${width} canvas too small`);
          check(await panel.evaluate(el=>el.scrollHeight <= el.clientHeight+2), `${mode} ${width} preview overflow`);
          if(mode) {
            console.log('Reels canvas', width, canvas);
            expect(await page.locator('.studio-inspector').isVisible()).toBe(true);
            const download=await page.getByRole('link',{name:'Download MP4',exact:true}).boundingBox();
            expect(download!.y+download!.height).toBeLessThanOrEqual(height);
            await openTask(page, 'Template');
            expect(await page.locator('.tpl-grid').first().isVisible()).toBe(true);
            await openTaskAdvanced(page, 'Gambar / Video');
            expect(await page.locator('.reels-media').isVisible()).toBe(true);
            if(width === 1280) {
              await page.getByRole('button',{name:'Opsi studio reels',exact:true}).click();
              await page.getByRole('menuitem',{name:'Layar penuh'}).click();
              await page.waitForFunction(() => !!document.fullscreenElement);
              await page.waitForTimeout(250);
              const enlarged = await panel.locator('iframe').first().boundingBox();
              // The editor already fills the window edge to edge: full screen only drops the browser's own bars, so the canvas never shrinks.
              expect(enlarged!.height).toBeGreaterThanOrEqual(canvas!.height);
              await page.screenshot({path:'/tmp/mokusocial-layout-validation/screenshots/video-fullscreen.png'});
              await page.getByRole('button',{name:'Opsi studio reels',exact:true}).click();
              await page.getByRole('menuitem',{name:'Keluar layar penuh'}).click();
              await page.waitForFunction(() => !document.fullscreenElement);
            }
          } else {
            await openTask(page, 'Template');
            check(await page.locator('.carousel-template-panel .tpl-grid').first().isVisible(), `template hidden ${width}`);
            await openTask(page, 'Judul');
            await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).click();
            await page.waitForTimeout(150);
            expect(await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).getAttribute('aria-pressed')).toBe('true');
          }
        }
        await page.screenshot({path:`/tmp/mokusocial-layout-validation/screenshots/${mode || 'carousel'}-${width}.png`,fullPage:true});
      }
    }
    console.log("Layout findings",JSON.stringify(failures));
    expect(failures).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await browser.close(); server.kill(); await Promise.all(files.map(file=>unlink(file))); }
}, 120000);
