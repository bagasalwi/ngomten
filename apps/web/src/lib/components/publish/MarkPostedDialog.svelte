<script lang="ts">
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { formatPublicationTime, isManualPublication, PLATFORM_NAME } from "$lib/publication-summary";

  type Platform = "instagram" | "tiktok";
  type Publication = { id: string; platform: string; status: string; publishedAt: string | Date | null; scheduledAt: string | Date | null; postUrl: string | null; settings?: unknown; createdAt?: string | Date | null };

  /**
   * Tandai sudah diposting: after posting a render by hand, record where it went live (Instagram
   * and/or TikTok), with the post's link and time when known. Lists what is recorded for this
   * output, with "Hapus tanda" for marks made here. `onChange` gets the content's publications.
   */
  let { open = $bindable(false), outputId, publications = [], caption = "", onChange }: {
    open?: boolean;
    outputId: string;
    /** This output's publications (any status, sent from here or marked by hand). */
    publications?: Publication[];
    caption?: string;
    onChange: (publications: any[]) => void;
  } = $props();

  const PLATFORMS: Platform[] = ["instagram", "tiktok"];
  const PLACEHOLDER: Record<Platform, string> = { instagram: "https://www.instagram.com/p/…", tiktok: "https://www.tiktok.com/@akun/video/…" };
  const STATUS: Record<string, { tone: StatusTone; label: string }> = {
    published: { tone: "success", label: "Tayang" }, queued: { tone: "info", label: "Terjadwal" }, processing: { tone: "info", label: "Sedang diunggah" },
    failed: { tone: "danger", label: "Gagal" }, needs_action: { tone: "warning", label: "Perlu dicek" }, cancelled: { tone: "neutral", label: "Dibatalkan" },
  };

  let chosen = $state<Record<Platform, boolean>>({ instagram: true, tiktok: false });
  let links = $state<Record<Platform, string>>({ instagram: "", tiktok: "" });
  let whenLocal = $state("");
  let saving = $state(false);
  let removing = $state("");
  let problem = $state("");

  const stamp = (row: Publication) => new Date(row.publishedAt || row.scheduledAt || row.createdAt || 0).getTime();
  const manual = $derived(publications.filter(isManualPublication));
  const markedOn = (platform: Platform) => manual.find((row) => row.platform === platform) || null;
  const sorted = $derived([...publications].sort((a, b) => stamp(b) - stamp(a)));
  /** "2026-10-28T19:40" in this device's time, for datetime-local. */
  const localInput = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const nowLocal = () => localInput(new Date());

  // Each opening starts from what is recorded (to change it) or from Instagram, now.
  $effect.pre(() => {
    if (open) untrack(fill);
  });
  function fill() {
    const ig = markedOn("instagram"), tt = markedOn("tiktok");
    chosen = { instagram: Boolean(ig) || !tt, tiktok: Boolean(tt) };
    links = { instagram: ig?.postUrl || "", tiktok: tt?.postUrl || "" };
    const latest = [ig, tt].map((row) => row?.publishedAt).filter(Boolean).map((value) => new Date(value!)).sort((a, b) => b.getTime() - a.getTime())[0];
    whenLocal = latest ? localInput(latest) : nowLocal();
    problem = "";
  }

  async function send(method: "POST" | "DELETE", body?: unknown, publicationId = "") {
    const response = await fetch(`/api/outputs/${outputId}/manual-posts${publicationId ? `?publication=${encodeURIComponent(publicationId)}` : ""}`, {
      method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || result.message || "Belum tersimpan. Coba lagi.");
    onChange(result.publications || []);
    return result as { created?: string[]; updated?: string[] };
  }

  const names = (platforms: string[]) => platforms.map((platform) => PLATFORM_NAME[platform] || platform).join(" dan ");

  async function save() {
    const platforms = PLATFORMS.filter((platform) => chosen[platform]);
    if (!platforms.length) { problem = "Pilih Instagram, TikTok, atau keduanya."; return; }
    saving = true; problem = "";
    try {
      const result = await send("POST", {
        platforms, caption,
        links: Object.fromEntries(platforms.map((platform) => [platform, links[platform].trim()])),
        publishedAt: whenLocal ? new Date(whenLocal).toISOString() : null,
      });
      open = false;
      const created = result.created || [];
      toast.success(created.length ? `Ditandai sudah diposting · ${names(platforms)}` : "Tanda posting diperbarui", {
        ...(created.length ? { action: { label: "Urungkan", onClick: () => void undo(created) } } : {}),
      });
    } catch (error) {
      problem = error instanceof Error ? error.message : "Belum tersimpan. Coba lagi.";
    } finally { saving = false; }
  }

  async function undo(ids: string[]) {
    try {
      for (const id of ids) await send("DELETE", undefined, id);
      toast.success("Tanda posting dibatalkan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Tanda belum bisa dibatalkan. Coba lagi.");
    }
  }

  async function remove(row: Publication) {
    removing = row.id;
    try {
      await send("DELETE", undefined, row.id);
      const restore = { platforms: [row.platform], caption, links: { [row.platform]: row.postUrl || "" }, publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null };
      toast.success(`Tanda ${PLATFORM_NAME[row.platform] || row.platform} dihapus.`, {
        action: { label: "Urungkan", onClick: () => void send("POST", restore).catch(() => toast.error("Tanda belum bisa dikembalikan. Coba lagi.")) },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Tanda belum bisa dihapus. Coba lagi.");
    } finally { removing = ""; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Tandai sudah diposting</Dialog.Title>
      <Dialog.Description>Untuk post yang Anda unggah sendiri dari HP. Statusnya tampil di Konten dan Publikasi.</Dialog.Description>
    </Dialog.Header>

    {#if sorted.length}
      <section class="grid gap-2" aria-labelledby="mark-posted-recorded">
        <h3 id="mark-posted-recorded" class="text-sm font-medium">Sudah tercatat</h3>
        <ul class="grid gap-2">
          {#each sorted as row (row.id)}
            {@const status = STATUS[row.status] || STATUS.queued}
            {@const at = row.publishedAt || row.scheduledAt}
            <li class="flex flex-wrap items-center gap-2 rounded-md border p-2.5">
              <Icon name={row.platform} size={16} />
              <span class="text-sm font-medium">{PLATFORM_NAME[row.platform] || row.platform}</span>
              <StatusBadge tone={status.tone} label={status.label} />
              <span class="text-muted-foreground min-w-0 text-xs">{[at ? formatPublicationTime(at) : "", isManualPublication(row) ? "manual" : "dari Mokusocial"].filter(Boolean).join(" · ")}</span>
              <span class="ms-auto flex gap-1">
                {#if row.postUrl}<Button variant="ghost" size="sm" href={row.postUrl} target="_blank" rel="noreferrer"><Icon name="external-link" size={14} />Lihat</Button>{/if}
                {#if isManualPublication(row)}
                  <Button variant="ghost" size="sm" onclick={() => void remove(row)} disabled={removing === row.id}>{removing === row.id ? "Menghapus…" : "Hapus tanda"}</Button>
                {:else}
                  <Button variant="ghost" size="sm" href="/posts">Publikasi</Button>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <form class="grid gap-4" onsubmit={(event) => { event.preventDefault(); void save(); }}>
      <fieldset class="grid gap-2">
        <legend class="mb-2 text-sm font-medium">Tayang di</legend>
        <div class="grid gap-2 sm:grid-cols-2">
          {#each PLATFORMS as platform (platform)}
            {@const marked = markedOn(platform)}
            <label class="bg-card flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:checked]:border-foreground/80 has-[:checked]:shadow-sm">
              <Checkbox bind:checked={chosen[platform]} aria-label={PLATFORM_NAME[platform]} />
              <Icon name={platform} size={20} />
              <span class="grid min-w-0">
                <span class="truncate text-sm font-medium">{PLATFORM_NAME[platform]}</span>
                <span class="text-muted-foreground truncate text-xs">{marked?.publishedAt ? `Ditandai ${formatPublicationTime(marked.publishedAt)}` : "Belum ditandai"}</span>
              </span>
            </label>
          {/each}
        </div>
      </fieldset>

      {#each PLATFORMS.filter((platform) => chosen[platform]) as platform (platform)}
        <div class="grid gap-1.5">
          <Label for="mark-link-{platform}">Link post {PLATFORM_NAME[platform]} <span class="text-muted-foreground font-normal">(opsional)</span></Label>
          <Input id="mark-link-{platform}" type="url" inputmode="url" autocomplete="off" bind:value={links[platform]} placeholder={PLACEHOLDER[platform]} />
        </div>
      {/each}

      <div class="grid gap-1.5">
        <Label for="mark-when">Waktu tayang</Label>
        <div class="flex gap-2">
          <Input id="mark-when" type="datetime-local" bind:value={whenLocal} max={nowLocal()} class="min-w-0 flex-1" />
          <Button type="button" variant="outline" onclick={() => (whenLocal = nowLocal())}>Sekarang</Button>
        </div>
        <p class="text-muted-foreground text-xs">Waktu di perangkat ini. Biarkan bila baru saja diposting.</p>
      </div>

      {#if problem}
        <Alert.Root variant="destructive"><Icon name="alert-triangle" /><Alert.Description>{problem}</Alert.Description></Alert.Root>
      {/if}

      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={() => (open = false)}>Batal</Button>
        <Button type="submit" disabled={saving || !PLATFORMS.some((platform) => chosen[platform])}><Icon name="check-circle" />{saving ? "Menyimpan…" : "Tandai sudah diposting"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
