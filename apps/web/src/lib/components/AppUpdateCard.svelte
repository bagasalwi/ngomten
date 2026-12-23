<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import type { StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { shownSteps, updateBlocker, type UpdateInfo } from "$lib/self-update";
  import { cn } from "$lib/utils.js";

  /**
   * Pembaruan aplikasi (Pengaturan, App Admin): the installed version, "Periksa pembaruan", the
   * list of what is new, and "Perbarui sekarang", which runs the server's update script. While it
   * runs the web service is down for a few minutes: the card keeps asking until it answers again
   * and then shows how the run ended.
   */
  let info = $state<UpdateInfo | null>(null);
  let loadError = $state("");
  let checking = $state(false);
  let starting = $state(false);
  /** The server stopped answering during a run (it is being restarted). */
  let away = $state(false);
  /** This page started or watched a run: when it ends well, the page's own code is old. */
  let watched = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Folded on a phone; a run going on, or one that failed, is open by itself. */
  let open = $state(false);

  const running = $derived(info?.run?.state === "running" || starting);
  const blocker = $derived(info ? updateBlocker(info) : "");
  const steps = $derived(shownSteps(Boolean(info?.migrations.length || info?.run?.migrations.length || info?.run?.backup || info?.run?.step === "backup" || info?.run?.step === "migrate")));
  const stepAt = $derived(info?.run ? steps.findIndex(([id]) => id === info!.run!.step) : -1);
  const badge = $derived.by((): { tone: StatusTone; label: string } => {
    if (!info) return loadError ? { tone: "danger", label: "Tidak bisa dimuat" } : { tone: "neutral", label: "Memuat" };
    if (running) return { tone: "info", label: "Sedang diperbarui" };
    if (!info.enabled) return { tone: "neutral", label: "Belum diaktifkan" };
    if (info.incoming.length) return { tone: "warning", label: `${info.incoming.length} perubahan baru` };
    return info.checked ? { tone: "success", label: "Versi terbaru" } : { tone: "neutral", label: "Belum diperiksa" };
  });
  const day = (iso: string) => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

  async function load(check = false): Promise<boolean> {
    try {
      const response = await fetch(`/api/settings/update${check ? "?check=1" : ""}`);
      if (!response.ok) throw new Error(String(response.status));
      info = await response.json();
      loadError = "";
      away = false;
      return true;
    } catch {
      if (info?.run?.state === "running" || starting) away = true;
      else loadError = "Status pembaruan tidak bisa dimuat. Muat ulang halaman.";
      return false;
    }
  }

  /** Asks again every few seconds while a run is going on, through the minutes the server is away. */
  function watch() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      await load();
      if (info?.run?.state === "running" || away) watch();
      else finish();
    }, 2500);
  }
  function finish() {
    starting = false;
    if (!watched || !info?.run) return;
    if (info.run.state === "done") toast.success(info.run.message || "Aplikasi diperbarui.");
    else toast.error("Pembaruan gagal. Rinciannya ada di kartu Pembaruan aplikasi.");
  }

  async function check() {
    checking = true;
    await load(true);
    checking = false;
    if (info?.checkError) toast.error(info.checkError);
  }

  async function update() {
    if (!info || blocker) return;
    const migrations = info.migrations.length;
    const confirmed = await confirmAction({
      title: "Perbarui aplikasi sekarang?",
      description: [
        "Aplikasi berhenti beberapa menit untuk semua pengguna selama kode diambil dan dibangun ulang.",
        info.runningJobs ? `${info.runningJobs} pekerjaan di antrean sedang berjalan dan akan diulang setelah aplikasi menyala lagi.` : "",
        migrations ? `Pembaruan ini membawa ${migrations} migrasi database. Database dicadangkan dulu ke folder backups di server.` : "",
        "Kalau gagal, versi sebelumnya dinyalakan kembali.",
      ].filter(Boolean).join(" "),
      confirmLabel: "Ya, perbarui",
    });
    if (!confirmed) return;
    starting = true;
    watched = true;
    try {
      const response = await fetch("/api/settings/update", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Pembaruan tidak bisa dimulai.");
      watch();
    } catch (error) {
      starting = false;
      toast.error(error instanceof Error && error.message ? error.message : "Pembaruan tidak bisa dimulai.");
      void load();
    }
  }

  onMount(async () => {
    await load();
    if (info?.run?.state === "running" || info?.run?.state === "failed") open = true;
    if (info?.run?.state === "running") { watched = true; watch(); }
  });
  onDestroy(() => clearTimeout(timer));
</script>

<FoldCard flush bind:open title="Pembaruan aplikasi" titleId="update-title" status={badge} data-testid="app-update" description="Ambil versi terbaru dari repositori, bangun ulang, lalu nyalakan lagi layanannya.">
  {#if !info}
    <p class="text-muted-foreground px-(--card-spacing) py-4 text-sm" role={loadError ? "alert" : "status"}>{loadError || "Memuat status pembaruan…"}</p>
  {:else}
    <div class="divide-y">
      <div class="grid gap-1 px-(--card-spacing) py-3">
        <p class="text-muted-foreground text-xs font-medium">Versi terpasang</p>
        {#if info.current}
          <div class="text-sm"><span class="font-mono font-medium" data-testid="update-current">{info.current.hash}</span> · {info.current.subject}</div>
          <div class="text-muted-foreground text-xs">{day(info.current.date)}{info.branch ? ` · branch ${info.branch}` : ""}</div>
        {:else}
          <div class="text-muted-foreground text-sm">Tidak diketahui.</div>
        {/if}
      </div>

      {#if running && info.run}
        <div class="grid gap-3 px-(--card-spacing) py-4" role="status" aria-live="polite" data-testid="update-progress">
          <ol class="grid gap-1.5">
            {#each steps as [id, label], index (id)}
              <li class={cn("flex items-center gap-2 text-sm", index > stepAt && "text-muted-foreground")}>
                {#if index > stepAt}<span class="grid size-[15px] place-items-center" aria-hidden="true"><span class="bg-muted-foreground/50 size-1.5 rounded-full"></span></span>{:else}<Icon name={index < stepAt ? "check" : "loader"} size={15} class={index === stepAt ? "is-spinning" : ""} />{/if}
                <span class={index === stepAt ? "font-medium" : ""}>{label}</span>
              </li>
            {/each}
          </ol>
          <p class="text-muted-foreground text-xs">{away ? "Aplikasi sedang dimulai ulang. Halaman ini tersambung lagi sendiri; jangan ditutup." : "Biarkan halaman ini terbuka. Aplikasi akan berhenti sebentar saat dibangun ulang."}</p>
        </div>
      {:else if running}
        <p class="text-muted-foreground flex items-center gap-2 px-(--card-spacing) py-4 text-sm" role="status"><Icon name="loader" size={15} class="is-spinning" />Memulai pembaruan…</p>
      {:else}
        {#if info.run && info.run.state === "failed"}
          <div class="grid gap-2 px-(--card-spacing) py-4">
            <Alert.Root variant="destructive" role="alert" data-testid="update-failed">
              <Icon name="alert-triangle" />
              <Alert.Title>Pembaruan terakhir gagal</Alert.Title>
              <Alert.Description>
                <span class="block">{info.run.message}</span>
                {#if info.run.migrations.length}<span class="block">Migrasi yang sudah berjalan: {info.run.migrations.join(", ")}.</span>{/if}
                {#if info.run.backup}<span class="block">Cadangan database: <span class="font-mono text-xs">{info.run.backup}</span></span>{/if}
              </Alert.Description>
            </Alert.Root>
            {#if info.log}
              <details class="text-xs">
                <summary class="text-muted-foreground cursor-pointer py-1">Catatan dari server</summary>
                <pre class="bg-muted mt-1 max-h-64 overflow-auto rounded-md p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">{info.log}</pre>
              </details>
            {/if}
          </div>
        {:else if info.run && info.run.state === "done" && watched}
          <div class="px-(--card-spacing) py-4">
            <Alert.Root role="status" data-testid="update-done">
              <Icon name="check-circle" />
              <Alert.Title>{info.run.message}</Alert.Title>
              <Alert.Description>
                <span class="block">Muat ulang halaman supaya tampilan memakai versi baru.</span>
                {#if info.run.migrations.length}<span class="block">Migrasi yang dijalankan: {info.run.migrations.join(", ")}. Cadangan: <span class="font-mono text-xs">{info.run.backup}</span></span>{/if}
              </Alert.Description>
            </Alert.Root>
          </div>
        {/if}

        {#if !info.enabled}
          <div class="grid gap-1 px-(--card-spacing) py-3">
            <p class="text-muted-foreground text-xs font-medium">Cara mengaktifkan</p>
            <div class="text-sm">Tambahkan <code class="bg-muted rounded px-1 font-mono text-[0.85em]">SELF_UPDATE=1</code> ke file .env di server, lalu nyalakan ulang layanan web.</div>
            <div class="text-muted-foreground text-xs">Sengaja mati dari awal: tombol ini menghentikan dan membangun ulang aplikasi. Langkah lengkapnya ada di PRODUCTION.md.</div>
          </div>
        {:else if info.unavailable}
          <p class="px-(--card-spacing) py-3 text-sm" role="alert">{info.unavailable}</p>
        {:else if info.incoming.length}
          <div class="grid gap-2 px-(--card-spacing) py-3" data-testid="update-incoming">
            <p class="text-muted-foreground text-xs font-medium">Yang baru di repositori ({info.incoming.length})</p>
            <div>
              <ul class="grid gap-1.5">
                {#each info.incoming.slice(0, 6) as commit (commit.hash)}
                  <li class="text-sm"><span class="text-muted-foreground font-mono text-xs">{commit.hash}</span> {commit.subject}</li>
                {/each}
              </ul>
              {#if info.incoming.length > 6}<p class="text-muted-foreground mt-1.5 text-xs">dan {info.incoming.length - 6} perubahan lainnya.</p>{/if}
            </div>
            {#if info.migrations.length}
              <div class="text-muted-foreground text-xs">Membawa {info.migrations.length} migrasi database ({info.migrations.join(", ")}). Database dicadangkan dulu sebelum dijalankan.</div>
            {/if}
            {#if blocker}<div class="text-destructive text-xs" role="alert">{blocker}</div>{/if}
          </div>
        {:else}
          <p class="text-muted-foreground px-(--card-spacing) py-3 text-sm">{info.ahead > 0 || info.dirty ? blocker : info.checked ? "Tidak ada yang baru: aplikasi sudah di versi terbaru." : "Periksa dulu apakah ada versi yang lebih baru di repositori."}</p>
        {/if}
      {/if}
    </div>

    {#if info.enabled && !info.unavailable && !running}
      <Card.Footer class="flex flex-col gap-2 border-t py-4 max-sm:items-stretch sm:flex-row sm:justify-end">
        <Button variant="outline" onclick={check} disabled={checking} data-testid="update-check"><Icon name={checking ? "loader" : "refresh"} class={checking ? "is-spinning" : ""} />{checking ? "Memeriksa…" : "Periksa pembaruan"}</Button>
        {#if info.incoming.length && !blocker}
          <Button onclick={update} disabled={checking} data-testid="update-run"><Icon name="download" />Perbarui sekarang</Button>
        {/if}
      </Card.Footer>
    {/if}
  {/if}
</FoldCard>
