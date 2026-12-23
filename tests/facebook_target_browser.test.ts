import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Facebook beside Instagram on the three screens that know it: Buat post, Publikasi and Akun publikasi. */
const PORT = 3151, NAME = "facebook-target-validation";
const root = resolve("apps/web"), files: string[] = [], shots = process.env.FACEBOOK_SHOTS;
let server: any, browser: any;
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("ts", `
    import { createRawSnippet, mount } from 'svelte';
    import PostWizard from './src/lib/components/publish/PostWizard.svelte';
    import Posts from './src/routes/posts/+page.svelte';
    import Accounts from './src/routes/publishing/+page.svelte';
    import ConfirmHost from './src/lib/components/ConfirmHost.svelte';
    import './src/app.css';
    const query = new URLSearchParams(location.search), target = document.getElementById('app')!;
    if (query.has('dark')) document.documentElement.classList.add('dark');
    const token = { connection: 'meta_token', pageName: 'Ngobrolin Kultur' };
    const session = query.has('session');
    const ig = { id: 'ig', platform: 'instagram', username: 'ngobrolinkultur', displayName: 'Ngobrolin Kultur', status: 'active', metadata: session ? { connection: 'session' } : token, credentialExpiresAt: null, lastPublishedAt: null };
    const fb = { id: 'fb', platform: 'facebook', username: 'Ngobrolin Kultur', displayName: 'Ngobrolin Kultur', status: 'active', metadata: token, credentialExpiresAt: null, lastPublishedAt: null };
    const accounts = query.has('nofb') ? [ig] : [ig, fb];
    const video = { storageKey: 'uji.mp4', mimeType: 'video/mp4', width: 1080, height: 1920, duration: 20, bytes: 1000000 };
    const picture = (n: number) => ({ storageKey: 'uji-' + n + '.png', mimeType: 'image/png', width: 1080, height: 1350, bytes: 100000 });
    const view = query.get('view');
    mount(ConfirmHost, { target: document.body });
    if (view === 'posts') {
      const row = (extra: any) => ({ id: 'pub_1', platform: 'instagram', status: 'published', attempts: 1, postUrl: 'https://www.instagram.com/p/A/', error: null, publishedAt: '2026-12-21T10:14:00Z', scheduledAt: null, options: { kind: 'reels' }, outputId: 'o', manual: false, ...extra });
      const post = (id: string, targets: any[], extra: any = {}) => ({ id, caption: 'Post ' + id, kind: 'reels', manual: false, sendTo: id === 'live' ? ['facebook'] : id === 'fbonly' ? ['instagram'] : id === 'tiktok' ? ['instagram', 'facebook'] : [], scheduledAt: null, createdAt: '2026-12-21T10:00:00Z', files: [video], targets, ...extra });
      const meta = { connection: 'meta_token', storyUnsupported: false };
      mount(Posts, { target, props: { data: {
        sendAccounts: { instagram: query.has('noig') ? null : '@ngobrolinkultur', facebook: 'Ngobrolin Kultur' }, accounts, storyAccounts: { instagram: { ...meta, username: 'ngobrolinkultur', page: null }, facebook: { ...meta, username: null, page: 'Ngobrolin Kultur' } },
        posts: [
          post('live', [row({}), row({ id: 'pub_s', options: { kind: 'story', storyOf: 'pub_1' } })]),
          post('both', [row({}), row({ id: 'pub_2', platform: 'facebook', postUrl: 'https://www.facebook.com/reel/1/' })]),
          post('unclear', [row({}), row({ id: 'pub_3', platform: 'facebook', status: 'needs_action', postUrl: null, publishedAt: null, updatedAt: new Date().toISOString(), error: 'Facebook tidak menjawab jelas setelah perintah tayang. Cek Halaman sebelum mencoba lagi.' })]),
          post('later', [row({ id: 'pub_4', platform: 'facebook', status: 'queued', postUrl: null, publishedAt: null, options: { kind: 'reels', shareToStory: true, story: { content: 'card', label: 'RILIS' } } })], { scheduledAt: new Date(Date.now() + 7_200_000).toISOString() }),
          post('manual', [row({ manual: true })], { manual: true }),
          post('fbonly', [row({ id: 'pub_5', platform: 'facebook', postUrl: 'https://www.facebook.com/reel/2/' })]),
          post('tiktok', [row({ id: 'pub_6', platform: 'tiktok', postUrl: 'https://www.tiktok.com/@a/video/1', options: {} })]),
        ],
      } } as any });
    } else if (view === 'accounts') {
      mount(Accounts, { target, props: { data: { accounts, enabled: true, tiktokEnabled: true, tiktokWindow: true, instagramWindow: true, held: { fb: 1 }, primaryActionAfterRender: 'download', afterPublish: { deleteFilesSince: null, archiveSince: null, delayDays: 1 }, metaToken: true, metaQuota: { used: 3, limit: 100 } } } as any });
    } else {
      mount(PostWizard, { target, props: {
        accounts, start: 1, onCreated: () => {}, payload: () => ({ outputId: 'out' }), caption: 'Halo #anime',
        files: query.has('photos') ? [picture(1), picture(2)] : query.has('mixed') ? [picture(1), video] : [video],
        media: createRawSnippet(() => ({ render: () => '<p>Media</p>' })),
      } as any });
    }
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  if (shots) await mkdir(shots, { recursive: true });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

const postRow = (page: any, name: string) => page.getByTestId("post-row").filter({ hasText: `Post ${name}` }).first();
const menuOf = (page: any, name: string) => postRow(page, name).getByRole("button", { name: /^Opsi/ }).click();

/** Opens a view; `sent` collects what the page posts to the API. */
async function open(query: string, answers: Record<string, unknown> = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const sent: Array<{ method: string; path: string; body: any }> = [], errors: string[] = [];
  await context.route("**/api/**", (route: any) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() !== "GET") { let body = null; try { body = request.postDataJSON(); } catch { /* no body */ } sent.push({ method: request.method(), path, body }); }
    return route.fulfill({ json: answers[path] ?? {} });
  });
  const page = await context.newPage();
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.goto(`${base}?${query}`);
  await page.locator("#app > *").first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  return { page, sent, errors, close: () => context.close() };
}
/** No sideways scrolling at the widths the design rules name, light and dark. */
async function fits(page: any, name: string) {
  for (const width of [1440, 768, 375]) for (const dark of [false, true]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate((on: boolean) => document.documentElement.classList.toggle("dark", on), dark);
    expect([name, width, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([name, width, 0]);
    if (shots) await page.screenshot({ path: resolve(shots, `${name}-${width}${dark ? "-dark" : ""}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
}
const next = (page: any) => page.getByRole("button", { name: "Lanjut" }).click();

test("Buat post: Facebook is ticked, shares kind, caption and Story, and is sent as its own target", async () => {
  const { page, sent, errors, close } = await open("", { "/api/social/posts": { post: { id: "sp" } } });
  expect(await page.getByRole("checkbox", { name: "Kirim ke Facebook" }).getAttribute("aria-checked")).toBe("true");
  await page.getByText("Halaman Ngobrolin Kultur").waitFor();
  await page.getByRole("region", { name: "Pilihan Instagram dan Facebook" }).waitFor();
  await page.locator("#ig-collab").fill("@teman");
  await fits(page, "tujuan");
  await next(page); await next(page);
  await page.getByRole("switch").click();
  expect(await page.getByTestId("story-places").innerText()).toContain("Tayang di Story Instagram dan Facebook.");
  await fits(page, "story");
  await next(page); await next(page);
  const summary = await page.getByTestId("post-summary").innerText();
  expect(summary).toContain("Instagram @ngobrolinkultur · Facebook Ngobrolin Kultur");
  expect(summary).toContain("di Instagram dan Facebook");
  await fits(page, "kirim");
  await page.getByTestId("post-submit").click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="post-submit"]')?.textContent?.includes("Mengirim"));
  const { targets, instagramKind } = sent.find((call) => call.path === "/api/social/posts")!.body;
  expect(instagramKind).toBe("reels");
  expect(targets.map((target: any) => target.platform)).toEqual(["instagram", "facebook"]);
  expect(targets[0].options).toMatchObject({ collaborators: ["teman"], shareToFacebook: false, shareToStory: true });
  expect(targets[1].options).toMatchObject({ shareToStory: true, story: { content: "video" } });
  expect(targets[1].options.collaborators).toBeUndefined();
  expect(errors).toEqual([]);
  await close();
}, 90_000);

test("Buat post: Facebook alone, an Instagram session without its own share, and a carousel with a video", async () => {
  const alone = await open("photos");
  await alone.page.getByRole("checkbox", { name: "Kirim ke Instagram" }).click();
  await alone.page.getByRole("region", { name: "Pilihan Facebook" }).waitFor();
  expect(await alone.page.locator("#ig-collab").count()).toBe(0);
  await next(alone.page); await next(alone.page);
  await alone.page.getByRole("switch").click();
  expect(await alone.page.locator("#post-story-hint").getAttribute("placeholder")).toBe("Lihat post lengkapnya di Halaman Ngobrolin Kultur");
  await alone.close();

  const session = await open("session");
  expect(await session.page.getByText("Bagikan juga ke Facebook").count()).toBe(0);
  await session.close();
  // The post sticker is Instagram's: the summary says what Facebook gets instead.
  const both = await open("session&photos");
  await both.page.getByText("Carousel Instagram sementara dimatikan").waitFor();
  await both.page.getByRole("radio", { name: "Foto" }).click();
  await next(both.page); await next(both.page);
  await both.page.getByRole("switch").click();
  await both.page.getByText('di Facebook: Kartu "POST BARU", latar buram').waitFor();
  await next(both.page); await next(both.page);
  expect(await both.page.getByTestId("post-summary").innerText()).toContain('Instagram: Post asli (bisa diketuk) · Facebook: Kartu "POST BARU", latar buram');
  await both.close();
  const without = await open("session&nofb");
  expect(await without.page.getByRole("checkbox", { name: "Kirim ke Facebook" }).count()).toBe(0);
  await without.page.getByText("Pilihan lain").click();
  await without.page.getByText("Bagikan juga ke Facebook").waitFor();
  await without.close();

  const mixed = await open("mixed");
  await mixed.page.getByText("Facebook: carousel berisi video belum bisa dikirim.").waitFor();
  await mixed.page.getByRole("checkbox", { name: "Kirim ke Facebook" }).click();
  expect(await mixed.page.getByText("carousel berisi video").count()).toBe(0);
  expect([...alone.errors, ...session.errors, ...both.errors, ...without.errors, ...mixed.errors]).toEqual([]);
  await mixed.close();
}, 90_000);

test("Publikasi: Kirim ke Facebook or Instagram only where it applies, and a look at the Page before Coba lagi", async () => {
  const { page, sent, errors, close } = await open("view=posts", { "/api/social/posts/live/send": { target: { id: "x" } } });
  // The server says where each post fits (resendRefusal): the other platform, or both from TikTok.
  const offers = async (name: string, on = page) => {
    await menuOf(on, name);
    const items = (await on.getByRole("menuitem", { name: /^Kirim ke/ }).allInnerTexts()).map((text: string) => text.trim());
    await on.keyboard.press("Escape");
    await on.getByRole("menu").waitFor({ state: "detached" });
    return items;
  };
  expect([await offers("live"), await offers("fbonly"), await offers("tiktok"), await offers("both"), await offers("manual")])
    .toEqual([["Kirim ke Facebook"], ["Kirim ke Instagram"], ["Kirim ke Instagram", "Kirim ke Facebook"], [], []]);
  await postRow(page, "later").getByRole("button", { expanded: false }).first().click();
  await page.getByText('Story setelah tayang · Kartu "RILIS", latar buram').waitFor();
  await fits(page, "publikasi");
  await menuOf(page, "live");
  await page.getByTestId("send-facebook").click();
  await page.getByText("Kirim ke Facebook Ngobrolin Kultur?").waitFor();
  expect(sent).toEqual([]);
  await page.getByTestId("confirm-action").click();
  for (let i = 0; i < 40 && !sent.length; i++) await Bun.sleep(50);
  expect(sent).toEqual([{ method: "POST", path: "/api/social/posts/live/send", body: { platform: "facebook" } }]);
  await menuOf(page, "fbonly");
  await page.getByTestId("send-instagram").click();
  await page.getByText("Kirim ke Instagram @ngobrolinkultur?").waitFor();
  await page.getByText("tanpa kolaborator, musik, dan Story").waitFor();
  await page.getByTestId("confirm-action").click();
  for (let i = 0; i < 40 && sent.length < 2; i++) await Bun.sleep(50);
  expect(sent[1]).toEqual({ method: "POST", path: "/api/social/posts/fbonly/send", body: { platform: "instagram" } });
  // Recent trouble is open by itself: its button is right there.
  await postRow(page, "unclear").getByRole("button", { name: "Coba lagi" }).click();
  await page.getByText("Sudah dicek di Facebook?").waitFor();
  await page.getByTestId("confirm-action").click();
  for (let i = 0; i < 40 && sent.length < 3; i++) await Bun.sleep(50);
  expect(sent[2]).toMatchObject({ path: "/api/social/posts/unclear/targets/pub_3/retry", body: { confirmNotPosted: true } });
  expect(errors).toEqual([]);
  await close();
  // Without a usable Instagram account only Facebook is offered.
  const noig = await open("view=posts&noig");
  expect([await offers("live", noig.page), await offers("fbonly", noig.page), await offers("tiktok", noig.page)]).toEqual([["Kirim ke Facebook"], [], ["Kirim ke Facebook"]]);
  await noig.close();
}, 90_000);

test("Akun publikasi: the Page beside Instagram, and Aktifkan from the stored token", async () => {
  const connected = await open("view=accounts");
  const card = connected.page.getByRole("region", { name: /Facebook/ });
  await card.getByText("Terhubung lewat token Meta").waitFor();
  expect(await card.innerText()).not.toContain("@");
  expect(await card.innerText()).not.toContain("Kuota");
  await card.getByText("1 post tertahan").waitFor();
  await fits(connected.page, "akun");
  await connected.close();

  const off = await open("view=accounts&nofb", { "/api/social/facebook/connect": { state: "connected", account: { id: "fb", platform: "facebook", username: "Ngobrolin Kultur", displayName: "Ngobrolin Kultur", status: "active", metadata: { connection: "meta_token" } } } });
  await off.page.getByTestId("facebook-activate").click();
  await off.page.getByRole("region", { name: /Facebook/ }).getByText("Terhubung lewat token Meta").waitFor();
  expect(off.sent.map((call) => call.path)).toEqual(["/api/social/facebook/connect"]);
  await off.close();

  const session = await open("view=accounts&nofb&session");
  await session.page.getByRole("button", { name: "Hubungkan lewat token" }).click();
  await session.page.locator("#ig-token").waitFor();
  expect([...connected.errors, ...off.errors, ...session.errors]).toEqual([]);
  await session.close();
}, 90_000);
