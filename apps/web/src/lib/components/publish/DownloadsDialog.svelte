<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { CHANNEL_LABEL, KIND_LABEL, downloadLabel, freshnessMessage, type DownloadEntry } from "$lib/downloads";

  /**
   * Unduhan: every time this content's renders were downloaded (who, when, how), newest first,
   * with a note per download ("diposting manual ke IG akun X") that a person or an agent fills.
   * `onChange` gets the content's downloads after a note is saved.
   */
  let { open = $bindable(false), contentId, downloads = [], outputNames = new Map(), onChange }: {
    open?: boolean;
    contentId: string;
    downloads?: DownloadEntry[];
    /** Output id → its label in the editor ("Instagram Reel #2"). */
    outputNames?: Map<string, string>;
    onChange: (downloads: DownloadEntry[]) => void;
  } = $props();

  let drafts = $state<Record<string, string>>({});
  let saving = $state("");
  const noteOf = (download: DownloadEntry) => drafts[download.id] ?? download.note ?? "";

  async function saveNote(download: DownloadEntry) {
    saving = download.id;
    try {
      const response = await fetch(`/api/content/${contentId}/downloads/${download.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: noteOf(download).trim() || null }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || "Catatan belum tersimpan. Coba lagi.");
      const list = await fetch(`/api/content/${contentId}/downloads`).then((res) => res.json()).catch(() => null);
      if (list?.downloads) onChange(list.downloads);
      const { [download.id]: _, ...rest } = drafts;
      drafts = rest;
      toast.success("Catatan disimpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Catatan belum tersimpan. Coba lagi.");
    } finally {
      saving = "";
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg" data-testid="downloads-dialog">
    <Dialog.Header>
      <Dialog.Title>Unduhan</Dialog.Title>
      <Dialog.Description>Siapa yang mengunduh hasil render ini dan kapan. Tambahkan catatan, misalnya akun tempat video diposting.</Dialog.Description>
    </Dialog.Header>
    {#if downloads.length === 0}
      <p class="text-muted-foreground text-sm">Belum pernah diunduh.</p>
    {:else}
      <ol class="grid gap-3">
        {#each downloads as download (download.id)}
          {@const changed = download.freshness === "edited" || download.freshness === "rerendered"}
          <li class="grid gap-2 rounded-lg border p-3" data-testid="download-entry">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium">{downloadLabel(download)}</span>
              {#if changed}<StatusBadge tone="warning" label="Versi lama" />{/if}
            </div>
            <p class="text-muted-foreground text-xs">
              {KIND_LABEL[download.kind] || download.kind} · {CHANNEL_LABEL[download.channel] || download.channel}{#if download.outputId && outputNames.get(download.outputId)}{" · "}{outputNames.get(download.outputId)}{/if}
            </p>
            {#if changed}<p class="text-xs text-amber-700 dark:text-amber-400">{freshnessMessage(download.freshness)}</p>{/if}
            <form class="flex items-end gap-2" onsubmit={(event) => { event.preventDefault(); void saveNote(download); }}>
              <div class="grid min-w-0 flex-1 gap-1">
                <Label for={`download-note-${download.id}`} class="text-xs">Catatan</Label>
                <Input id={`download-note-${download.id}`} value={noteOf(download)} oninput={(event) => (drafts = { ...drafts, [download.id]: event.currentTarget.value })} placeholder="Diposting manual ke IG @akun" maxlength={1000} />
              </div>
              <Button type="submit" variant="outline" disabled={saving === download.id || noteOf(download) === (download.note ?? "")}>{saving === download.id ? "Menyimpan…" : "Simpan"}</Button>
            </form>
          </li>
        {/each}
      </ol>
    {/if}
    <Alert.Root>
      <Icon name="info" />
      <Alert.Description>Unduhan dicatat otomatis dari Download, Unduh cover, dan Simpan / Bagikan.</Alert.Description>
    </Alert.Root>
  </Dialog.Content>
</Dialog.Root>
