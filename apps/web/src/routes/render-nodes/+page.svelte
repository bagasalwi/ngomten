<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  let { data } = $props();

  // The node program per OS is served by this server (/api/render-nodes/download/<file>).
  const OS_NOTE: Record<string, string> = {
    windows: "Windows memperingatkan file tanpa tanda tangan: pilih \"More info\" lalu \"Run anyway\".",
    macos: "macOS memblokir program yang di-download: klik kanan → Open sekali, atau jalankan xattr -d com.apple.quarantine <file>.",
    linux: "Beri izin jalan: chmod +x <file>.",
  };
  const size = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
  // Empty until chosen: `picked` then falls back to the first build (the list can change on refresh).
  let pickedFile = $state("");
  const picked = $derived(data.downloads.find((item) => item.file === pickedFile) ?? data.downloads[0] ?? null);
  // "Download program" downloads the build for this computer when it can tell (Windows, Linux x64);
  // a Mac (Apple Silicon or Intel?) and phones jump to the table.
  let thisOs = $state<"windows" | "linux" | null>(null);
  $effect(() => {
    const ua = navigator.userAgent;
    thisOs = /Windows/i.test(ua) ? "windows" : /Linux/i.test(ua) && !/Android/i.test(ua) ? "linux" : null;
  });
  const mine = $derived(thisOs ? data.downloads.find((item) => item.os === thisOs && item.arch === "x64") ?? null : null);
  // A large file starts quietly in the browser's download list; say so, and that an .exe may be held.
  const downloadStarted = (item: { size: number; os: string }) => toast.info(`Download ${size(item.size)} dimulai: lihat daftar download browser.`, {
    description: item.os === "windows" ? "Kalau browser menahannya (\"jarang di-download\"), buka daftar download lalu pilih Simpan / Keep." : undefined,
  });
  const connectCommand = $derived((token: string) => picked ? `${picked.file.endsWith(".exe") ? `.\\${picked.file}` : `./${picked.file}`} --connect ${data.serverUrl} ${token}` : "");
  const STATE: Record<string, { label: string; tone: StatusTone }> = {
    online: { label: "Menyala", tone: "success" }, paused: { label: "Jeda", tone: "warning" }, offline: { label: "Mati", tone: "neutral" }, revoked: { label: "Dicabut", tone: "neutral" },
  };
  // Not taken or failed: the server does the encode itself, so nothing is lost.
  const TASK: Record<string, { label: string; tone: StatusTone }> = {
    queued: { label: "Menunggu", tone: "neutral" }, claimed: { label: "Dikerjakan", tone: "info" }, done: { label: "Selesai", tone: "success" },
    failed: { label: "Gagal, dikerjakan server", tone: "warning" }, cancelled: { label: "Dikerjakan server", tone: "neutral" },
  };
  /** "ffmpeg version 9.0.2-full_build Copyright …" → "ffmpeg 9.0.2". */
  const ffmpegVersion = (text: string | null | undefined) => text?.replace(/^ffmpeg version\s+n?([\d.]+).*$/is, "ffmpeg $1") ?? "";
  // Rows that stack by themselves: the text gives way and wraps, the button stays in view.
  const ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 px-(--card-spacing) py-3";
  const when = (value: string | null) => {
    if (!value) return "—";
    const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return `${Math.max(1, seconds)} detik lalu`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} menit lalu`;
    return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  };
  const span = (from: string | null, to: string | null) => (from && to ? `${Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000)} dtk` : "—");
  const anyOnline = $derived(data.nodes.some((node) => node.state === "online"));

  // Live status: the page refreshes while it is open.
  $effect(() => { const timer = setInterval(() => void invalidateAll(), 10_000); return () => clearInterval(timer); });

  let addOpen = $state(false);
  let name = $state("");
  let busy = $state(false);
  let created = $state<{ name: string; token: string } | null>(null);
  async function addNode() {
    busy = true;
    try {
      const response = await fetch("/api/render-nodes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(body.error || "Mesin gagal ditambahkan."); return; }
      created = { name: body.node.name, token: body.token };
      name = "";
      await invalidateAll();
    } finally { busy = false; }
  }
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} tersalin.`); } catch { toast.error("Browser menolak menyalin. Pilih teksnya lalu salin."); }
  }
  async function revoke(node: { id: string; name: string }) {
    if (!window.confirm(`Cabut "${node.name}"? Tokennya langsung berhenti bekerja; render yang sedang ia kerjakan diambil alih server.`)) return;
    const response = await fetch(`/api/render-nodes/${node.id}`, { method: "DELETE" });
    if (!response.ok) { toast.error("Mesin gagal dicabut."); return; }
    toast.success(`"${node.name}" dicabut.`);
    await invalidateAll();
  }
</script>

<svelte:head><title>Mesin render · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Mesin render">
    {#snippet description()}Komputer yang ikut meng-encode video lewat program Ngomten Render. Kalau tidak ada yang mengambil dalam 20 detik, atau mesinnya berhenti, server yang mengerjakan; hasilnya sama persis.{/snippet}
    {#snippet actions()}
      {#if mine}
        <Button variant="outline" href={`/api/render-nodes/download/${mine.file}`} download={mine.file} onclick={() => downloadStarted(mine)}><Icon name="download" />Download untuk {mine.os === "windows" ? "Windows" : "Linux"}</Button>
      {:else}
        <Button variant="outline" href="#program"><Icon name="download" />Download program</Button>
      {/if}
      <Button onclick={() => { created = null; addOpen = true; }}><Icon name="plus" />Tambah mesin</Button>
    {/snippet}
  </PageHeader>

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="nodes-heading">
    <Card.Header class="border-b py-4">
      <Card.Title id="nodes-heading">Mesin</Card.Title>
      <Card.Description>{anyOnline ? "Ada mesin yang menyala: render video berikutnya ditawarkan ke sana." : "Tidak ada mesin yang menyala: semua render dikerjakan server."}</Card.Description>
    </Card.Header>
    {#if !data.nodes.length}
      <EmptyState icon="monitor" text="Belum ada mesin: semua render dikerjakan server." />
    {:else}
      <ul class="divide-y">
        {#each data.nodes as node (node.id)}
          <li class={ROW}>
            <div class="grid min-w-0 flex-1 basis-56 gap-0.5">
              <span class="flex flex-wrap items-center gap-2 text-sm font-medium">{node.name}<StatusBadge tone={STATE[node.state].tone} label={STATE[node.state].label} /></span>
              <span class="text-muted-foreground text-xs">{[node.platform, node.cores ? `${node.cores} core` : "", node.version ? `v${node.version}` : "", node.gpu ? `${node.gpu.encoder}${node.gpu.name ? ` (${node.gpu.name})` : ""}` : "", ffmpegVersion(node.ffmpeg)].filter(Boolean).join(" · ") || "Belum pernah terhubung"}</span>
              <span class="text-muted-foreground text-xs tabular-nums">{node.lastSeenAt ? `Melapor ${when(node.lastSeenAt)} · ` : ""}{node.tasksDone} encode selesai</span>
            </div>
            {#if node.state !== "revoked"}<Button size="sm" variant="outline" class="hover:text-destructive" onclick={() => revoke(node)}>Cabut</Button>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Card.Root>

  <Card.Root id="program" class="gap-0 py-0" role="region" aria-labelledby="downloads-heading">
    <Card.Header class="border-b py-4">
      <Card.Title id="downloads-heading">Program Ngomten Render</Card.Title>
      <Card.Description>Satu file per sistem, dibangun di server ini. ffmpeg tidak ikut: pasang sendiri di komputer itu (perintahnya di bawah).</Card.Description>
    </Card.Header>
    {#if !data.downloads.length}
      <EmptyState icon="download" text="Belum ada program di folder download server (RENDER_NODE_DOWNLOADS_DIR)." />
    {:else}
      <ul class="divide-y">
        {#each data.downloads as item (item.file)}
          <li class={ROW}>
            <div class="grid min-w-0 flex-1 basis-56 gap-1">
              <span class="text-sm font-medium">{item.label}<span class="text-muted-foreground ms-2 text-xs font-normal tabular-nums">v{item.version} · {size(item.size)}</span></span>
              <span class="text-muted-foreground text-xs">Pasang ffmpeg dulu: <code class="bg-muted rounded px-1.5 py-0.5 font-mono [overflow-wrap:anywhere]">{data.ffmpegInstall[item.os]}</code></span>
            </div>
            <Button size="sm" variant="outline" href={`/api/render-nodes/download/${item.file}`} download={item.file} onclick={() => downloadStarted(item)} aria-label={`Download untuk ${item.label}`}><Icon name="download" />Download</Button>
          </li>
        {/each}
      </ul>
      <div class="text-muted-foreground grid gap-1.5 border-t px-(--card-spacing) py-4 text-sm">
        <p class="text-foreground font-medium">Cara memakai</p>
        <ol class="list-decimal ps-5">
          <li>Pasang ffmpeg (perintahnya di atas), lalu download program untuk sistem itu.</li>
          <li>Tambah mesin di atas: dapat alamat server dan token, sekaligus perintah <code class="font-mono text-xs">--connect</code> yang tinggal ditempel di terminal.</li>
          <li>Setelah itu cukup jalankan programnya; alamat dan token tersimpan di komputer itu. Selama programnya terbuka, status di sini "Menyala".</li>
        </ol>
        <p>Checksum: <a href={`/api/render-nodes/download/SHA256SUMS.txt`} class="underline underline-offset-2">SHA256SUMS.txt</a>.</p>
      </div>
    {/if}
  </Card.Root>

  {#if data.tasks.length}
    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="tasks-heading">
      <Card.Header class="border-b py-4"><Card.Title id="tasks-heading">Encode terakhir</Card.Title><Card.Description>Render video yang ditawarkan ke mesin.</Card.Description></Card.Header>
      <ul class="divide-y">
        {#each data.tasks as task (task.id)}
          {@const state = TASK[task.status] ?? { label: task.status, tone: "neutral" as const }}
          <li class={ROW}>
            <div class="grid min-w-0 flex-1 basis-48 gap-0.5">
              <span class="truncate text-sm font-medium">{#if task.bench}Uji encode{:else if task.output}<a href={`/content/${task.output.contentId}?output=${task.outputId}`} class="text-foreground no-underline hover:underline">{task.output.name || task.outputId}</a>{:else}{task.outputId}{/if}</span>
              <span class="text-muted-foreground text-xs tabular-nums">{[when(task.createdAt), task.nodeName, task.completedAt ? span(task.claimedAt, task.completedAt) : "", task.report ? `${task.report.encoder}${task.report.fallback ? " (GPU gagal)" : ""}: ambil ${task.report.download}, encode ${task.report.encode}, kirim ${task.report.upload} dtk` : ""].filter(Boolean).join(" · ")}</span>
            </div>
            <span title={task.error || undefined}><StatusBadge tone={state.tone} label={`${state.label}${task.status === "claimed" ? ` ${task.progress}%` : ""}`} /></span>
          </li>
        {/each}
      </ul>
    </Card.Root>
  {/if}
</div>

<Dialog.Root bind:open={addOpen}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{created ? `Mesin "${created.name}" dibuat` : "Tambah mesin render"}</Dialog.Title>
      <Dialog.Description>{created ? "Salin token ini sekarang: ia hanya tampil sekali." : "Beri nama komputernya, lalu tempel alamat server dan token di aplikasi Ngomten Render."}</Dialog.Description>
    </Dialog.Header>
    {#if created}
      <div class="grid gap-3">
        <div class="grid gap-1.5"><Label for="node-server">Alamat server</Label><div class="flex gap-2"><Input id="node-server" readonly value={data.serverUrl} class="font-mono text-sm" /><Button variant="outline" onclick={() => copy(data.serverUrl, "Alamat")}><Icon name="copy" /></Button></div></div>
        <div class="grid gap-1.5"><Label for="node-token">Token</Label><div class="flex gap-2"><Input id="node-token" readonly value={created.token} class="font-mono text-sm" /><Button variant="outline" onclick={() => copy(created!.token, "Token")}><Icon name="copy" /></Button></div></div>
        {#if data.downloads.length}
          <div class="grid gap-1.5">
            <Label for="node-os">Perintah hubungkan (jalankan sekali di folder tempat programnya)</Label>
            <select id="node-os" class="border-input bg-background h-9 rounded-md border px-2 text-sm" value={picked?.file ?? ""} onchange={(event) => (pickedFile = event.currentTarget.value)}>
              {#each data.downloads as item (item.file)}<option value={item.file}>{item.label}</option>{/each}
            </select>
            <div class="flex gap-2"><Input readonly value={connectCommand(created.token)} class="font-mono text-xs" /><Button variant="outline" onclick={() => copy(connectCommand(created!.token), "Perintah")}><Icon name="copy" /></Button></div>
            {#if picked}<p class="text-muted-foreground text-xs">{OS_NOTE[picked.os]}</p>{/if}
          </div>
        {/if}
        <ol class="text-muted-foreground list-decimal ps-5 text-sm">
          <li>Pasang ffmpeg, download program Ngomten Render (kartu "Program" di halaman ini).</li>
          <li>Jalankan perintah hubungkan di atas sekali; sesudahnya cukup jalankan programnya.</li>
          <li>Statusnya muncul di sini sebagai "Menyala".</li>
        </ol>
      </div>
      <Dialog.Footer><Button onclick={() => (addOpen = false)}>Selesai</Button></Dialog.Footer>
    {:else}
      <form class="grid gap-3" onsubmit={(event) => { event.preventDefault(); void addNode(); }}>
        <div class="grid gap-1.5"><Label for="node-name">Nama mesin</Label><Input id="node-name" bind:value={name} maxlength={120} placeholder="Contoh: PC Studio" /></div>
        <Dialog.Footer><Button type="submit" disabled={busy || !name.trim()}>{busy ? "Membuat…" : "Buat token"}</Button></Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
