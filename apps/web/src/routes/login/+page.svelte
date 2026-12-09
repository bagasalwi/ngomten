<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import Wordmark from "$lib/components/shell/Wordmark.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { untrack } from "svelte";
  import type { PageData, ActionData } from "./$types";

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // The form only seeds the field (after a failed server-side submit).
  let username = $state(untrack(() => form?.username) || "");
  let password = $state("");
  let showPassword = $state(false);
  let isSubmitting = $state(false);
  let clientError = $state("");

  async function handleDirectSubmit(event: SubmitEvent) {
    event.preventDefault();
    isSubmitting = true;
    clientError = "";
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        clientError = result.error || "Username atau password salah.";
        isSubmitting = false;
        return;
      }
      // Success, redirect to dashboard or requested page
      window.location.href = data.redirectTo || "/";
    } catch (err: any) {
      clientError = err.message || "Gagal menghubungkan ke server.";
      isSubmitting = false;
    }
  }
</script>

<svelte:head>
  <title>Masuk · Ngomten</title>
</svelte:head>

<main class="grid min-h-svh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
  <!-- Brand panel: inverted, the same voice as the landing page. -->
  <section class="bg-foreground text-background relative hidden flex-col justify-between overflow-hidden p-10 lg:flex" aria-label="Ngomten">
    <a href="/" class="text-background w-fit no-underline [--mark-n:var(--foreground)]" aria-label="Ngomten, halaman depan"><Wordmark class="text-2xl" /></a>
    <div class="relative z-10 grid max-w-xl gap-5">
      <span class="font-mono text-xs tracking-[.08em] uppercase opacity-60">Content studio</span>
      <p class="mb-4 font-serif text-5xl leading-[1.05] font-normal tracking-tight text-balance xl:text-6xl">Kelola kontenmu dalam <em class="pen-line font-semibold">satu ruang.</em></p>
      <p class="mb-4 max-w-md text-base leading-relaxed opacity-70">Dari link, foto, atau video jadi Reels, carousel, dan post. Render dan simpan dalam satu klik.</p>
    </div>
    <!-- The three frames the editor makes: 9:16, 4:5 and 1:1. -->
    <div class="pointer-events-none absolute right-10 bottom-24 flex items-end gap-4 opacity-25" aria-hidden="true">
      <span class="border-background block h-40 w-[90px] rounded-xl border-2"></span>
      <span class="border-background block h-[150px] w-[120px] rounded-xl border-2"></span>
      <span class="border-background block size-[120px] rounded-xl border-2 border-dashed"></span>
    </div>
    <p class="mb-4 relative z-10 text-sm opacity-60">Ngomten · open source (AGPL-3.0)</p>
  </section>

  <section class="flex flex-col gap-10 p-6 md:p-10">
    <div class="flex items-center justify-between gap-4">
      <a href="/" class="text-foreground no-underline lg:invisible" aria-label="Ngomten, halaman depan"><Wordmark class="text-2xl" /></a>
      <a href="/" class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm no-underline"><Icon name="arrow-left" size={15} />Halaman depan</a>
    </div>

    <div class="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8">
      <div class="grid gap-2">
        <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Masuk ke <em class="font-semibold">workspace</em></h1>
        <p class="mb-4 text-muted-foreground text-sm">Masukkan akun yang dibuat admin workspace untuk membuka dashboard.</p>
      </div>

      <form onsubmit={handleDirectSubmit} method="POST" class="grid gap-5">
        <input type="hidden" name="redirectTo" value={data.redirectTo} />

        {#if clientError || form?.error}
          <Alert.Root variant="destructive">
            <Icon name="x-circle" />
            <Alert.Description>{clientError || form?.error}</Alert.Description>
          </Alert.Root>
        {/if}

        <div class="grid gap-2">
          <Label for="username">Username</Label>
          <Input id="username" name="username" type="text" required bind:value={username} placeholder="nama pengguna" autocomplete="username" class="h-11" />
        </div>

        <div class="grid gap-2">
          <Label for="password">Password</Label>
          <div class="relative">
            <Input id="password" name="password" type={showPassword ? "text" : "password"} required bind:value={password} autocomplete="current-password" class="h-11 pr-11" />
            <Button type="button" variant="ghost" size="icon" class="text-muted-foreground absolute top-1/2 right-1 size-9 -translate-y-1/2" onclick={() => (showPassword = !showPassword)} aria-label="Toggle password visibility" aria-pressed={showPassword} title={showPassword ? "Sembunyikan password" : "Tampilkan password"}>
              <Icon name={showPassword ? "eye-off" : "eye"} />
            </Button>
          </div>
        </div>

        <Button type="submit" class="h-11 w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
          {#if isSubmitting}
            <Icon name="loader" class="animate-spin" />Memverifikasi…
          {:else}
            Masuk
          {/if}
        </Button>
      </form>

      <p class="mb-4 text-muted-foreground flex items-center gap-2 text-xs">
        <Icon name="shield" size={14} />Sesi terenkripsi dan terproteksi
      </p>
    </div>

    <p class="mb-4 text-muted-foreground text-center text-xs lg:hidden">Ngomten · open source (AGPL-3.0)</p>
  </section>
</main>
