<script lang="ts">
  /**
   * One caption option: number and angle, the headline, the opening (or all of it), the sentences
   * the claim check could not back ("Belum terverifikasi", left out unless ticked), "Pakai yang ini".
   * `current`: the option the first caption was made from by itself ("Dipakai sekarang"); its
   * button keeps it ("Tetap pakai ini") instead of making a new version.
   */
  import type { StoredCaptionVariant } from "@ngomten/caption-engine/src/generation";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import { unverifiedClaims } from "@ngomten/caption-engine/src/note-echo";

  let { variant, index, choosing = false, disabled = false, current = false, currentNote = "", onChoose }: {
    variant: StoredCaptionVariant;
    index: number;
    choosing?: boolean;
    disabled?: boolean;
    current?: boolean;
    /** Why the AI kept this option (shown on the current one). */
    currentNote?: string;
    /** keepUnverified: the person ticked to keep the unverified sentences. */
    onChoose: (keepUnverified: boolean) => void;
  } = $props();

  const claims = $derived(unverifiedClaims(variant.warnings as any));
  /** Some of them keep the part that is proven. */
  const partly = $derived(((variant.warnings ?? []) as Array<{ code: string; repaired?: string }>).some((warning) => warning.code === "unverified_claim" && warning.repaired));
  // Banned phrases the AI still wrote (Profil caption → Larangan gaya): shown, not removed.
  const cliches = $derived(((variant.warnings ?? []) as Array<{ code: string; modelValue?: string }>).filter((warning) => warning.code === "style_cliche" && warning.modelValue).map((warning) => warning.modelValue!));
  // Aturan redaksi (Profil caption): sentences taken out because they still named an @akun, the
  // upload, the replies or the post's date after the automatic rewrites; a headline emptied.
  const editorialRemoved = $derived(((variant.warnings ?? []) as Array<{ code: string }>).filter((warning) => warning.code === "editorial_removed").length);
  const editorialHeadline = $derived(((variant.warnings ?? []) as Array<{ code: string }>).some((warning) => warning.code === "editorial_unresolved"));
  let keepClaims = $state(false);

  let expanded = $state(false);
  const headingId = $derived(`caption-option-${index + 1}`);
  const excerpt = $derived([variant.caption.hook, variant.caption.body].filter(Boolean).join("\n\n"));
</script>

<article class={["box-tile grid gap-2.5", current && "border-foreground ring-foreground ring-1"]} aria-labelledby={headingId} data-testid={`caption-option-${index + 1}`} data-current={current || undefined}>
  <div class="flex flex-wrap items-center gap-2">
    <Badge variant="secondary" class="tabular-nums">Pilihan {index + 1}</Badge>
    {#if current}<Badge variant="outline">Dipakai sekarang</Badge>{/if}
    {#if variant.angle}<span class="text-muted-foreground min-w-0 truncate text-xs">{variant.angle}</span>{/if}
  </div>
  <h3 id={headingId} class="text-sm leading-snug font-semibold">{variant.caption.headline || "Tanpa judul"}</h3>
  <p class={["text-foreground text-sm leading-relaxed break-words whitespace-pre-wrap", !expanded && "line-clamp-5"]}>{expanded ? variant.caption.renderedCaption : excerpt}</p>
  {#if current && currentNote}<p class="text-muted-foreground text-xs">Saran AI: {currentNote}</p>{/if}
  {#if cliches.length}
    <p class="text-xs text-amber-800 dark:text-amber-300" data-testid={`caption-option-${index + 1}-cliche`}><Icon name="alert-triangle" size={13} class="me-1 inline" />Frasa klise: {cliches.map((phrase) => `"${phrase}"`).join(", ")}. Pertimbangkan Ubah per bagian setelah dipakai.</p>
  {/if}
  {#if editorialHeadline}
    <p class="text-xs text-amber-800 dark:text-amber-300" data-testid={`caption-option-${index + 1}-editorial`}><Icon name="alert-triangle" size={13} class="me-1 inline" />Judul dikosongkan karena melanggar aturan redaksi. Tulis judulnya setelah dipakai.</p>
  {:else if editorialRemoved}
    <p class="text-muted-foreground text-xs" data-testid={`caption-option-${index + 1}-editorial`}>{editorialRemoved} bagian dibuang karena melanggar aturan redaksi.</p>
  {/if}
  {#if claims.length}
    <!-- Facts no source backs: shown, and left out of the caption unless the person keeps them. -->
    <div class="box-note grid gap-1.5 border-amber-500/40 bg-amber-500/5 text-xs" data-testid={`caption-option-${index + 1}-unverified`}>
      <span class="inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300"><Icon name="alert-triangle" size={13} />Belum terverifikasi ({claims.length})</span>
      <ul class="text-muted-foreground grid list-disc gap-1 ps-4">
        {#each claims as claim (claim)}<li>{claim}</li>{/each}
      </ul>
      {#if current}<span class="text-muted-foreground">{partly ? "Bagian yang belum terbukti tidak ikut di caption yang dipakai." : "Kalimat ini tidak ikut di caption yang dipakai."}</span>
      {:else}<label class="inline-flex items-center gap-2"><input type="checkbox" bind:checked={keepClaims} class="accent-primary size-3.5" />{partly ? "Ikutkan apa adanya (sudah saya pastikan)" : "Ikutkan kalimat ini (sudah saya pastikan)"}</label>{/if}
    </div>
  {/if}
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Button variant="ghost" size="sm" class="-ms-2" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />{expanded ? "Ringkas" : "Lihat lengkap"}
    </Button>
    <Button variant={current ? "default" : "outline"} size="sm" disabled={disabled || choosing} onclick={() => onChoose(keepClaims)} data-testid={`caption-option-apply-${index + 1}`} aria-label={`${current ? "Tetap pakai ini" : "Pakai yang ini"} (pilihan ${index + 1})`}>
      {#if choosing}<Icon name="loader" class="animate-spin" />Memakai…{:else}<Icon name="check" />{current ? "Tetap pakai ini" : "Pakai yang ini"}{/if}
    </Button>
  </div>
</article>
