<script lang="ts">
  import { goto } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import PostWizard from "./PostWizard.svelte";
  import type { MediaFacts } from "@ngomten/shared/src/social-limits";
  import type { StoryDefaults } from "@ngomten/shared/src/story-settings";

  type Facts = MediaFacts & { storageKey: string };
  type Selection = { outputId: string; name: string; kind: string; stale: boolean; caption: string; files: Facts[] };

  /**
   * Publikasikan from the editor: Buat post's wizard for this output's render, without leaving the
   * page. It opens at Tujuan; Konten shows this output and can't be changed here (posting something
   * else is done from Buat post). The caption starts from the one the editor shows (else the
   * content's newest).
   */
  let { open = $bindable(false), outputId, caption = "", onShare = undefined }: {
    open?: boolean;
    outputId: string;
    caption?: string;
    /** Simpan / Bagikan, offered in the paused-carousel message (the dialog closes first). */
    onShare?: () => void;
  } = $props();

  let selected = $state<Selection | null>(null);
  let accounts = $state<any[]>([]);
  let storyDefaults = $state<StoryDefaults | null>(null);
  let loading = $state(false);
  let problem = $state("");
  let loadedFor = "";

  $effect(() => {
    if (!open || !outputId || loadedFor === outputId) return;
    loadedFor = outputId;
    void load(outputId);
  });

  async function load(id: string) {
    loading = true; problem = ""; selected = null;
    try {
      const response = await fetch(`/api/outputs/${id}/publish`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Hasil render belum bisa dibuka.");
      selected = body.selected; accounts = body.accounts; storyDefaults = body.storyDefaults ?? null;
    } catch (error) {
      problem = error instanceof Error ? error.message : "Hasil render belum bisa dibuka.";
      loadedFor = "";
    } finally { loading = false; }
  }

  function created(post: { id: string }, scheduled: boolean) {
    open = false;
    // The next open measures the render again (it may have been re-rendered meanwhile).
    loadedFor = "";
    toast.success(scheduled ? "Post dijadwalkan." : "Post masuk antrean dan segera diunggah.", {
      action: { label: "Lihat status", onClick: () => void goto(`/posts?created=${post.id}`) },
    });
  }

  const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
  const factText = (file: Facts) => [file.width && file.height ? `${file.width}×${file.height}` : "", file.duration ? `${Math.round(file.duration)} dtk` : "", sizeText(file.bytes)].filter(Boolean).join(" · ");
</script>

{#snippet media()}
  {#if selected}
    <div class="flex items-center gap-3 rounded-lg border p-3">
      <Icon name={selected.kind === "video" ? "video" : selected.kind === "carousel" ? "carousel" : "image"} size={18} />
      <span class="grid min-w-0 flex-1">
        <span class="truncate text-sm font-medium">{selected.name}</span>
        <span class="text-muted-foreground truncate text-xs">{selected.files.length === 1 ? factText(selected.files[0]) : `${selected.files.length} file`}</span>
      </span>
    </div>
    {#if selected.stale}
      <p class="text-xs text-amber-700 dark:text-amber-400">Render ini dibuat sebelum perubahan terakhir. Render ulang dulu bila perubahan itu perlu ikut.</p>
    {/if}
  {/if}
{/snippet}

<Dialog.Root bind:open>
  <!-- --bottom-nav: the wizard's sticky buttons reach the dialog's edge, over its padding. -->
  <Dialog.Content class="max-h-[92vh] overflow-y-auto [--bottom-nav:-1.5rem] sm:max-w-[min(72rem,calc(100vw-2rem))]">
    <Dialog.Header>
      <Dialog.Title>Publikasikan</Dialog.Title>
      <Dialog.Description>Post diunggah di latar belakang; statusnya tampil di halaman Publikasi.</Dialog.Description>
    </Dialog.Header>
    {#if loading}
      <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" class="animate-spin" size={16} />Menyiapkan hasil render…</p>
    {:else if problem}
      <Alert.Root variant="destructive"><Icon name="alert-triangle" /><Alert.Description>{problem}</Alert.Description></Alert.Root>
      <Button variant="outline" class="w-fit" onclick={() => void load(outputId)}><Icon name="refresh" />Coba lagi</Button>
    {:else if selected}
      <PostWizard {accounts} files={selected.files} {media} payload={() => ({ outputId: selected?.outputId })} start={1} contentLocked {storyDefaults}
        caption={caption.trim() || selected.caption} captionKey={selected.outputId} notify={false} onCreated={created}
        onShare={onShare ? () => { open = false; onShare?.(); } : undefined} />
    {/if}
  </Dialog.Content>
</Dialog.Root>
