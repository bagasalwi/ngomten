import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** The title field shows bold words in bold; what it saves is still `**kata**`. */
const PORT = 3161, NAME = "bold-field-validation";

test("a title is typed, made bold, pasted and undone without ever showing the marks", async () => {
  const root = resolve("apps/web");
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true,fs:{allow:["../.."]}},cacheDir:"node_modules/.vite-${NAME}"});`);
  await write("svelte", `<script lang="ts">
    import TitleField from './src/lib/components/editor/TitleField.svelte';
    let value = $state(new URLSearchParams(location.search).get('start') ?? '');
    (window as any).title = { get: () => value, set: (next: string) => (value = next) };
  </script>
  <div class="mx-auto grid w-80 gap-6 p-6">
    <TitleField id="judul" {value} onChange={(next) => (value = next)} maxLength={60} placeholder="Tulis judul" suggestion="Saran **AI** di sini" ideas={async () => ({ titles: ["Judul **satu**", "Judul dua"] })} />
    <TitleField id="polos" label="Tanpa tebal" value="" onChange={() => {}} boldButton={false} />
    <input aria-label="Lain" />
  </div>`);
  await write("ts", `import { mount } from 'svelte'; import App from './${NAME}.svelte'; import './src/app.css'; if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark'); mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.BOLD_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(400); }
    const errors: string[] = [];
    const context = await browser.newContext({ viewport: { width: 520, height: 760 } });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(error.message));
    const field = page.getByRole("textbox", { name: "Judul", exact: true }), bold = page.getByRole("button", { name: "B Tebalkan" });
    const saved = () => page.evaluate(() => (window as any).title.get() as string), shown = () => field.innerText(), strong = () => field.locator("strong, b").allInnerTexts();
    const open = async (start = "") => { await page.goto(`${base}?start=${encodeURIComponent(start)}`); await field.waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); }); };
    /** Selects these words of the title, as a person does. */
    const select = (words: string) => field.evaluate((el: HTMLElement, words: string) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) { const node = walker.currentNode as Text, at = node.data.indexOf(words); if (at >= 0) { const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + words.length); el.focus(); const s = getSelection()!; s.removeAllRanges(); s.addRange(range); return; } }
      throw new Error("no such words");
    }, words);

    // What is saved with marks is shown in bold.
    await open("Momen **Ichigo & Aizen** di TYBW");
    expect([await shown(), await strong()]).toEqual(["Momen Ichigo & Aizen di TYBW", ["Ichigo & Aizen"]]);
    expect(await saved()).toBe("Momen **Ichigo & Aizen** di TYBW");
    expect(await field.evaluate((el: HTMLElement) => [getComputedStyle(el).fontWeight, getComputedStyle(el.querySelector("strong")!).fontWeight])).toEqual(["400", "700"]);
    if (shots) await page.screenshot({ path: resolve(shots, "judul.png") });

    // The button: the selection bold, and plain again; the field keeps the cursor.
    await select("di TYBW");
    await bold.click();
    expect(await saved()).toBe("Momen **Ichigo & Aizen** **di TYBW**");
    expect(await field.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
    await expect_(() => bold.getAttribute("aria-pressed"), "true");
    await bold.click();
    expect(await saved()).toBe("Momen **Ichigo & Aizen** di TYBW");
    // No selection: the word at the cursor, by Ctrl + B; between two spaces nothing happens.
    await open("Momen Terakhir  Naruto");
    await select("Terakhir");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Control+b");
    expect(await saved()).toBe("Momen **Terakhir**  Naruto");
    // The browser's own undo and redo.
    await page.keyboard.press("Control+z");
    expect(await saved()).toBe("Momen Terakhir  Naruto");
    await page.keyboard.press("Control+Shift+z");
    expect(await saved()).toBe("Momen **Terakhir**  Naruto");

    // From the keyboard alone: Tab to the button, the selection of the field is what it works on.
    await open("Satu dua tiga");
    await select("dua");
    await bold.focus();
    await page.keyboard.press("Enter");
    expect(await saved()).toBe("Satu **dua** tiga");

    // Typing: plain after bold, marks turn into bold at the second pair, Enter is one line break.
    await open("");
    expect(await field.getAttribute("data-empty")).toBe("true");
    await field.click();
    await page.keyboard.type("Kata **penting** lalu");
    expect([await shown(), await strong(), await saved()]).toEqual(["Kata penting lalu", ["penting"], "Kata **penting** lalu"]);
    await page.keyboard.press("Enter");
    expect(await saved()).toBe("Kata **penting** lalu\n");
    await page.keyboard.type("baris dua");
    expect(await saved()).toBe("Kata **penting** lalu\nbaris dua");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("tiga");
    expect(await saved()).toBe("Kata **penting** lalu\nbaris dua\n\ntiga");
    for (let i = 0; i < 6; i++) await page.keyboard.press("Backspace");
    expect(await saved()).toBe("Kata **penting** lalu\nbaris dua");
    // Emptied: the example text is back.
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    expect([await saved(), await field.getAttribute("data-empty")]).toEqual(["", "true"]);

    // Filled in one go (a test, a password manager, dictation): marks and line breaks are taken as well.
    await field.fill("Trailer 1 vs 2: **apa yang berubah?**\nBaris kedua");
    expect([await saved(), await strong()]).toEqual(["Trailer 1 vs 2: **apa yang berubah?**\nBaris kedua", ["apa yang berubah?"]]);

    // Copied inside the field the words stay bold; what leaves the app has no marks. Paste is text only.
    await open("Halo **dunia** ini");
    await field.focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+c");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Halo dunia ini");
    await page.keyboard.press("End");
    await page.keyboard.type(" ");
    await page.keyboard.press("Control+v");
    expect(await saved()).toBe("Halo **dunia** ini Halo **dunia** ini");
    await page.evaluate(async () => navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob(["dari <web>"], { type: "text/plain" }), "text/html": new Blob(["<h1 style='color:red'>dari &lt;web&gt;</h1>"], { type: "text/html" }) })]));
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+v");
    expect([await saved(), await field.locator("h1, [style*=red]").count()]).toEqual(["dari <web>", 0]);

    // The limit counts what is saved; typing and pasting stop there.
    await open("x".repeat(58));
    await field.click();
    await page.keyboard.press("End");
    await page.keyboard.type("abcdef");
    expect((await saved()).length).toBe(60);
    await page.evaluate(() => navigator.clipboard.writeText("panjang sekali ".repeat(10)));
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+v");
    expect((await saved()).length).toBe(60);

    // Changed from outside (an AI suggestion, undo of the editor): drawn again, the cursor stays.
    await open("Satu dua");
    await field.click();
    await page.keyboard.press("End");
    await page.evaluate(() => (window as any).title.set("Satu **dua** tiga"));
    await expect_(strong, ["dua"]);
    // At the end of a bold word typing goes on in bold, as in any text editor.
    await page.keyboard.type("!");
    expect(await saved()).toBe("Satu **dua!** tiga");
    await page.getByRole("button", { name: /Saran AI: Saran AI di sini/ }).click();
    expect([await saved(), await strong()]).toEqual(["Saran **AI** di sini", ["AI"]]);
    await page.getByRole("button", { name: "Aa Kapital" }).first().click();
    expect(await saved()).toBe("Saran **AI** Di Sini");
    // The editors write into a panel's field through `value`, as into a textarea.
    await field.evaluate((el: any) => { el.value = "Dari **kanvas**"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    expect([await saved(), await strong(), await field.evaluate((el: any) => el.value)]).toEqual(["Dari **kanvas**", ["kanvas"], "Dari **kanvas**"]);
    // A picture without text is not for the field: the editor behind it takes the paste.
    expect(await field.evaluate((el: HTMLElement) => { const data = new DataTransfer(); data.items.add(new File([new Uint8Array([1])], "a.png", { type: "image/png" })); const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }); el.dispatchEvent(event); return event.defaultPrevented; })).toBe(false);
    expect(await saved()).toBe("Dari **kanvas**");
    // Nobody behind it wants it either (no picture place in the design): nothing lands in the title, as in a textarea.
    await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
      canvas.getContext("2d")!.fillRect(0, 0, 4, 4);
      const picture = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
    });
    await field.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Control+v");
    await page.waitForTimeout(300);
    expect([await field.locator("img").count(), await saved()]).toEqual([0, "Dari **kanvas**"]);
    // A phone's keyboard composes a word before it is sure of it: each letter is saved, the nodes stay the keyboard's.
    await open("Halo ");
    await field.click();
    await page.keyboard.press("End");
    const session = await context.newCDPSession(page);
    await session.send("Input.imeSetComposition", { text: "dun", selectionStart: 3, selectionEnd: 3 });
    expect(await saved()).toBe("Halo dun");
    await session.send("Input.insertText", { text: "dunia" });
    expect(await saved()).toBe("Halo dunia");
    // Tebalkan before the field was ever used guesses no word: the cursor goes to the end.
    await open("Satu dua");
    await bold.click();
    expect([await saved(), await field.evaluate((el: HTMLElement) => document.activeElement === el)]).toEqual(["Satu dua", true]);
    await page.keyboard.type(" tiga");
    expect(await saved()).toBe("Satu dua tiga");
    // No page of the app shows the marks, not in the hints either.
    expect(await page.locator("body").innerText()).not.toContain("**");
    // A field without bold is an ordinary one.
    expect(await page.getByLabel("Tanpa tebal").evaluate((el: Element) => el.tagName)).toBe("TEXTAREA");
    expect(errors).toEqual([]);

    async function expect_<T>(read: () => Promise<T>, wanted: T) { for (let i = 0; i < 40; i++) { if (Bun.deepEquals(await read(), wanted)) return; await Bun.sleep(50); } expect(await read()).toEqual(wanted); }
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 90_000);
