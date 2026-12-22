import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

import { openTask, openTaskAdvanced } from "./helpers/studio-tasks";
// The title's typography sits in the title card's "Opsi lanjutan" (task Judul).
const openTitleOptions = async (page: any) => { await openTaskAdvanced(page, 'Judul'); await page.evaluate(() => document.querySelectorAll('details.title-advanced').forEach((d) => { (d as HTMLDetailsElement).open = true; })); };
/** Opens a task's "Opsi lanjutan" and the folded group named `summary` in it. */
const openGroup = async (page: any, task: string, summary: string) => { await openTaskAdvanced(page, task); await page.locator('summary').filter({hasText:summary}).first().evaluate((el:HTMLElement) => { (el.parentElement as HTMLDetailsElement).open = true; }); };
test("Create identity, carousel workspace, and non-sticky downloads work across viewports", async () => {
  const root = resolve("apps/web"), prefix = "editor-validation";
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  let fixture: any = {
    content: { id: "fixture", title: "Cerita di balik layar", sourceType: "text", contentStatus: "editing" },
    outputs: [{ id: "carousel", type: "carousel", templateId: "tmpl_classic_white_images", name: "Carousel", status: "draft", config: { imageMode: "carousel" } }],
    slides: [
      { id: "slide-1", outputId: "carousel", position: 1, templateSlideType: "cover", content: { title: "Cerita di balik layar", badge: "FILM", subtitle: "Dari naskah ke layar lebar", image: "image" }, styleOverrides: {} },
      { id: "slide-2", outputId: "carousel", position: 2, templateSlideType: "textImage", content: { title: "STALE TITLE", headline: "STALE HEADLINE", heading: "Detail yang membuat cerita hidup", body: "Setiap adegan dimulai dari sebuah gagasan.", image: "image" }, styleOverrides: {} },
    ],
    assets: [{ id: "image", role: "source", type: "image", storageKey: "fixture.svg", originalFilename: "fixture.svg" }], captions: [],
    metadata: [{ key: "title", value: "Another", confidence: 1 }, { key: "entity_type", value: "anime", confidence: 1 }, { key: "genre_status", value: "Season 1", confidence: 1 }],
    templates: [{id:"tmpl_news_poster_images",type:"carousel",isActive:true,name:"Mokultur News Poster"},{id:"tmpl_cinema_images",type:"carousel",isActive:true,name:"Mokultur Cinema"},{id:"tmpl_notes_images",type:"carousel",isActive:true,name:"Mokultur Editorial Notes"},{ id: "tmpl_classic_white_images", type: "carousel", isActive: true, name: "Classic White" }, { id: "tmpl_spotlight_images", type: "carousel", isActive: true, name: "Spotlight" }],
  };
  await write('nav.ts', 'export const invalidateAll = async () => { await (window as any).__refresh?.(); }; export const goto = async (url: string) => { (window as any).__goto = url; }; export const replaceState = (url: string | URL) => { (window as any).__replaced = String(url); }; export const afterNavigate = (fn: (nav: unknown) => void) => { queueMicrotask(() => fn({})); };');
  await write('stores.ts', 'import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = Object.assign(writable(false), { check: async () => false }); export const page = writable({data:{user:{role:"editor"}},url:new URL("http://localhost/content/fixture")});');
  // The layout's shell reads SvelteKit's environment and page state (pwa.ts, AppSidebar).
  await write('env.ts', 'export const dev = false; export const browser = true; export const building = false; export const version = "test";');
  await write('state.ts', 'export const page = { data: { user: { role: "editor" } }, url: new URL("http://localhost/content/fixture"), params: {}, route: { id: null }, status: 200, error: null, form: null, state: {} }; export const navigating = { from: null, to: null, type: null, willUnload: null, delta: null, complete: null }; export const updated = { current: false, check: async () => false };');
  await write('svelte', `<script lang="ts">
    import Login from './src/routes/login/+page.svelte'; import Layout from './src/routes/+layout.svelte'; import Settings from './src/routes/settings/+page.svelte'; import Catalog from './src/routes/templates/+page.svelte'; import Dashboard from './src/routes/dashboard/+page.svelte'; import Assets from './src/routes/assets/+page.svelte'; import Detail from './src/routes/content/[id]/+page.svelte'; import Create from './src/routes/content/new/+page.svelte'; import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    let data = ${JSON.stringify(fixture)};
    (window as any).__refresh = async () => { data = await (await fetch('/api/content/fixture')).json(); };
    const mode = new URLSearchParams(location.search).get('mode');
  </script>
  <Layout data={{user:{role:"editor",username:"editor"}}}>
  {#if mode === 'login'}<Login data={{redirectTo:'/dashboard'}} form={null}/>
  {:else if mode === 'settings'}<Settings data={{socialAccounts:[],envConfig:{publicAppUrl:'http://localhost'},aiConfig:{}}} />
  {:else if mode === 'catalog'}<Catalog data={{templates:data.templates}} />
  {:else if mode === 'dashboard'}<Dashboard data={{contents:[],counts:{all:0,draft:0,generated:0,rendered:0},renderedOutputs:0,activeJobs:0,recentJobs:[]}} />
  {:else if mode === 'assets'}<Assets data={{assets:[]}} />
  {:else if mode === 'create'}<Create />
  {:else if mode === 'video'}<CanvaEditor content={data.content} output={{id:'video',type:'video',templateId:'tmpl_reels_card',config:{layoutStyle:'reels-card',headline:'Cerita di balik layar',mediaAssetId:'image'}}} assets={data.assets} pendingRender={{type:'video'}} onDownloadPendingRender={async () => { (window as any).__download = true; }} onUploadPendingRender={async () => {}} onSave={async () => {}} onRender={async () => {}} />
  {:else}<Detail {data} />{/if}
  </Layout>`);
  await write('ts', `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, {target:document.getElementById('app')!});`);
  await write('html', `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write('vite.ts', `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{'$lib':${JSON.stringify(resolve(root,'src/lib'))},'$app/navigation':${JSON.stringify(resolve(root,`${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root,`${prefix}.stores.ts`))},'$app/environment':${JSON.stringify(resolve(root,`${prefix}.env.ts`))},'$app/state':${JSON.stringify(resolve(root,`${prefix}.state.ts`))}}},server:{host:'127.0.0.1',port:3138,strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH}:{}), args:['--no-sandbox']});
  const errors: string[] = [];
  try {
    for(let i=0;i<60;i++){ try {if((await fetch(`http://localhost:3138/${prefix}.html`)).ok) break;}catch{} await Bun.sleep(500); }
    const page = await browser.newPage({viewport:{width:1440,height:1000}});
    page.on('pageerror', (e: Error) => { errors.push(e.message); console.log('Browser error:',e.message); });
    const requests: any[] = [];
    await page.route('**/api/**', async (route: any) => {
      const req = route.request(), url = new URL(req.url());
      if(url.pathname.includes('/storage/')) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/><circle cx="540" cy="500" r="280" fill="#bd9b74"/></svg>'});
      if(req.method()==='PATCH' && url.pathname==='/api/outputs/carousel') { fixture.outputs[0]={...fixture.outputs[0],...req.postDataJSON()};return route.fulfill({json:{success:true}}); }
      if(req.method()==='PATCH' && url.pathname.includes('/slides/')) { const body=req.postDataJSON(); const id=url.pathname.split('/').pop(); fixture.slides=fixture.slides.map((s:any)=>s.id===id?{...s,...body}:s); return route.fulfill({json:{success:true}}); }
      if(req.method()==='POST' && url.pathname==='/api/content') { requests.push(req.headers()['content-type'].includes('json') ? req.postDataJSON() : req.postData()); return route.fulfill({status:201,json:{content:{id:'new'},created:true}}); }
      if(req.method()==='PATCH' && url.pathname==='/api/content/fixture') { requests.push(req.postDataJSON()); return route.fulfill({json:{success:true}}); }
      if(req.method()==='POST' && url.pathname.endsWith('/duplicate')) { const id=url.pathname.split('/').at(-2); const slide={...structuredClone(fixture.slides.find((s:any)=>s.id===id)),id:'duplicate',position:fixture.slides.length+1}; fixture.slides.push(slide); return route.fulfill({json:{slide}}); }
      if(url.pathname.endsWith('/reorder')) { req.postDataJSON().slideIds.forEach((id:string,i:number)=>fixture.slides.find((s:any)=>s.id===id).position=i+1); return route.fulfill({json:{success:true}}); }
      if(req.method()==='DELETE') {fixture.slides=fixture.slides.filter((s:any)=>s.id!==url.pathname.split('/').pop());return route.fulfill({json:{success:true}});}
      return route.fulfill({json:fixture});
    });
    await page.goto(`http://localhost:3138/${prefix}.html`);
    await page.locator('.carousel-preview iframe').waitFor();
    expect(await page.getByRole('button',{name:'Pilih halaman 1',exact:true}).getAttribute('aria-pressed')).toBe('true');
    await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).click();
    await page.locator('#slide-field-4').fill('Judul yang diperbarui');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].content.heading).toBe('Judul yang diperbarui');
    await page.locator('#slide-field-4').pressSequentially(' terbaru', {delay:10});
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].content.heading).toBe('Judul yang diperbarui terbaru');
    const art = page.frameLocator('.carousel-preview iframe');
    await art.locator('h1').filter({hasText:'Judul yang diperbarui terbaru'}).waitFor();
    // The size is in the title card itself, from the size the design draws; an exact size turns the automatic fit off.
    await page.getByLabel('Ukuran pas otomatis',{exact:true}).filter({visible:true}).uncheck();
    await page.getByRole('slider',{name:'Ukuran judul',exact:true}).fill('84');
    // The rest of the title's typography lives in its "Opsi lanjutan".
    await openTitleOptions(page);
    await page.getByLabel('Perataan judul',{exact:true}).selectOption('right');
    await page.getByLabel('Warna judul lain',{exact:true}).fill('#a32332');
    await page.getByLabel('Ketebalan judul',{exact:true}).selectOption('400');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    await page.waitForTimeout(100);
    expect(fixture.slides[1].styleOverrides.headline.fontSize).toBe(84);
    expect(fixture.slides[1].styleOverrides.headline.autoFit).toBe(false);
    expect(fixture.slides[1].styleOverrides.headline.fontWeight).toBe(400);
    const textStyle = await art.locator('h1').evaluate((el:HTMLElement)=>({color:getComputedStyle(el).color,align:getComputedStyle(el).textAlign}));
    expect(textStyle).toEqual({color:'rgb(163, 35, 50)',align:'right'});
    await page.reload();
    await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).click();
    expect(await page.locator('#slide-field-4').inputValue()).toBe('Judul yang diperbarui terbaru');
    await openTitleOptions(page);
    // The title card's slider is the one size control.
    expect(await page.getByRole('slider',{name:/^Ukuran judul/}).inputValue()).toBe('84');
    await openTask(page, 'Gambar');
    // The page's photos: the focus pad moves the crop (Shift+arrow = 10%).
    const pad = page.getByRole('slider',{name:/fokus foto utama/i});
    await pad.press('Shift+ArrowRight'); await pad.press('Shift+ArrowRight');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].content.cropX).toBe(70);
    await openTaskAdvanced(page, 'Gambar');
    await page.getByLabel('Framing gambar').selectOption('contain');
    await openTask(page, 'Warna');
    await page.getByLabel('Kode warna kanvas',{exact:true}).fill('f2ede3');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.mediaFit).toBe('contain');
    expect(fixture.slides[1].styleOverrides.backgroundColor).toBe('#F2EDE3');
    expect(await page.getByLabel('Warna kanvas',{exact:true}).inputValue()).toBe('#f2ede3');
    await openTask(page, 'Template');
    // Templates are cards (TemplateGallery): a click switches.
    await page.getByRole('button',{name:/^Pakai template .*Cinema$/}).click();
    await page.waitForFunction(()=>document.querySelector('.carousel-preview iframe')?.getAttribute('srcdoc')?.includes('data-design="cinema"'));
    await page.getByRole('button',{name:/^Pakai template .*Notes$/}).click();
    await page.waitForFunction(()=>document.querySelector('.carousel-preview iframe')?.getAttribute('srcdoc')?.includes('data-design="notes"'));
    await page.getByRole('button',{name:/^Pakai template .*News Poster$/}).click();
    await page.waitForFunction(()=>document.querySelector('.carousel-preview iframe')?.getAttribute('srcdoc')?.includes('data-design="news-poster"'));
    // A template switch is an undo step: Urungkan takes it back, Ulangi brings it again.
    await page.locator('.studio-header').getByRole('button',{name:'Urungkan',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.carousel-preview iframe')?.getAttribute('srcdoc')?.includes('data-design="notes"'));
    expect(fixture.outputs[0].templateId).toBe('tmpl_notes_images');
    await page.locator('.studio-header').getByRole('button',{name:'Ulangi',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.carousel-preview iframe')?.getAttribute('srcdoc')?.includes('data-design="news-poster"'));
    expect(fixture.outputs[0].templateId).toBe('tmpl_news_poster_images');
    await openTitleOptions(page);
    await page.getByLabel('Warna penekanan',{exact:true}).fill('#235d92');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.headline.emphasisColor).toBe('#235D92');
    expect(await page.getByLabel('Kode warna penekanan',{exact:true}).inputValue()).toBe('#235D92');
    await page.getByLabel('Font judul',{exact:true}).selectOption('barlow-condensed');
    await page.getByLabel('Ketebalan judul',{exact:true}).selectOption('700');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.headline.fontFamily).toBe('barlow-condensed');
    expect(fixture.slides[1].styleOverrides.headline.fontWeight).toBe(700);
    await page.getByLabel('Latar kotak pada penekanan',{exact:true}).check();
    await page.locator('summary').filter({hasText:'Lanjutan · jarak baris'}).click();
    expect(Number(await page.getByLabel('Jarak baris judul',{exact:true}).getAttribute('min'))).toBe(0.8);
    await page.getByLabel('Jarak antarbaris',{exact:true}).fill('-12');

    await page.getByLabel('Warna background penekanan',{exact:true}).fill('#ffe000');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    const highlightHex = page.getByLabel('Kode warna background penekanan',{exact:true});
    await highlightHex.fill('#a5');
    await highlightHex.blur();
    expect(await highlightHex.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.slides[1].styleOverrides.headline.emphasisBackgroundColor).toBe('#FFE000');
    await highlightHex.fill('#a51d2d');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(await highlightHex.getAttribute('aria-invalid')).toBe('false');
    expect(await highlightHex.inputValue()).toBe('#A51D2D');
    expect(await page.getByLabel('Warna background penekanan',{exact:true}).inputValue()).toBe('#a51d2d');
    await openGroup(page, 'Kategori', 'Kategori');
    await page.getByLabel('Perataan kategori',{exact:true}).selectOption('right');
    await page.getByRole('button',{name:'Tema kategori Merah',exact:true}).click();
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.category).toMatchObject({color:'#FFFFFF',backgroundColor:'#A51D2D',backgroundRadius:0,backgroundEnabled:true,textAlign:'right'});
    expect(await page.getByRole('button',{name:'Tema kategori Merah',exact:true}).getAttribute('aria-pressed')).toBe('true');
    await page.getByRole('button',{name:'Tema kategori Tanpa latar',exact:true}).click();
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.category.backgroundEnabled).toBe(false);
    expect(await page.getByLabel('Pakai background kategori',{exact:true}).isChecked()).toBe(false);
    await page.getByRole('button',{name:'Tema kategori Gelap',exact:true}).click();
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.category).toMatchObject({color:'#FFFFFF',backgroundColor:'#151515',backgroundRadius:100,backgroundEnabled:true,textAlign:'right'});
    await page.reload();
    await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).click();
    await openGroup(page, 'Kategori', 'Kategori');
    expect(await page.getByRole('button',{name:'Tema kategori Gelap',exact:true}).getAttribute('aria-pressed')).toBe('true');
    await page.getByLabel('Sudut kategori',{exact:true}).fill('20');
    expect(await page.getByRole('button',{name:'Tema kategori Gelap',exact:true}).getAttribute('aria-pressed')).toBe('false');
    await page.getByLabel('Pakai background kategori',{exact:true}).uncheck();
    expect(await page.getByLabel('Sudut kategori',{exact:true}).count()).toBe(0);
    await page.getByLabel('Pakai background kategori',{exact:true}).check();
    expect(await page.getByLabel('Sudut kategori',{exact:true}).inputValue()).toBe('20');
    await openGroup(page, 'Sumber', 'Sumber & Copyright');
    await page.getByLabel('Perataan sumber',{exact:true}).selectOption('center');
    await page.getByText('Tersimpan otomatis',{exact:true}).waitFor();
    expect(fixture.slides[1].styleOverrides.category).toMatchObject({textAlign:'right',backgroundRadius:20,backgroundEnabled:true});
    expect(fixture.slides[1].styleOverrides.headline).toMatchObject({emphasisBackgroundEnabled:true,emphasisBackgroundColor:'#A51D2D',lineSpacing:-12});
    expect(fixture.slides[1].styleOverrides.source.textAlign).toBe('center');


    expect(fixture.slides[1].content.heading).toBe('Judul yang diperbarui terbaru');
    await page.getByRole('button',{name:'Duplikat halaman 2',exact:true}).click();
    await page.getByRole('button',{name:'Pilih halaman 3',exact:true}).waitFor();
    await page.getByRole('button',{name:'Pindahkan halaman 3 sebelumnya',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.carousel-slide-card')[1]?.classList.contains('is-selected'));
    expect(fixture.slides.find((s:any)=>s.id==='duplicate').position).toBe(2);
    // Deleting needs no confirmation (a toast offers Urungkan), from the menu or from the selected card.
    page.on('dialog', (dialog: any) => dialog.accept());
    await page.getByRole('button',{name:'Opsi carousel',exact:true}).click();
    await page.getByRole('menuitem',{name:'Hapus halaman ini'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.carousel-slide-card').length===2);
    await page.getByRole('button',{name:'Pilih halaman 2',exact:true}).click();
    await page.getByRole('button',{name:'Hapus halaman 2',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.carousel-slide-card').length===1);
    expect(await page.getByRole('button',{name:'Hapus halaman 1',exact:true}).isDisabled()).toBe(true);
    await page.getByRole('button',{name:'Opsi carousel',exact:true}).click();
    expect(await page.getByRole('menuitem',{name:'Hapus halaman ini'}).count()).toBe(0);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Pilih halaman 1',exact:true}).click();
    await page.getByLabel('Ukuran kanvas').selectOption('1.5');
    await openGroup(page, 'Kategori', 'Kategori');
    // At desktop size the preview sits in the one-screen workspace, not a sticky overlay.
    expect(await page.locator('.carousel-artboard').evaluate((e:HTMLElement)=>getComputedStyle(e.parentElement as HTMLElement).position)).toBe('static');
    await mkdir('docs/validation/editor-workspace',{recursive:true});
    for(const [width,height] of [[1920,1080],[1440,1000],[1024,768],[768,1024],[414,896],[375,812],[320,740]]) {
      await page.setViewportSize({width,height}); await page.locator('.carousel-preview').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      // The editor is a page of its own (no sidebar) and never wider than the window.
      expect(await page.evaluate(()=>{const r=(document.querySelector('.editor-page') as HTMLElement).getBoundingClientRect(); return Math.round(r.left+r.width);})).toBeLessThanOrEqual(width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:`docs/validation/editor-workspace/carousel-${width}.png`,fullPage:true});
    }
    await page.evaluate(()=>document.documentElement.classList.add('dark'));
    await page.screenshot({path:'docs/validation/editor-workspace/carousel-dark.png',fullPage:true});
    // Creation sends the same identity for every transport.
    await page.goto(`http://localhost:3138/${prefix}.html?mode=create`);
    await page.getByRole('button',{name:/^Link/}).click();
    await page.getByText('Opsi lain',{exact:true}).click();
    await page.getByLabel('Judul anime / film / topik').fill('Another');
    await page.getByLabel('Season / Format').selectOption('Season 2');
    // YouTube links are off: a warning, and Mulai stays disabled.
    await page.getByLabel('Link post atau video').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.getByText('Link YouTube sedang tidak bisa dipakai',{exact:false}).waitFor();
    expect(await page.getByRole('button',{name:'Mulai',exact:true}).isDisabled()).toBe(true);
    await page.getByLabel('Link post atau video').fill('https://www.tiktok.com/@mokultur/video/7300000000000000000');
    await page.getByRole('button',{name:'Mulai',exact:true}).click();
    await page.waitForFunction(()=>(window as any).__goto);
    expect(requests.at(-1).workIdentity).toEqual({title:'Another',entityType:'anime',season:'Season 2'});
    await page.getByRole('button',{name:'atau mulai dari teks sumber'}).click();
    await page.getByLabel('Teks sumber',{exact:true}).fill('Materi editorial');
    await page.getByRole('button',{name:'Mulai',exact:true}).click();
    await page.waitForTimeout(100); expect(requests.at(-1).workIdentity.title).toBe('Another');
    await page.getByRole('button',{name:/^Gambar atau video/}).click();
    await page.getByLabel('File dari perangkat').setInputFiles({name:'source.mp4',mimeType:'video/mp4',buffer:Buffer.from('fixture')});
    await page.getByLabel('Referensi').fill('Konteks untuk video');
    await page.getByRole('button',{name:'Mulai',exact:true}).click();
    await page.waitForTimeout(100); expect(requests.at(-1)).toContain('"title":"Another"');
    await page.screenshot({path:'docs/validation/editor-workspace/create-mobile.png',fullPage:true});
    // Existing metadata hydrates and can be saved independently of AI generation.
    await page.goto(`http://localhost:3138/${prefix}.html`);
    // The editor opens the caption as a task beside the design (rail row Caption, desktop).
    await page.setViewportSize({width:1440,height:1000});
    await page.getByRole('button',{name:'Caption',exact:true}).first().click();
    expect(await page.getByLabel('Judul anime / film / topik').inputValue()).toBe('Another');
    // A known identity starts folded, its summary naming the work.
    await page.getByText('Another · Anime').waitFor();
    await page.getByText('Identitas Anime / Film',{exact:true}).click();
    await page.getByLabel('Judul anime / film / topik').fill('Arrival');
    await page.getByLabel('Tipe').selectOption('film');
    await page.getByRole('button',{name:'Simpan identitas',exact:true}).click();
    await page.getByText('Identitas tersimpan',{exact:true}).waitFor();
    expect(requests.at(-1).workIdentity.title).toBe('Arrival');
    await page.goto(`http://localhost:3138/${prefix}.html?mode=video`);
    await page.setViewportSize({width:1280,height:720});
    await page.locator('[data-preview-panel]').waitFor(); await page.waitForTimeout(300);
    const panel=page.locator('[data-preview-panel]');
    expect(['static','relative']).toContain(await panel.evaluate((e:HTMLElement)=>getComputedStyle(e).position));
    const before=await panel.boundingBox();
    await page.getByRole('button',{name:'Unduh ke perangkat',exact:true}).scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const after=await panel.boundingBox();
    expect(after.height).toBeCloseTo(before.height,0);
    await page.getByRole('button',{name:'Unduh ke perangkat',exact:true}).click();
    expect(await page.evaluate(()=>(window as any).__download)).toBe(true);
    await page.screenshot({path:'docs/validation/editor-workspace/download-desktop.png',fullPage:true});
    for (const mode of ['create','settings','catalog','dashboard','assets','login']) {
      await page.goto(`http://localhost:3138/${prefix}.html?mode=${mode}`);
      for (const width of [1920,375]) {
        await page.setViewportSize({width,height:1080});
        await page.waitForTimeout(100);
        // The harness's page store sits on /content/fixture, where the editor is a page of its own (no sidebar).
        expect(await page.evaluate(()=>{const w=(document.querySelector('[data-slot="sidebar-inset"]') || document.querySelector('main')) as HTMLElement; const r=w.getBoundingClientRect(); return Math.round(r.left+r.width);})).toBe(width);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        if (['create','settings','catalog','login'].includes(mode)) await page.screenshot({path:`docs/validation/editor-workspace/${mode}-${width}.png`,fullPage:true});
      }
    }
    expect(errors).toEqual([]);
  } finally { await browser.close(); server.kill(); await Promise.all(files.map(file=>unlink(file))); }
}, 120000);
