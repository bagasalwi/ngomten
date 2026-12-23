<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import FailureDetail from "$lib/components/FailureDetail.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { uploadContentAsset, UploadError } from "$lib/upload";

  /**
   * "Apa isi kontennya?" (20 Dec 2026; every failed link since 23 Dec): a link gave no usable video
   * or photo (the post could not be opened, or its video could not be downloaded), so nothing was
   * made from it. `reason` is one plain sentence, `detail` the server's own words. The person uploads
   * the media themselves and writes what the content is (Referensi); the content is then prepared
   * from that, with the link kept as its source. "Ambil lagi dari link" tries the link again.
   */
  let { contentId, reason, detail = null, context = "" }: { contentId: string; reason: string; detail?: string | null; context?: string | null } = $props();

  let files = $state<File[]>([]);
  // Starts from the content's Referensi; what is typed here is kept while the page refreshes.
  let reference = $state(untrack(() => context || ""));
  let busy = $state<"" | "upload" | "retry">("");
  let failure = $state("");

  const ready = $derived(files.length > 0 && reference.trim().length > 0);

  function pick(event: Event & { currentTarget: HTMLInputElement }) {
    files = Array.from(event.currentTarget.files || []);
    failure = "";
  }

  async function prepare() {
    if (!ready) return;
    busy = "upload";
    failure = "";
    try {
      for (const file of files) await uploadContentAsset(contentId, file, { accept: "video" });
      if (reference.trim() !== (context || "").trim()) {
        const saved = await fetch(`/api/content/${contentId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: reference }) });
        if (!saved.ok) throw new Error("Referensi belum tersimpan. Coba lagi.");
      }
      await queue();
    } catch (error) {
      failure = error instanceof UploadError || error instanceof Error ? error.message : "Konten belum bisa disiapkan. Coba lagi.";
    } finally {
      busy = "";
    }
  }

  async function queue() {
    const response = await fetch(`/api/content/${contentId}/process`, { method: "POST" });
    if (!response.ok) throw new Error("Gagal menjadwalkan. Coba sekali lagi.");
    await invalidateAll();
  }

  async function retryLink() {
    busy = "retry";
    failure = "";
    try {
      await queue();
    } catch (error) {
      failure = error instanceof Error ? error.message : "Gagal menjadwalkan. Coba sekali lagi.";
    } finally {
      busy = "";
    }
  }
</script>

<Card.Root data-testid="source-ask">
  <Card.Header>
    <Card.Title class="flex items-center gap-2"><Icon name="alert-triangle" size={16} class="text-destructive" />Apa isi kontennya?</Card.Title>
    <Card.Description>{reason} Konten belum dibuat dari link ini. Unggah video atau fotonya sendiri dan tulis isinya; link tetap tercatat sebagai sumber.</Card.Description>
    <FailureDetail {detail} />
  </Card.Header>
  <Card.Content class="grid gap-4">
    <div class="grid gap-2">
      <Label for="source-ask-files">Video atau foto</Label>
      <Input id="source-ask-files" type="file" multiple accept="video/*,image/*,.mp4,.mov,.m4v,.webm,.mkv" onchange={pick} disabled={busy !== ""} aria-describedby="source-ask-files-hint" />
      <p id="source-ask-files-hint" class="text-muted-foreground text-xs">Simpan videonya dari post itu ke perangkat, lalu pilih di sini. Video MP4, MOV, atau WebM; foto boleh lebih dari satu.</p>
    </div>
    <div class="grid gap-2">
      <Label for="source-ask-reference">Referensi</Label>
      <Textarea id="source-ask-reference" bind:value={reference} rows={3} disabled={busy !== ""} class="min-h-24" aria-describedby="source-ask-reference-hint" placeholder={"Apa yang ada di video atau foto ini?\nNama karya boleh ditulis, misalnya:\nAnime: Frieren"} />
      <p id="source-ask-reference-hint" class="text-muted-foreground text-xs">Bahan caption dan judul. Caption pertama ditulis dari teks ini.</p>
    </div>
    {#if failure}
      <Alert.Root variant="destructive" aria-live="polite">
        <Icon name="x-circle" />
        <Alert.Description>{failure}</Alert.Description>
      </Alert.Root>
    {/if}
  </Card.Content>
  <Card.Footer class="flex flex-wrap gap-2">
    <Button size="sm" onclick={prepare} disabled={!ready || busy !== ""} aria-busy={busy === "upload"} data-testid="source-ask-submit">
      {#if busy === "upload"}<Icon name="loader" class="animate-spin" />Mengunggah…{:else}Siapkan konten{/if}
    </Button>
    <Button size="sm" variant="outline" onclick={retryLink} disabled={busy !== ""} aria-busy={busy === "retry"}>
      {#if busy === "retry"}<Icon name="loader" class="animate-spin" />Menjadwalkan…{:else}<Icon name="refresh" />Ambil lagi dari link{/if}
    </Button>
  </Card.Footer>
</Card.Root>
