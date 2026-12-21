<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import LoginWindow from "$lib/components/LoginWindow.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  type Account = { id: string; platform: "instagram" | "tiktok"; username: string | null; proxyHint?: string | null; [key: string]: unknown };

  /**
   * Connecting TikTok: a login window on the server (Steel) or a pasted session. Used by Akun
   * publikasi's dialog and the TikTok step of Siapkan publikasi. The login keeps polling while
   * `active` is true; when it turns false (dialog closed, step left) the server browser is closed.
   */
  let { current = null, tiktokWindow, active, onconnected, oncancel = undefined, windowOpen = $bindable(false) }: {
    current?: { username: string | null; proxyHint?: string | null } | null;
    tiktokWindow: boolean;
    active: boolean;
    onconnected: (account: Account) => void;
    oncancel?: () => void;
    /** The login window is showing (the dialog widens for it). */
    windowOpen?: boolean;
  } = $props();

  let mode = $state<"window" | "session">(untrack(() => (tiktokWindow ? "window" : "session")));
  let username = $state(untrack(() => current?.username || ""));
  let proxy = $state("");
  let showProxy = $state(untrack(() => Boolean(current?.proxyHint)));
  let session = $state("");
  let idc = $state("");
  let loginId = $state("");
  let viewUrl = $state("");
  let loginState = $state<"idle" | "starting" | "window" | "done">("idle");
  let error = $state("");
  let busy = $state(false);
  $effect(() => { windowOpen = loginState === "window" && Boolean(viewUrl); });

  async function call(url: string, init?: RequestInit) {
    const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, body };
  }
  function connected(account: Account) {
    loginState = "done";
    onconnected(account);
  }
  async function startLogin(event: SubmitEvent) {
    event.preventDefault();
    busy = true; error = ""; loginState = "starting";
    try {
      let { body } = await call("/api/social/tiktok/login", { method: "POST", body: JSON.stringify({ username, proxy: showProxy ? proxy : "" }) });
      // Poll (long poll on the server) until connected, failed, or the caller stops it.
      while (active) {
        if (body.state === "connected") { connected(body.account); return; }
        if (body.state === "failed" || body.state === "timeout" || !body.loginId) { error = body.message || "Login TikTok gagal."; loginState = "idle"; return; }
        loginId = body.loginId;
        if (body.viewUrl) { viewUrl = body.viewUrl; loginState = "window"; }
        body = (await call(`/api/social/tiktok/login/${loginId}`)).body;
      }
      await stop();
    } finally { busy = false; }
  }
  /** Close the server browser of an unfinished login. */
  async function stop() {
    if (!loginId || loginState === "done") return;
    await fetch(`/api/social/tiktok/login/${loginId}`, { method: "DELETE" }).catch(() => {});
    loginId = ""; loginState = "idle";
  }
  $effect(() => { if (!active) untrack(() => void stop()); });
  async function importSession(event: SubmitEvent) {
    event.preventDefault();
    busy = true; error = "";
    try {
      const { body } = await call("/api/social/tiktok/import", { method: "POST", body: JSON.stringify({ username, sessionId: session, targetIdc: idc, proxy: showProxy ? proxy : "" }) });
      if (body.state === "connected") connected(body.account); else error = body.message || "Session TikTok tidak bisa dipakai.";
    } finally { busy = false; }
  }
</script>

<svelte:window onpagehide={() => { if (loginId && loginState !== "done") fetch(`/api/social/tiktok/login/${loginId}`, { method: "DELETE", keepalive: true }).catch(() => {}); }} />

<div class="grid gap-4">
  <div class="bg-muted grid h-9 grid-cols-2 rounded-lg p-[3px]" role="radiogroup" aria-label="Cara menghubungkan">
    {#each [["window", "Login di jendela"], ["session", "Tempel session"]] as const as [id, label] (id)}
      <button type="button" role="radio" aria-checked={mode === id} disabled={loginState === "starting" || loginState === "window" || (id === "window" && !tiktokWindow)} title={id === "window" && !tiktokWindow ? "Belum tersedia di server ini" : undefined} onclick={() => { mode = id; error = ""; }} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
    {/each}
  </div>
  {#if error}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{error}</Alert.Description></Alert.Root>{/if}
  {#if loginState === "window" || loginState === "starting"}
    <div class="grid gap-3">
      {#if viewUrl}
        <p class="text-muted-foreground text-sm">Login di jendela ini: pindai QR dengan aplikasi TikTok, atau pakai email/username. Akun terhubung otomatis begitu login selesai.</p>
        <LoginWindow url={viewUrl} platform="TikTok" />
      {:else}
        <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={16} class="animate-spin" />Menyiapkan browser login…</p>
      {/if}
      <p class="text-muted-foreground text-xs">Jendela berlaku 10 menit dan hanya bisa dibuka dari akun Anda.</p>
    </div>
  {:else if mode === "window"}
    <form class="grid gap-4" onsubmit={startLogin} autocomplete="off">
      <div class="grid gap-2">
        <Label for="tt-username">Username TikTok</Label>
        <Input id="tt-username" bind:value={username} placeholder="namamedia" maxlength={24} required />
        <p class="text-muted-foreground text-xs">Untuk membuat link ke video yang sudah tayang.</p>
      </div>
      {#if showProxy}
        <div class="grid gap-2"><Label for="tt-proxy">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label><Input id="tt-proxy" bind:value={proxy} class="font-mono text-sm" placeholder="http://user:pass@host:port" maxlength={500} /><p class="text-muted-foreground text-xs">Dipakai untuk login dan setiap unggahan akun ini.</p></div>
      {:else}<button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (showProxy = true)}>Pakai proxy</button>{/if}
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {#if oncancel}<Button type="button" variant="ghost" onclick={oncancel}>Batal</Button>{/if}
        <Button type="submit" disabled={busy || !username.trim()}>Buka browser login</Button>
      </div>
    </form>
  {:else}
    <form class="grid gap-4" onsubmit={importSession} autocomplete="off">
      <div class="grid gap-2"><Label for="tt-username2">Username TikTok</Label><Input id="tt-username2" bind:value={username} placeholder="namamedia" maxlength={24} required /></div>
      <div class="grid gap-2"><Label for="tt-session">sessionid</Label><Input id="tt-session" bind:value={session} class="font-mono text-sm" required maxlength={200} /></div>
      <div class="grid gap-2"><Label for="tt-idc">tt-target-idc <span class="text-muted-foreground font-normal">(disarankan)</span></Label><Input id="tt-idc" bind:value={idc} class="font-mono text-sm" placeholder="mis. alisg" maxlength={64} /></div>
      <details class="text-muted-foreground text-xs"><summary class="cursor-pointer">Cara mengambil nilainya</summary><ol class="mt-2 list-decimal ps-5"><li>Login tiktok.com di Chrome/Firefox komputer.</li><li>Buka DevTools (F12) → Application/Storage → Cookies → https://www.tiktok.com.</li><li>Salin nilai <code>sessionid</code> dan <code>tt-target-idc</code>.</li><li>Jangan bagikan nilai ini ke siapa pun: siapa pun yang memegangnya bisa masuk ke akun.</li></ol></details>
      {#if showProxy}
        <div class="grid gap-2"><Label for="tt-proxy2">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label><Input id="tt-proxy2" bind:value={proxy} class="font-mono text-sm" maxlength={500} /></div>
      {:else}<button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (showProxy = true)}>Pakai proxy</button>{/if}
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {#if oncancel}<Button type="button" variant="ghost" onclick={oncancel}>Batal</Button>{/if}
        <Button type="submit" disabled={busy || !username.trim() || session.trim().length < 10}>{busy ? "Memeriksa…" : "Hubungkan"}</Button>
      </div>
    </form>
  {/if}
</div>
