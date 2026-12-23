<script lang="ts">
  /**
   * Akun publikasi → Setelah tayang: what happens by itself to a content once it is live on
   * Instagram or Facebook. Saved switch by switch; the worker does the work (shared/after-publish.ts).
   */
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { AFTER_PUBLISH_DELAYS, type AfterPublish, type AfterPublishDelay } from "@ngomten/shared/src/after-publish";
  import Segmented from "$lib/components/Segmented.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { confirmAction } from "$lib/confirm.svelte";

  let { value }: { value: AfterPublish } = $props();
  let setting = $state<AfterPublish>(untrack(() => value));
  let saving = $state(false);
  const on = $derived(Boolean(setting.deleteFilesSince || setting.archiveSince));
  const DELAY_LABEL: Record<AfterPublishDelay, string> = { 0: "Langsung", 1: "1 hari", 3: "3 hari", 7: "7 hari" };

  async function save(change: { deleteFiles?: boolean; archive?: boolean; delayDays?: AfterPublishDelay }, success: string) {
    saving = true;
    try {
      const response = await fetch("/api/workspace-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ afterPublish: change }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Belum tersimpan. Coba lagi.");
      setting = payload.prefs.afterPublish;
      toast.success(success);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Belum tersimpan. Coba lagi.");
    } finally {
      saving = false;
    }
  }
  async function setDeleteFiles(next: boolean) {
    if (next && !(await confirmAction({
      title: "Hapus file otomatis setelah tayang?",
      description: "Hasil render dan video sumber dihapus dari penyimpanan. Video dari link bisa di-download lagi lewat Buat ulang. Video yang diunggah sendiri tidak bisa dikembalikan, jadi simpan salinannya.",
      confirmLabel: "Nyalakan",
    }))) return;
    await save({ deleteFiles: next }, next ? "File akan dihapus otomatis setelah tayang." : "Hapus file otomatis dimatikan.");
  }
</script>

<Card.Root data-testid="after-publish">
  <Card.Header>
    <Card.Title>Setelah tayang</Card.Title>
    <Card.Description>Beres-beres otomatis untuk konten yang sudah tayang di Instagram atau Facebook lewat Ngomten. Story dan TikTok tidak memicunya. Post yang tayang sebelum setelan ini dinyalakan tidak disentuh.</Card.Description>
  </Card.Header>
  <Card.Content class="grid gap-5">
    <div class="flex items-start gap-3">
      <Switch id="after-publish-files" class="mt-0.5" disabled={saving} aria-describedby="after-publish-files-hint" bind:checked={() => Boolean(setting.deleteFilesSince), (next) => void setDeleteFiles(next)} />
      <div class="grid gap-1">
        <Label for="after-publish-files">Hapus hasil render dan video sumber</Label>
        <p id="after-publish-files-hint" class="text-muted-foreground text-sm">Caption, desain, foto, cover, dan link post tetap ada.</p>
      </div>
    </div>
    <div class="flex items-start gap-3">
      <Switch id="after-publish-archive" class="mt-0.5" disabled={saving} aria-describedby="after-publish-archive-hint" bind:checked={() => Boolean(setting.archiveSince), (next) => void save({ archive: next }, next ? "Konten akan masuk Arsip setelah tayang." : "Arsip otomatis dimatikan.")} />
      <div class="grid gap-1">
        <Label for="after-publish-archive">Pindahkan ke Arsip</Label>
        <p id="after-publish-archive-hint" class="text-muted-foreground text-sm">Keluar dari daftar Konten, tidak dihapus. Masih muncul di pencarian dan di filter Sudah dipublikasikan.</p>
      </div>
    </div>
    <div class="grid gap-2">
      <p id="after-publish-when" class="text-sm font-medium">Dilakukan</p>
      <Segmented role="radiogroup" labelledby="after-publish-when" value={String(setting.delayDays)} disabled={saving || !on}
        onselect={(next) => { const days = Number(next) as AfterPublishDelay; if (days !== setting.delayDays) void save({ delayDays: days }, "Waktu beres-beres disimpan."); }}
        items={AFTER_PUBLISH_DELAYS.map((days) => ({ value: String(days), label: DELAY_LABEL[days], testid: `after-publish-delay-${days}` }))} />
      <p class="text-muted-foreground text-xs">{on ? `${setting.delayDays ? `${setting.delayDays} hari setelah post terakhirnya tayang` : "Beberapa menit setelah tayang"}. Ditunda kalau masih ada post yang terjadwal, gagal, atau perlu dicek, atau kalau ada hasil render yang belum diposting.` : "Nyalakan salah satu di atas untuk mengatur waktunya."}</p>
    </div>
  </Card.Content>
</Card.Root>
