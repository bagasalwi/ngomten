<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { cn } from "$lib/utils.js";

  /**
   * Rilis minggu ini (Sumber otomatis): the anime airing this week as one draft carousel in Konten,
   * every week at the workspace's time, or now with "Buat sekarang". Nothing is published.
   */
  type Settings = { enabled: boolean; templateId: string; maxItems: number; skipSequels: boolean; titleLanguage: "romaji" | "english"; weekday: number; time: string };
  type Run = { weekKey: string; range: string; status: string; startedBy: string; itemCount: number; error: string | null; updatedAt: string; content: { id: string; title: string } | null };
  type Overview = { settings: Settings; templates: Array<{ id: string; name: string }>; effectiveTemplateId: string | null; nextRunAt: string | null; week: { key: string; range: string }; runs: Run[] };

  let { overview: initial, setupError = "" }: { overview: Overview | null; setupError?: string } = $props();

  const WEEKDAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  const LIMITS = { min: 3, max: 15 };

  let overview = $state<Overview | null>(untrack(() => initial));
  let form = $state<Settings | null>(untrack(() => (initial ? { ...initial.settings, templateId: initial.settings.templateId || initial.effectiveTemplateId || "" } : null)));
  let saved = $state(untrack(() => JSON.stringify(form)));
  const dirty = $derived(JSON.stringify(form) !== saved);
  let saving = $state(false);
  let running = $state(false);
  let formError = $state("");
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  onDestroy(() => { if (pollTimer) clearTimeout(pollTimer); });

  const templates = $derived(overview?.templates ?? []);
  const thisWeek = $derived(overview?.runs.find((run) => run.weekKey === overview?.week.key) ?? null);
  // A run left "running" for 30 minutes was cut off (worker restart): "Buat sekarang" may take it over.
  const thisWeekBusy = $derived(thisWeek?.status === "running" && Date.now() - Date.parse(thisWeek.updatedAt) < 30 * 60_000);

  // Times in the app's zone (APP_TIMEZONE, "WIB" for the default Asia/Jakarta).
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const zoneLabel = $derived(String($page.data?.timeZoneLabel || "WIB"));
  const wibFormat = $derived(new Intl.DateTimeFormat("id-ID", { timeZone, weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  function wib(iso: string | null): string {
    if (!iso) return "";
    const parts = Object.fromEntries(wibFormat.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
    return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.hour}.${parts.minute} ${zoneLabel}`;
  }

  function runStatus(run: Run): { tone: StatusTone; label: string } {
    if (run.status === "created") return run.content ? { tone: "success", label: `${run.itemCount} anime` } : { tone: "neutral", label: "Draft dihapus" };
    if (run.status === "running") return { tone: "info", label: "Sedang dibuat" };
    if (run.status === "empty") return { tone: "warning", label: "Tidak ada anime" };
    return { tone: "danger", label: "Gagal" };
  }

  function adopt(next: Overview) {
    overview = next;
    form = { ...next.settings, templateId: next.settings.templateId || next.effectiveTemplateId || "" };
    saved = JSON.stringify(form);
  }

  async function save() {
    if (!form) return;
    saving = true;
    formError = "";
    try {
      const settings = { ...form, maxItems: Number(form.maxItems), weekday: Number(form.weekday) };
      const response = await fetch("/api/weekly-releases", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Pengaturan tidak dapat disimpan.");
      adopt(payload);
      toast.success(payload.settings.enabled ? `Disimpan. Draft berikutnya: ${wib(payload.nextRunAt)}.` : "Disimpan. Draft mingguan tidak dibuat otomatis.");
    } catch (error) {
      formError = error instanceof Error ? error.message : "Pengaturan tidak dapat disimpan.";
    } finally {
      saving = false;
    }
  }

  function discard() {
    form = JSON.parse(saved);
    formError = "";
  }

  async function reload(): Promise<Overview | null> {
    const response = await fetch("/api/weekly-releases", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return null;
    const next = (await response.json()) as Overview;
    // Fields being edited stay as they are; only the status part refreshes.
    if (dirty && overview) overview = { ...overview, runs: next.runs, nextRunAt: next.nextRunAt, week: next.week };
    else adopt(next);
    return next;
  }

  /** The worker picks the job up within seconds; watch the week's run until it ends (about 2 minutes at most). */
  function watch(weekKey: string, requestedAt: number, tries = 0) {
    pollTimer = setTimeout(async () => {
      const next = await reload();
      const run = next?.runs.find((item) => item.weekKey === weekKey);
      const finished = run && run.status !== "running" && Date.parse(run.updatedAt) >= requestedAt - 1000;
      if (!finished) {
        if (tries < 40) watch(weekKey, requestedAt, tries + 1);
        else { running = false; toast.info("Draft masih dibuat. Cek lagi di Konten sebentar lagi."); }
        return;
      }
      running = false;
      if (run.status === "created" && run.content) {
        const contentId = run.content.id;
        toast.success(`Draft dibuat: ${run.itemCount} anime.`, { action: { label: "Buka", onClick: () => void goto(`/content/${contentId}`) } });
      } else if (run.status === "empty") toast.warning("Tidak ada anime yang cocok minggu ini.");
      else toast.error(run.error || "Draft tidak dapat dibuat. Coba lagi.");
    }, tries === 0 ? 2500 : 3000);
  }

  async function runNow() {
    running = true;
    try {
      const response = await fetch("/api/weekly-releases/run", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409 && payload.contentId) {
        running = false;
        toast.info(payload.error, { action: { label: "Buka", onClick: () => void goto(`/content/${payload.contentId}`) } });
        return;
      }
      if (!response.ok) {
        running = false;
        toast.error(payload.error || "Draft tidak dapat dibuat.");
        return;
      }
      toast.success("Sedang dibuat dari AniList. Draft muncul di Konten dalam beberapa saat.");
      watch(payload.weekKey, Date.parse(payload.requestedAt) || Date.now());
    } catch {
      running = false;
      toast.error("Draft tidak dapat dibuat. Periksa koneksi lalu coba lagi.");
    }
  }
</script>

<Card.Root class="gap-0 py-0" role="region" aria-labelledby="weekly-heading">
  <Card.Header class="flex items-start justify-between gap-3 border-b py-4">
    <div class="grid gap-1">
      <Card.Title id="weekly-heading" class="text-base">Rilis minggu ini</Card.Title>
      <Card.Description>Anime yang tayang minggu ini jadi satu draft carousel di Konten: cover, satu halaman per anime (judul, hari dan jam {zoneLabel}, episode, cover dari AniList) dan penutup. Tidak ada yang dipublikasikan otomatis.</Card.Description>
    </div>
    {#if overview}
      <StatusBadge tone={overview.settings.enabled ? "success" : "neutral"} label={overview.settings.enabled ? "Aktif" : "Mati"} class="shrink-0" />
    {/if}
  </Card.Header>

  {#if !overview || !form}
    <Card.Content class="py-4">
      <Alert.Root class="border-amber-500/50"><Icon name="alert-triangle" /><Alert.Description>{setupError || "Rilis minggu ini belum bisa dimuat."}</Alert.Description></Alert.Root>
    </Card.Content>
  {:else}
    <Card.Content class="grid gap-5 py-5">
      {#if !templates.length}
        <Alert.Root class="border-amber-500/50">
          <Icon name="alert-triangle" />
          <Alert.Description>Aktifkan dulu satu template carousel bergambar di <a href="/templates" class="text-foreground underline underline-offset-4">Template</a>: Stiker · Tahukah Kamu, Bincang · Carousel foto, Classic White, Pop Culture Spotlight, Cinema, Editorial Notes, News Poster atau Editorial V1.</Alert.Description>
        </Alert.Root>
      {/if}

      <div class="flex items-start gap-3 rounded-lg border p-4">
        <Switch id="weekly-enabled" bind:checked={form.enabled} class="mt-0.5" disabled={!templates.length && !form.enabled} />
        <Label for="weekly-enabled" class="grid min-w-0 gap-1 font-normal">
          <span class="font-medium">Buat otomatis setiap minggu</span>
          <span class="text-muted-foreground text-xs leading-snug">Pada hari dan jam di bawah ({zoneLabel}), untuk minggu Senin–Minggu itu. Satu draft per minggu; draft yang Anda hapus tidak dibuat lagi.</span>
        </Label>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="grid gap-2 sm:col-span-2">
          <Label for="weekly-template">Template carousel</Label>
          <NativeSelect.Root id="weekly-template" class="w-full" bind:value={form.templateId} disabled={!templates.length}>
            {#each templates as template (template.id)}<NativeSelect.Option value={template.id}>{template.name}</NativeSelect.Option>{/each}
          </NativeSelect.Root>
        </div>
        <div class="grid gap-2">
          <Label for="weekly-max">Jumlah anime</Label>
          <Input id="weekly-max" type="number" class="tabular-nums" min={LIMITS.min} max={LIMITS.max} bind:value={form.maxItems} />
        </div>
        <div class="grid gap-2">
          <Label for="weekly-language">Judul anime</Label>
          <NativeSelect.Root id="weekly-language" class="w-full" bind:value={form.titleLanguage}>
            <NativeSelect.Option value="romaji">Romaji</NativeSelect.Option>
            <NativeSelect.Option value="english">Inggris</NativeSelect.Option>
          </NativeSelect.Root>
        </div>
        <div class="grid gap-2">
          <Label for="weekly-day">Hari dibuat</Label>
          <NativeSelect.Root id="weekly-day" class="w-full" bind:value={form.weekday}>
            {#each WEEKDAYS as day, index (day)}<NativeSelect.Option value={index + 1}>{day}</NativeSelect.Option>{/each}
          </NativeSelect.Root>
        </div>
        <div class="grid gap-2">
          <Label for="weekly-time">Jam ({zoneLabel})</Label>
          <Input id="weekly-time" type="time" step={300} class="tabular-nums" bind:value={form.time} />
        </div>
        <div class="flex items-start gap-2 sm:col-span-2 lg:pt-7">
          <Checkbox id="weekly-sequels" bind:checked={form.skipSequels} class="mt-0.5" />
          <div class="grid gap-0.5">
            <Label for="weekly-sequels" class="font-normal">Lewati sekuel</Label>
            <p class="text-muted-foreground text-xs">Musim lanjutan dan kelanjutan tidak masuk; hanya judul baru dan musim pertama.</p>
          </div>
        </div>
      </div>
      <p class="text-muted-foreground -mt-2 text-xs">Diambil dari AniList: serial TV dan ONA yang tayang minggu itu, yang paling populer, lalu diurutkan sesuai jadwal. Konten dewasa selalu dilewati. Gambar cover disimpan di media konten.</p>

      <div class="bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm" aria-live="polite">
        {#if overview.settings.enabled && overview.nextRunAt}
          <p class="flex items-center gap-2"><Icon name="clock" class="text-muted-foreground" />Berikutnya: <span class="tabular-nums">{wib(overview.nextRunAt)}</span></p>
        {:else}
          <p class="text-muted-foreground flex items-center gap-2"><Icon name="clock" />Tidak dibuat otomatis. Pakai "Buat sekarang" untuk minggu ini ({overview.week.range}).</p>
        {/if}
        {#each overview.runs as run (run.weekKey)}
          {@const badge = runStatus(run)}
          <div class="grid gap-0.5">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class="tabular-nums">{run.range}</span>
              <StatusBadge tone={badge.tone} label={badge.label} />
              {#if run.content}<a href={`/content/${run.content.id}`} class="text-foreground text-xs underline underline-offset-4">Buka draft</a>{/if}
            </div>
            {#if run.status === "failed" && run.error}<p class="text-destructive text-xs [overflow-wrap:anywhere]">{run.error}</p>{/if}
          </div>
        {/each}
      </div>

      {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>{/if}
    </Card.Content>
    <Card.Footer class="flex flex-col gap-2 border-t py-4 sm:flex-row sm:items-center sm:justify-between">
      <Button variant="outline" size="sm" onclick={runNow} disabled={running || !templates.length || thisWeekBusy} title="Buat draft minggu ini sekarang, walau jadwal mati">
        <Icon name={running ? "loader" : "play"} class={cn(running && "animate-spin")} />{running ? "Membuat…" : "Buat sekarang"}
      </Button>
      <div class="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center">
        {#if dirty}<span class="text-muted-foreground flex items-center gap-1.5 text-xs"><span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/if}
        <Button variant="ghost" size="sm" onclick={discard} disabled={!dirty || saving}>Batalkan</Button>
        <Button size="sm" onclick={save} disabled={!dirty || saving}>{saving ? "Menyimpan…" : "Simpan"}</Button>
      </div>
    </Card.Footer>
  {/if}
</Card.Root>
