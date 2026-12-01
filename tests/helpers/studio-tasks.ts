/**
 * The content editor's task rail (desktop) and bottom bar (phones): one entry per thing in the
 * design (Judul, Kategori, Gambar / Video, …), plus Template and Lainnya. Tests open a task to see
 * its controls; the panel then shows only that task's blocks.
 */
export async function openTask(page: any, name: string | RegExp) {
  for (const container of [".studio-rail", ".studio-mode", ".studio-bottombar"]) {
    const button = page.locator(container).getByRole("button", { name, exact: typeof name === "string" });
    if (await button.count() && await button.first().isVisible()) {
      await button.first().click();
      await page.waitForTimeout(150);
      return;
    }
  }
  // Phones: a task without a slot in the bottom bar is a tile under Semua.
  const all = page.locator('.studio-bottombar [data-task-id="semua"]');
  if (await all.count() && await all.isVisible()) {
    if (!(await page.locator(".studio-all").isVisible())) { await all.click(); await page.waitForTimeout(150); }
    const tile = page.locator(".studio-all").getByRole("button", { name, exact: typeof name === "string" });
    if (await tile.count()) { await tile.first().click(); await page.waitForTimeout(150); return; }
  }
  throw new Error(`Editor task not found: ${name}`);
}

/** Opens a task and shows its "Opsi lanjutan" blocks too. */
export async function openTaskAdvanced(page: any, name: string | RegExp) {
  await openTask(page, name);
  const toggle = page.locator(".studio-adv-toggle");
  if (await toggle.count() && (await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
    await page.waitForTimeout(150);
  }
}

/** Phones: closes the task sheet so the preview can be used again. */
export async function closeTaskSheet(page: any) {
  const done = page.locator(".studio-sheet-head").getByRole("button", { name: "Selesai" });
  if (await done.count() && await done.isVisible()) { await done.click(); await page.waitForTimeout(150); }
}

/**
 * Before a test clicks, fills or focuses a control that sits in another task (hidden by the task
 * filter), opens that task the way a person would: the rail entry of the control's data-task, its
 * "Opsi lanjutan" when the block is advanced, and any folded <details> around it. Controls in no
 * task are under Lainnya. Elements inside preview iframes are left alone.
 */
export function installTaskReveal(page: any) {
  const proto = Object.getPrototypeOf(page.locator("body"));
  if (proto.__taskReveal) return;
  proto.__taskReveal = true;
  for (const method of ["click", "dblclick", "fill", "check", "uncheck", "setChecked", "selectOption", "focus", "press", "pressSequentially", "setInputFiles", "type"]) {
    const original = proto[method];
    if (typeof original !== "function") continue;
    proto[method] = async function (this: any, ...args: any[]) {
      await revealTask(this).catch(() => {});
      return original.apply(this, args);
    };
  }  // Waiting for a control to show: open its task too (only for the default "visible" state).
  const waitFor = proto.waitFor;
  proto.waitFor = async function (this: any, options?: { state?: string }) {
    if (!options?.state || options.state === "visible") await revealTask(this).catch(() => {});
    return waitFor.call(this, options);
  };
}

async function revealTask(locator: any) {
  const target = locator.first();
  if (await target.isVisible().catch(() => true)) return;
  const page = target.page();
  if (!(await page.locator(".studio[data-task-filter]").count())) {
    // The template view (no task filter): leave it through a design task (Lainnya when the editor
    // has one, else the first task that is not Template), then look for the control's own task.
    const left = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLElement>(".studio-rail [data-task-id], .studio-bottombar [data-task-id]")].filter((el) => el.offsetParent && !["semua", "caption"].includes(el.dataset.taskId || "") && !el.textContent?.trim().startsWith("Template"));
      const pick = buttons.find((el) => el.dataset.taskId === "lainnya") || buttons[0];
      pick?.click();
      return Boolean(pick);
    });
    if (!left) return;
    await page.waitForTimeout(120);
    if (await target.isVisible().catch(() => false)) return;
  }
  // Role and label locators skip hidden elements: try each task until the control shows.
  if (!(await target.count())) {
    const buttons = page.locator(".studio-rail [data-task-id]");
    // Not the Template task: its view swaps the panels out (and remounts them on the way back).
    const ids: string[] = await buttons.evaluateAll((els: HTMLElement[]) => els.filter((el) => el.textContent?.trim() !== "Template").map((el) => el.dataset.taskId || ""));
    for (const id of ids) {
      await page.locator(`.studio-rail [data-task-id="${id}"]`).evaluate((el: HTMLElement) => el.click()).catch(() => {});
      await page.waitForTimeout(80);
      if (await target.isVisible().catch(() => false)) return;
      const toggle = page.locator(".studio-adv-toggle");
      if (await toggle.count()) {
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.evaluate((el: HTMLElement) => el.click());
        await page.locator(".studio-inspector__body").evaluate((el: Element) => el.querySelectorAll("details").forEach((d) => { (d as HTMLDetailsElement).open = true; }));
        await page.waitForTimeout(80);
        if (await target.isVisible().catch(() => false)) return;
      }
    }
    return;
  }
  const owner = await target.evaluate((el: Element) => {
    if (el.ownerDocument !== window.top?.document) return null;
    if (!document.querySelector(".studio[data-task-filter]")) return null;
    const marked = el.closest("[data-task]") as HTMLElement | null;
    return { id: marked?.dataset.task?.split(/\s+/)[0] || "lainnya", adv: Boolean(marked?.hasAttribute("data-task-adv")) };
  }, undefined, { timeout: 5000 });
  if (!owner) return;
  for (const container of [".studio-rail", ".studio-mode", ".studio-bottombar"]) {
    const button = page.locator(`${container} [data-task-id="${owner.id}"]`);
    if (await button.count() && await button.first().isVisible()) {
      if ((await button.first().getAttribute("aria-pressed")) !== "true") await button.first().evaluate((el: HTMLElement) => el.click());
      break;
    }
  }
  await page.waitForTimeout(120);
  if (owner.adv) {
    const toggle = page.locator(".studio-adv-toggle");
    if (await toggle.count() && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.evaluate((el: HTMLElement) => el.click());
  }
  await target.evaluate((el: Element) => { for (let up = el.parentElement; up; up = up.parentElement) if (up instanceof HTMLDetailsElement) up.open = true; });
  await page.waitForTimeout(120);
}
