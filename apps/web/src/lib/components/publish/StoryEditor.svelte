<script lang="ts">
  import { untrack } from "svelte";
  import type { StoryConnection, StoryContent, StorySettings } from "@ngomten/shared/src/story-settings";
  import { STORY_HINT_MAX, STORY_LABEL_MAX } from "@ngomten/shared/src/story-settings";
  import { resolveStoryLook, shareStoryHint } from "@ngomten/template-engine";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { cn } from "$lib/utils.js";

  /**
   * "Bagikan juga ke Story": the switch and, when on, what goes to Story and how its card looks.
   * Used by Buat post's Story step and Publikasi's Ubah Story dialog. The choices offered follow
   * the account: a token account has no post sticker, a session account no same-video Story.
   */
  let {
    enabled = $bindable(false), settings = $bindable(), connection, videoFits, videoReason = "", refused = "",
    username = null, page = null, makeDefault = $bindable(undefined), idPrefix = "story",
  }: {
    enabled?: boolean;
    settings: StorySettings;
    connection: StoryConnection;
    videoFits: boolean;
    /** Why the same video can't go to Story (storyVideoReason). */
    videoReason?: string;
    /** Instagram refused Stories for this account: the reason, and the switch stays off. */
    refused?: string;
    username?: string | null;
    /** The Facebook Page's name when this is its Story. */
    page?: string | null;
    /** "Jadikan bawaan untuk post berikutnya" (admins in Buat post); hidden when undefined. */
    makeDefault?: boolean;
    idPrefix?: string;
  } = $props();

  type Choice = { id: StoryContent; title: string; text: string; off?: string };
  const choices = $derived<Choice[]>(connection === "meta_token"
    ? [
      { id: "card", title: "Kartu \"post baru\"", text: "Gambar post di kartu, dengan label dan kalimat di bawahnya." },
      { id: "video", title: "Video yang sama", text: "Reels ini tayang di Story apa adanya.", off: videoFits ? undefined : videoReason || "Hanya untuk Reels 3–60 detik." },
    ]
    : [
      { id: "sticker", title: "Post asli (bisa diketuk)", text: "Kartu dengan stiker post Instagram: orang mengetuknya untuk membuka post." },
      { id: "card", title: "Kartu \"post baru\"", text: "Tanpa stiker; kalimat di bawah menunjuk ke profil." },
    ]);
  const autoHint = $derived(shareStoryHint({ tappable: settings.content === "sticker", username, page }));
  const BACKGROUNDS = [
    { kind: "blur", label: "Buram dari post" },
    { kind: "brand", label: "Warna brand" },
    { kind: "color", label: "Warna sendiri" },
  ] as const;
  const brand = useWorkspaceBrand();
  /** The colour "Warna brand" gives (the brand's darkest dark colour, else near-black). */
  const brandColor = $derived(resolveStoryLook({ kind: "brand" }, { ink: $brand.ink, accent: $brand.accent, highlight: $brand.highlight, hasDarkLogo: false }).backgroundColor);
  let ownColor = $state(settings.background.kind === "color" ? settings.background.color : "#1A1A1A");
  // Settings replaced from outside (Ubah Story loads a post's own): the colour field follows them.
  $effect.pre(() => {
    const background = settings.background;
    if (background.kind === "color") untrack(() => { if (ownColor.toUpperCase() !== background.color.toUpperCase()) ownColor = background.color; });
  });
  function pickBackground(kind: "blur" | "brand" | "color") {
    settings.background = kind === "color" ? { kind, color: ownColor.toUpperCase() } : { kind };
  }
</script>

<div class="grid gap-4">
  <div class="flex items-start justify-between gap-4 rounded-lg border p-3">
    <span class="grid gap-0.5">
      <Label for={`${idPrefix}-switch`} class="text-sm font-medium">Bagikan juga ke Story setelah post tayang</Label>
      <span class="text-muted-foreground text-xs">Story dibuat otomatis begitu post feed tayang.</span>
    </span>
    <Switch id={`${idPrefix}-switch`} bind:checked={enabled} disabled={Boolean(refused)} />
  </div>
  {#if refused}<p class="text-sm text-amber-700 dark:text-amber-400">{refused}</p>{/if}

  {#if enabled && !refused}
    <fieldset class="grid gap-2">
      <legend class="mb-2 text-sm font-medium">Isi Story</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        {#each choices as choice (choice.id)}
          <label class={cn("bg-card flex items-start gap-3 rounded-lg border p-3", choice.off ? "opacity-60" : "has-[:checked]:border-foreground/80 cursor-pointer has-[:checked]:shadow-sm")}>
            <input type="radio" class="accent-foreground mt-1" name={`${idPrefix}-content`} value={choice.id} bind:group={settings.content} disabled={Boolean(choice.off)} />
            <span class="grid gap-0.5">
              <span class="text-sm font-medium">{choice.title}</span>
              <span class="text-muted-foreground text-xs">{choice.off || choice.text}</span>
            </span>
          </label>
        {/each}
      </div>
    </fieldset>

    {#if settings.content !== "video"}
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="grid gap-1.5">
          <Label for={`${idPrefix}-label`}>Label di atas</Label>
          <Input id={`${idPrefix}-label`} bind:value={settings.label} maxlength={STORY_LABEL_MAX} placeholder="POST BARU" />
        </div>
        <div class="grid gap-1.5">
          <Label for={`${idPrefix}-hint`}>Kalimat di bawah</Label>
          <Input id={`${idPrefix}-hint`} value={settings.hint ?? ""} oninput={(event) => (settings.hint = event.currentTarget.value || null)} maxlength={STORY_HINT_MAX} placeholder={autoHint} />
          <span class="text-muted-foreground text-xs">Kosongkan untuk kalimat otomatis.</span>
        </div>
      </div>
      <fieldset class="grid gap-2">
        <legend class="mb-2 text-sm font-medium">Latar</legend>
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Latar Story">
          {#each BACKGROUNDS as background (background.kind)}
            <button type="button" role="radio" aria-checked={settings.background.kind === background.kind} onclick={() => pickBackground(background.kind)}
              class="aria-checked:border-foreground/80 hover:bg-muted/50 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm aria-checked:shadow-sm">
              <span class={cn("size-4 rounded-full border", background.kind === "blur" && "bg-gradient-to-br from-stone-400 to-stone-700", background.kind === "brand" && "bg-foreground")}
                style:background-color={background.kind === "color" ? ownColor : background.kind === "brand" ? brandColor : undefined} aria-hidden="true"></span>
              {background.label}
            </button>
          {/each}
          {#if settings.background.kind === "color"}
            <label class="flex items-center gap-2 text-sm">
              <input type="color" class="h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1" bind:value={ownColor} oninput={() => pickBackground("color")} aria-label="Warna latar" />
              <span class="text-muted-foreground font-mono text-xs uppercase">{ownColor}</span>
            </label>
          {/if}
        </div>
      </fieldset>
      <label class="flex items-center gap-2 text-sm">
        <Checkbox bind:checked={settings.showLogo} />Tampilkan logo
      </label>
    {/if}
  {/if}

  {#if makeDefault !== undefined && !refused}
    <label class="flex items-start gap-2 border-t pt-3 text-sm">
      <Checkbox bind:checked={makeDefault} class="mt-0.5" />
      <span class="grid gap-0.5"><span>Jadikan bawaan untuk post berikutnya</span><span class="text-muted-foreground text-xs">Story nyala atau mati, label, kalimat, latar, dan logo ini dipakai di post baru workspace ini.</span></span>
    </label>
  {/if}
</div>
