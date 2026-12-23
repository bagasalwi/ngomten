<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";

  /**
   * Penyimpanan (Pengaturan, App Admin): the server's disk or a bucket (Cloudflare R2, Amazon S3,
   * MinIO, any S3-compatible store). A bucket is tried (write, read, delete a small file) before it
   * is saved; "Aktifkan" puts it in charge for new files while the disk's files stay readable;
   * "Pindahkan file lama" copies those over in the background (resumable), then "Hapus salinan di
   * server" frees the disk. The secret key is never sent back: an empty field keeps the saved one.
   */
  type Provider = "r2" | "s3" | "minio" | "other";
  interface PublicBucket { provider: Provider; endpoint: string; region: string; bucket: string; accessKeyId: string; publicUrlBase: string; hasSecret: boolean }
  interface Migration { phase: string; total: number; done: number; copied: number; skipped: number; failed: number; bytesTotal: number; bytesDone: number; failures: string[]; removed?: number; bytesFreed?: number; finishedAt?: string; error?: string; interrupted: boolean }
  interface StorageState {
    active: "local" | "s3"; source: "env" | "settings" | "local"; env: PublicBucket | null; saved: PublicBucket | null; bucketUsed: boolean;
    secretsReady: boolean; localDir: string; local: { files: number; bytes: number } | null; migration: Migration; updatedAt: string | null;
  }

  const PROVIDERS: Array<{ id: Provider; name: string; desc: string }> = [
    { id: "r2", name: "Cloudflare R2", desc: "Tanpa biaya keluar data. Endpoint dari akun R2." },
    { id: "s3", name: "Amazon S3", desc: "Endpoint kosong; isi region bucket." },
    { id: "minio", name: "MinIO", desc: "Server MinIO sendiri." },
    { id: "other", name: "S3 lainnya", desc: "Wasabi, Backblaze B2, DigitalOcean Spaces…" },
  ];

  let info = $state<StorageState | null>(null);
  let loadError = $state("");
  let busy = $state<"" | "test" | "save" | "activate" | "deactivate" | "migrate" | "clean-local">("");
  let message = $state<{ ok: boolean; text: string } | null>(null);
  let form = $state({ provider: "r2" as Provider, endpoint: "", region: "auto", bucket: "", accessKeyId: "", secretAccessKey: "", publicUrlBase: "" });
  let timer: ReturnType<typeof setTimeout> | undefined;

  const mb = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toLocaleString("id-ID", { maximumFractionDigits: 1 })} GB` : `${Math.round(bytes / 1024 ** 2).toLocaleString("id-ID")} MB`;
  const envManaged = $derived(info?.source === "env");
  const shown = $derived(info?.env ?? info?.saved ?? null);
  const moving = $derived(info?.migration.phase === "copying" || info?.migration.phase === "cleaning");
  const badge = $derived.by((): { tone: StatusTone; label: string } => {
    if (!info) return { tone: "neutral", label: "Memuat" };
    if (info.active === "s3") return { tone: "success", label: envManaged ? "Bucket (dari .env)" : `Bucket: ${shown?.bucket || ""}` };
    return { tone: "neutral", label: "Disk server" };
  });
  const providerName = (id?: Provider) => PROVIDERS.find((item) => item.id === id)?.name ?? "Bucket";

  async function load() {
    try {
      const response = await fetch("/api/settings/storage");
      if (!response.ok) throw new Error(String(response.status));
      const next: StorageState = await response.json();
      const first = !info;
      info = next;
      loadError = "";
      if (first && next.saved) form = { ...form, provider: next.saved.provider, endpoint: next.saved.endpoint, region: next.saved.region || "auto", bucket: next.saved.bucket, accessKeyId: "", secretAccessKey: "", publicUrlBase: next.saved.publicUrlBase };
      if (next.migration.phase === "copying" || next.migration.phase === "cleaning") { if (!next.migration.interrupted) poll(); }
    } catch {
      loadError = "Status penyimpanan tidak bisa dimuat. Muat ulang halaman.";
    }
  }
  function poll() {
    clearTimeout(timer);
    timer = setTimeout(load, 2000);
  }

  function choose(provider: Provider) {
    form.provider = provider;
    if (provider !== "s3" && form.region === "") form.region = "auto";
    if (provider === "s3" && form.region === "auto") form.region = "";
  }

  async function send(method: "PUT" | "POST", body: Record<string, unknown>) {
    const response = await fetch("/api/settings/storage", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Permintaan gagal. Coba lagi.");
    return payload;
  }

  async function test() {
    busy = "test"; message = null;
    try {
      await send("POST", { action: "test", ...form });
      message = { ok: true, text: "Bucket bisa dipakai: file uji berhasil ditulis, dibaca, dan dihapus." };
    } catch (error) {
      message = { ok: false, text: error instanceof Error ? error.message : String(error) };
    } finally { busy = ""; }
  }

  async function save(activate: boolean) {
    if (activate) {
      const confirmed = await confirmAction({
        title: `Pakai ${providerName(form.provider)} untuk file baru?`,
        description: "Unggahan dan hasil render berikutnya disimpan di bucket. File yang sudah ada di server tetap terbaca dari server sampai dipindahkan.",
        confirmLabel: "Ya, aktifkan",
      });
      if (!confirmed) return;
    }
    busy = activate ? "activate" : "save"; message = null;
    try {
      info = await send("PUT", { ...form, activate });
      form.secretAccessKey = ""; form.accessKeyId = "";
      message = { ok: true, text: activate ? "Bucket aktif. File baru masuk ke bucket." : "Bucket tersimpan (belum dipakai)." };
      toast.success(activate ? "Bucket aktif" : "Bucket tersimpan");
    } catch (error) {
      message = { ok: false, text: error instanceof Error ? error.message : String(error) };
    } finally { busy = ""; }
  }

  async function action(name: "activate" | "deactivate" | "migrate" | "clean-local") {
    const texts = {
      activate: { title: "Aktifkan bucket yang tersimpan?", description: "File baru disimpan di bucket. File lama tetap terbaca dari server.", confirmLabel: "Ya, aktifkan" },
      deactivate: { title: "Kembali ke disk server?", description: "File baru disimpan di server lagi. File yang sudah ada di bucket tetap terbaca dari bucket.", confirmLabel: "Ya, kembali ke disk" },
      migrate: null,
      "clean-local": { title: "Hapus salinan di server?", description: `Setiap file di server dihapus hanya kalau salinannya di bucket sudah ada dengan ukuran yang sama${info?.local ? ` (sekitar ${mb(info.local.bytes)})` : ""}. Tidak bisa diurungkan.`, confirmLabel: "Ya, hapus salinan" },
    }[name];
    if (texts && !(await confirmAction(texts))) return;
    busy = name; message = null;
    try {
      info = await send("POST", { action: name });
      if (name === "migrate" || name === "clean-local") poll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally { busy = ""; }
  }

  onMount(load);
  onDestroy(() => clearTimeout(timer));
</script>

<Card.Root class="gap-0 py-0" role="region" aria-labelledby="storage-title" data-testid="storage-settings">
  <Card.Header class="flex flex-wrap items-start gap-3 border-b py-4">
    <div class="grid gap-1.5">
      <Card.Title id="storage-title" class="text-base">Penyimpanan</Card.Title>
      <Card.Description>Tempat media konten, hasil render, dan unggahan disimpan: disk server atau bucket S3 (Cloudflare R2, Amazon S3, MinIO).</Card.Description>
    </div>
    <StatusBadge class="ml-auto" tone={badge.tone} label={badge.label} />
  </Card.Header>

  {#if !info}
    <p class="text-muted-foreground px-6 py-4 text-sm" role={loadError ? "alert" : "status"}>{loadError || "Memuat penyimpanan…"}</p>
  {:else}
    <dl class="divide-y border-b">
      <div class="grid gap-1 px-6 py-3">
        <dt class="text-muted-foreground text-xs font-medium">File baru disimpan di</dt>
        {#if info.active === "s3" && shown}
          <dd class="text-sm"><span class="font-medium">{providerName(shown.provider)}</span> · bucket <span class="font-mono">{shown.bucket}</span></dd>
          {#if shown.endpoint}<dd class="text-muted-foreground font-mono text-xs break-all">{shown.endpoint}</dd>{/if}
        {:else}
          <dd class="text-sm">Disk server · <span class="font-mono text-xs break-all">{info.localDir}</span></dd>
          {#if info.bucketUsed && shown}<dd class="text-muted-foreground text-xs">File yang tersimpan di bucket {shown.bucket} tetap terbaca dari sana.</dd>{/if}
        {/if}
      </div>
      {#if info.local}
        <div class="grid gap-1 px-6 py-3">
          <dt class="text-muted-foreground text-xs font-medium">Masih di disk server</dt>
          <dd class="text-sm">{info.local.files.toLocaleString("id-ID")} file · {mb(info.local.bytes)}</dd>
        </div>
      {/if}
    </dl>

    {#if envManaged}
      <p class="text-muted-foreground px-6 py-4 text-sm">Penyimpanan diatur di <code class="bg-muted rounded px-1 font-mono text-xs">.env</code> (<code class="bg-muted rounded px-1 font-mono text-xs">STORAGE_DRIVER</code>). Ubah di sana; pengaturan di halaman ini tidak dipakai selama itu terisi.</p>
    {:else}
      <div class="grid gap-5 px-6 py-5">
        {#if !info.secretsReady}
          <Alert.Root variant="destructive" role="alert">
            <Icon name="warning" />
            <Alert.Title>Kunci rahasia server belum diatur</Alert.Title>
            <Alert.Description>Tambahkan <code class="font-mono text-xs">STORAGE_SECRETS_KEY</code> ke .env (buat dengan <code class="font-mono text-xs">openssl rand -base64 32</code>), mulai ulang layanan, lalu muat ulang halaman ini. Kunci bucket disimpan terenkripsi dengan kunci itu.</Alert.Description>
          </Alert.Root>
        {/if}
        {#if message}
          <Alert.Root variant={message.ok ? "default" : "destructive"} role={message.ok ? "status" : "alert"}>
            <Icon name={message.ok ? "check-circle" : "warning"} />
            <Alert.Title>{message.text}</Alert.Title>
          </Alert.Root>
        {/if}

        <fieldset class="grid gap-3">
          <legend class="mb-3 text-sm font-medium">Penyedia bucket</legend>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {#each PROVIDERS as provider (provider.id)}
              {@const on = form.provider === provider.id}
              <button type="button" onclick={() => choose(provider.id)} aria-pressed={on}
                class={cn("focus-visible:ring-ring/50 grid content-start gap-1 rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-[3px]", on ? "border-primary ring-primary ring-1" : "hover:bg-accent")}>
                <span class="flex items-center justify-between text-sm font-semibold">{provider.name}{#if on}<Icon name="check" size={14} />{/if}</span>
                <span class="text-muted-foreground text-xs leading-snug">{provider.desc}</span>
              </button>
            {/each}
          </div>
        </fieldset>

        <div class="grid gap-4 md:grid-cols-2">
          <div class="grid content-start gap-2 md:col-span-2">
            <Label for="storage-endpoint">Endpoint{form.provider === "s3" ? " (opsional)" : ""}</Label>
            <Input id="storage-endpoint" class="font-mono" bind:value={form.endpoint} autocomplete="off" spellcheck="false"
              placeholder={form.provider === "r2" ? "https://<account-id>.r2.cloudflarestorage.com" : form.provider === "minio" ? "https://minio.contoh.com" : form.provider === "s3" ? "Kosongkan untuk Amazon S3" : "https://s3.contoh.com"} />
            {#if form.provider === "r2"}<p class="text-muted-foreground text-xs">Cloudflare → R2 → bucket → Settings → <span class="font-medium">S3 API</span>. Tanpa nama bucket di akhir alamat.</p>{/if}
          </div>
          <div class="grid content-start gap-2">
            <Label for="storage-bucket">Nama bucket</Label>
            <Input id="storage-bucket" class="font-mono" bind:value={form.bucket} autocomplete="off" spellcheck="false" placeholder="nama-bucket" />
          </div>
          <div class="grid content-start gap-2">
            <Label for="storage-region">Region</Label>
            <Input id="storage-region" class="font-mono" bind:value={form.region} autocomplete="off" spellcheck="false" placeholder={form.provider === "s3" ? "ap-southeast-1" : "auto"} />
            {#if form.provider === "r2"}<p class="text-muted-foreground text-xs">R2 memakai <code class="font-mono">auto</code>.</p>{/if}
          </div>
          <div class="grid content-start gap-2">
            <Label for="storage-key">Access Key ID</Label>
            <Input id="storage-key" class="font-mono" bind:value={form.accessKeyId} autocomplete="off" spellcheck="false"
              placeholder={info.saved?.accessKeyId ? `Tersimpan: ${info.saved.accessKeyId}` : ""} />
            {#if form.provider === "r2"}<p class="text-muted-foreground text-xs">R2 → Manage API tokens → buat token dengan izin <span class="font-medium">Object Read &amp; Write</span> untuk bucket ini.</p>{/if}
          </div>
          <div class="grid content-start gap-2">
            <Label for="storage-secret">Secret Access Key</Label>
            <Input id="storage-secret" type="password" class="font-mono" bind:value={form.secretAccessKey} autocomplete="new-password"
              placeholder={info.saved?.hasSecret ? "Tersimpan. Kosongkan untuk tetap memakai" : ""} />
            <p class="text-muted-foreground text-xs">Disimpan terenkripsi di server dan tidak pernah ditampilkan lagi.</p>
          </div>
          <div class="grid content-start gap-2 md:col-span-2">
            <Label for="storage-public">URL publik bucket (opsional)</Label>
            <Input id="storage-public" class="font-mono" bind:value={form.publicUrlBase} autocomplete="off" spellcheck="false" placeholder="https://media.contoh.com" />
            <p class="text-muted-foreground text-xs">Domain bucket (r2.dev atau domain sendiri), untuk dicatat. File tetap disajikan lewat Ngomten dengan izin login.</p>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <Button variant="outline" onclick={test} disabled={!!busy}>
            {#if busy === "test"}<Icon name="loader" class="is-spinning" />{:else}<Icon name="zap" />{/if}Tes koneksi
          </Button>
          <Button variant="outline" onclick={() => save(false)} disabled={!!busy || !info.secretsReady}>
            {#if busy === "save"}<Icon name="loader" class="is-spinning" />{/if}Simpan
          </Button>
          {#if info.active !== "s3"}
            <Button onclick={() => save(true)} disabled={!!busy || !info.secretsReady}>
              {#if busy === "activate"}<Icon name="loader" class="is-spinning" />{/if}Simpan &amp; aktifkan
            </Button>
          {:else}
            <Button variant="outline" class="sm:ml-auto" onclick={() => action("deactivate")} disabled={!!busy || moving}>Kembali ke disk server</Button>
          {/if}
        </div>
      </div>
    {/if}

    {#if info.active === "s3" && (info.local?.files || info.migration.phase !== "idle")}
      {@const m = info.migration}
      {@const pct = m.total ? Math.round((m.done / m.total) * 100) : 0}
      <div class="grid gap-3 border-t px-6 py-5" data-testid="storage-migration">
        <div class="grid gap-1">
          <h3 class="text-sm font-semibold">Pindahkan file lama ke bucket</h3>
          <p class="text-muted-foreground text-sm">File yang sudah ada di server disalin ke bucket di latar belakang; file yang sudah ada di bucket dilewati. Kalau terhenti, jalankan lagi untuk melanjutkan. Setelah semua tersalin, salinan di server bisa dihapus untuk melegakan disk.</p>
        </div>
        {#if moving || m.phase !== "idle"}
          <div class="grid gap-1.5" role="status" aria-live="polite">
            <div class="bg-muted h-2 overflow-hidden rounded-full"><div class="bg-primary h-full transition-[width]" style="width:{pct}%"></div></div>
            <p class="text-xs">
              {#if m.phase === "copying"}Menyalin {m.done.toLocaleString("id-ID")} dari {m.total.toLocaleString("id-ID")} file ({mb(m.bytesDone)} dari {mb(m.bytesTotal)}){m.interrupted ? " · terhenti" : "…"}
              {:else if m.phase === "cleaning"}Menghapus salinan di server: {m.done.toLocaleString("id-ID")} dari {m.total.toLocaleString("id-ID")} file{m.interrupted ? " · terhenti" : "…"}
              {:else if m.phase === "copied"}Selesai: {m.copied.toLocaleString("id-ID")} file disalin, {m.skipped.toLocaleString("id-ID")} sudah ada.
              {:else if m.phase === "cleaned"}Salinan di server dihapus: {(m.removed ?? 0).toLocaleString("id-ID")} file, {mb(m.bytesFreed ?? 0)} lega.
              {:else if m.phase === "failed"}{m.error || "Pemindahan gagal."}{/if}
            </p>
            {#if m.failures.length}<ul class="text-muted-foreground list-disc pl-5 font-mono text-xs">{#each m.failures as failure (failure)}<li class="break-all">{failure}</li>{/each}</ul>{/if}
          </div>
        {/if}
        <div class="flex flex-wrap gap-2">
          <Button variant={m.phase === "copied" || m.phase === "cleaned" ? "outline" : "default"} onclick={() => action("migrate")} disabled={!!busy || (moving && !m.interrupted)}>
            {#if busy === "migrate"}<Icon name="loader" class="is-spinning" />{/if}{m.phase === "idle" ? "Pindahkan file lama" : m.interrupted || m.phase === "failed" ? "Lanjutkan" : "Periksa & salin lagi"}
          </Button>
          {#if m.phase === "copied" || m.phase === "cleaned"}
            <Button variant="outline" class="hover:text-destructive" onclick={() => action("clean-local")} disabled={!!busy || moving || !info.local?.files}>
              {#if busy === "clean-local"}<Icon name="loader" class="is-spinning" />{/if}Hapus salinan di server
            </Button>
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</Card.Root>
