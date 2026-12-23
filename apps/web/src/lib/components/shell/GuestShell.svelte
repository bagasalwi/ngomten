<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Wordmark from "$lib/components/shell/Wordmark.svelte";

  /**
   * The page around signing in (Masuk, Lupa password, Atur password, Amankan akun): the inverted
   * brand panel on wide screens and one narrow column for the form. The column's heading is the
   * caller's (a serif h1 with one italic word, as on the login page).
   */
  let { children, back = { href: "/", label: "Halaman depan" } }: { children: Snippet; back?: { href: string; label: string } | null } = $props();
</script>

<main class="grid min-h-svh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
  <!-- Brand panel: inverted, the same voice as the landing page. -->
  <section class="bg-foreground text-background relative hidden flex-col justify-between overflow-hidden p-10 lg:flex" aria-label="Ngomten">
    <a href="/" class="text-background w-fit no-underline [--mark-n:var(--foreground)]" aria-label="Ngomten, halaman depan"><Wordmark class="text-2xl" /></a>
    <div class="relative z-10 grid max-w-xl gap-5">
      <span class="font-mono text-xs tracking-[.08em] uppercase opacity-60">Studio konten</span>
      <p class="mb-4 font-serif text-5xl leading-[1.05] font-normal tracking-tight text-balance xl:text-6xl">Kelola konten Anda dalam <em class="pen-line font-semibold">satu ruang.</em></p>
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
      {#if back}
        <a href={back.href} class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm no-underline"><Icon name="arrow-left" size={15} />{back.label}</a>
      {/if}
    </div>

    <div class="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8">
      {@render children()}
    </div>

    <p class="mb-4 text-muted-foreground text-center text-xs lg:hidden">Ngomten · open source (AGPL-3.0)</p>
  </section>
</main>
