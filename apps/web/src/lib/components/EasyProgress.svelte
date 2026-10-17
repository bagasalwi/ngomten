<script lang="ts">
  /**
   * Easy review while the worker prepares a new content: three plain steps (take the source,
   * write the caption, prepare the design), human status text, and a plain-language error with
   * a retry. Derived only from what the page already polls (content status, assets, captions).
   */
  import Icon from "./Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { cn } from "$lib/utils.js";
  import { easyProgress } from "$lib/easy-progress";

  let {
    content,
    assets = [],
    captions = [],
    failureDetail = "",
    retrying = false,
    onRetry = () => {},
  }: {
    content: { sourceType?: string | null; contentStatus?: string | null };
    assets?: Array<{ role?: string | null }>;
    captions?: unknown[];
    /** Technical message of the last failure (audit log), shown under "Detail teknis". */
    failureDetail?: string;
    retrying?: boolean;
    onRetry?: () => Promise<void> | void;
  } = $props();

  const progress = $derived(easyProgress(content, assets, captions));
  const STATE_TEXT: Record<string, string> = { done: "selesai", active: "sedang berjalan", failed: "gagal" };
</script>

<section class="bg-card mx-auto my-4 grid w-full max-w-xl justify-items-center gap-3 rounded-xl border px-6 py-8 text-center" aria-labelledby="easy-progress-title" data-state={progress.failed ? "failed" : "working"}>
  {#if progress.failed}
    <div class="bg-muted text-destructive grid size-12 place-items-center rounded-full" aria-hidden="true"><Icon name="alert-triangle" size={22} /></div>
    <h2 id="easy-progress-title" class="text-lg font-semibold">{progress.title}</h2>
    <p class="max-w-md text-[0.9375rem]" role="alert">{progress.message}</p>
    <div class="flex flex-wrap justify-center gap-2">
      <Button onclick={() => onRetry()} disabled={retrying} aria-busy={retrying}>
        {#if retrying}<Icon name="loader" class="animate-spin" />Menjadwalkan…{:else}<Icon name="refresh" />Coba lagi{/if}
      </Button>
      <Button variant="outline" href="/content/new">Pakai sumber lain</Button>
    </div>
    {#if failureDetail}
      <details class="text-muted-foreground max-w-md text-left text-xs">
        <summary class="flex min-h-11 cursor-pointer items-center justify-center">Detail teknis</summary>
        <p class="font-mono [overflow-wrap:anywhere]">{failureDetail}</p>
      </details>
    {/if}
  {:else}
    <div class="bg-muted grid size-12 place-items-center rounded-full" aria-hidden="true"><Icon name="loader" size={22} class="animate-spin" /></div>
    <h2 id="easy-progress-title" class="text-lg font-semibold">Menyiapkan konten…</h2>
    <p class="max-w-md text-[0.9375rem]" role="status" aria-live="polite">{progress.message}</p>
    <div class="bg-primary/15 h-1 w-full max-w-72 overflow-hidden rounded-full" aria-hidden="true"><div class="easy-progress__bar bg-primary h-full w-1/3 rounded-full"></div></div>
  {/if}
  <ol class="mt-2 grid w-full max-w-80 list-none gap-2 p-0 text-left" aria-label="Langkah persiapan">
    {#each progress.steps as step (step.id)}
      <li class={cn("flex items-center gap-2.5 text-sm font-medium", step.state === "failed" ? "text-destructive" : step.state === "active" || step.state === "done" ? "text-foreground" : "text-muted-foreground")} data-state={step.state} aria-current={step.state === "active" ? "step" : undefined}>
        <span class={cn("grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]",
          step.state === "done" && "border-foreground bg-foreground text-background",
          step.state === "active" && "border-foreground shadow-[inset_0_0_0_3px_var(--card),inset_0_0_0_10px_var(--foreground)]",
          step.state === "failed" && "border-destructive bg-destructive text-white")} aria-hidden="true">
          {#if step.state === "done"}<Icon name="check" size={13} />{:else if step.state === "failed"}<Icon name="close" size={13} />{/if}
        </span>
        <span>{step.label}</span>
        <span class="sr-only">{STATE_TEXT[step.state] || "menunggu"}</span>
      </li>
    {/each}
  </ol>
  {#if !progress.failed}<p class="text-muted-foreground text-xs">Biasanya 1–2 menit. Editor muncul sendiri di halaman ini saat selesai, jadi halaman ini boleh ditinggal.</p>{/if}
</section>

<style>
  .easy-progress__bar { animation: easy-progress 1.1s ease-in-out infinite; }
  @keyframes easy-progress { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
  @media (prefers-reduced-motion: reduce) { .easy-progress__bar { animation: none; width: 100%; } }
</style>
