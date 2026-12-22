<script lang="ts">
  import { toast } from "svelte-sonner";
  import { META_COPY } from "@ngomten/publishing/src/meta";
  import { readStorySettings, storyVideoFits, type StoryConnection, type StorySettings } from "@ngomten/shared/src/story-settings";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { storyVideoReason } from "$lib/story-frame";
  import StoryEditor from "./StoryEditor.svelte";
  import StoryPreview from "./StoryPreview.svelte";

  type PostFile = { storageKey: string; mimeType: string; width?: number | null; height?: number | null; duration?: number | null; bytes?: number | null };
  export type StoryAccount = { connection: StoryConnection; username: string | null; page: string | null; storyUnsupported: boolean };
  export type StoryEditTarget = { postId: string; targetId: string; kind: string; options: Record<string, any> | null; file: PostFile | null };

  /**
   * Publikasi → Ubah Story / Atur Story: the Story after a scheduled Instagram or Facebook post, changed while
   * the post still waits. Saves through PATCH …/targets/[targetId]/story; the server checks the
   * time and status again and answers 409 when the post is already being processed.
   */
  let { open = $bindable(false), edit, account, onsaved }: {
    open?: boolean;
    edit: StoryEditTarget | null;
    /** The target's account: how it is connected and what its Story's automatic line names. */
    account: StoryAccount | null;
    onsaved: () => void | Promise<void>;
  } = $props();

  const connection = $derived<StoryConnection>(account?.connection || "session");
  const videoFits = $derived(Boolean(edit) && storyVideoFits(edit!.kind, edit!.file || undefined));
  const refused = $derived(account?.storyUnsupported ? META_COPY.storyBusiness : "");
  let enabled = $state(false);
  let settings = $state<StorySettings>(readStorySettings({}, { connection: "session", videoFits: false }));
  let saving = $state(false);
  let openedFor = "";
  /** The target whose settings are loaded: the editor mounts only then, so it starts from them. */
  let loadedKey = $state("");
  // A new target (or a new open) starts from what the post holds now.
  $effect(() => {
    if (!open || !edit) { openedFor = ""; loadedKey = ""; return; }
    const key = `${edit.postId}:${edit.targetId}`;
    if (key === openedFor) return;
    openedFor = key;
    enabled = edit.options?.shareToStory === true && !refused;
    settings = readStorySettings(edit.options?.story ?? {}, { connection, videoFits });
    loadedKey = key;
  });
  const aspect = $derived(edit?.file?.width && edit.file.height ? edit.file.width / edit.file.height : 0.8);

  async function save() {
    if (!edit || saving) return;
    saving = true;
    try {
      const response = await fetch(`/api/social/posts/${edit.postId}/targets/${edit.targetId}/story`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareToStory: enabled, ...(enabled ? { story: $state.snapshot(settings) } : {}) }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 409) { toast.error(body.error || "Post ini sudah diproses; Story tidak bisa diubah lagi."); open = false; await onsaved(); return; }
      if (!response.ok) { toast.error(body.error || body.message || "Story belum bisa disimpan."); return; }
      toast.success(enabled ? "Story disimpan." : "Story dimatikan untuk post ini.");
      open = false;
      await onsaved();
    } catch {
      toast.error("Story belum bisa disimpan. Coba lagi.");
    } finally { saving = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
    <Dialog.Header>
      <Dialog.Title>Story setelah post tayang</Dialog.Title>
      <Dialog.Description>Bisa diubah selama post masih dijadwalkan.</Dialog.Description>
    </Dialog.Header>
    {#if edit && loadedKey}
      {#key loadedKey}
      <div class="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_15rem]">
        <StoryEditor bind:enabled bind:settings {connection} {videoFits} videoReason={storyVideoReason(edit.kind, edit.file || undefined)} {refused} username={account?.username || null} page={account?.page || null} idPrefix="edit-story" />
        <div class="max-md:order-first">
          {#if enabled && !refused}
            <StoryPreview {settings} file={edit.file} username={account?.username || null} page={account?.page || null} {aspect} />
          {:else}
            <p class="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">Story mati untuk post ini.</p>
          {/if}
        </div>
      </div>
      {/key}
    {/if}
    <Dialog.Footer>
      <Button variant="ghost" onclick={() => (open = false)}>Batal</Button>
      <Button onclick={save} disabled={saving || !edit} data-testid="story-save">{#if saving}<Icon name="loader" size={16} class="animate-spin" />Menyimpan…{:else}Simpan{/if}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
