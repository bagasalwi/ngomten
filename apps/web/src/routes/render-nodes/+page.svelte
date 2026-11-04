<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  let { data } = $props();

  // The node program per OS is served by this server (/api/render-nodes/download/<file>).
  const OS_NOTE: Record<string, string> = {
    windows: "Windows memperingatkan file tanpa tanda tangan: pilih \"More info\" lalu \"Run anyway\".",
    macos: "macOS memblokir program yang diunduh: klik kanan → Open sekali, atau jalankan xattr -d com.apple.quarantine <file>.",
    linux: "Beri izin jalan: chmod +x <file>.",
  };
  const size = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
  // Empty until chosen: `picked` then falls back to the first build (the list can change on refresh).
  let pickedFile = $state("");
  const picked = $derived(data.downloads.find((item) => item.file === pickedFile) ?? data.downloads[0] ?? null);
  // "Unduh program" downloads the build for this computer when it can tell (Windows, Linux x64);
  // a Mac (Apple Silicon or Intel?) and phones jump to the table.
  let thisOs = $state<"windows" | "linux" | null>(null);
  $effect(() => {
    const ua = navigator.userAgent;
    thisOs = /Windows/i.test(ua) ? "windows" : /Linux/i.test(ua) && !/Android/i.test(ua) ? "linux" : null;
  });
  const mine = $derived(thisOs ? data.downloads.find((item) => item.os === thisOs && item.arch === "x64") ?? null : null);
  // A large file starts quietly in the browser's download list; say so, and that an .exe may be held.
  const downloadStarted = (item: { size: number; os: string }) => toast.info(`Unduhan ${size(item.size)} dimulai: lihat daftar unduhan browser.`, {
    description: item.os === "windows" ? "Kalau browser menahannya (\"jarang diunduh\"), buka daftar unduhan lalu pilih Simpan / Keep." : undefined,
  });
  const connectCommand = $derived((token: string) => picked ? `${picked.file.endsWith(".exe") ? `.\\${picked.file}` : `./${picked.file}`} --connect ${data.serverUrl} ${token}` : "");
  const STATE: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
    online: { label: "Menyala", variant: "default" }, paused: { label: "Jeda", variant: "secondary" },
    offline: { label: "Mati", variant: "outline" }, revoked: { label: "Dicabut", variant: "destructive" },
  };
  const TASK: Record<string, string> = { queued: "Menunggu", claimed: "Dikerjakan", done: "Selesai", failed: "Gagal → server", cancelled: "Tidak diambil → server" };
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

<svelte:head><title>Mesin render · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Mesin render">
    {#snippet description()}Komputer yang meng-encode video untuk server lewat program Mokusocial Render (Windows, macOS, Linux). Selama ada mesin yang menyala, encode video diserahkan ke sana; kalau tidak ada yang mengambil dalam 20 detik, atau mesinnya berhenti, server yang mengerjakan. Hasilnya sama persis.{/snippet}
    {#snippet actions()}
      {#if mine}
        <Button variant="outline" href={`/api/render-nodes/download/${mine.file}`} download={mine.file} onclick={() => downloadStarted(mine)}><Icon name="download" />Unduh untuk {mine.os === "windows" ? "Windows" : "Linux"}</Button>
      {:else}
        <Button variant="outline" href="#unduh"><Icon name="download" />Unduh program</Button>
      {/if}
      <Button onclick={() => { created = null; addOpen = true; }}><Icon name="plus" />Tambah mesin</Button>
    {/snippet}
  </PageHeader>

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="nodes-heading">
    <Card.Header class="border-b py-4">
      <Card.Title id="nodes-heading" class="text-base">Mesin</Card.Title>
      <Card.Description>{anyOnline ? "Ada mesin yang menyala: render video berikutnya ditawarkan ke sana." : "Tidak ada mesin yang menyala: semua render dikerjakan server."}</Card.Description>
    </Card.Header>
    {#if !data.nodes.length}
      <Empty.Root class="py-10">
        <Empty.Header><Empty.Title>Belum ada mesin</Empty.Title><Empty.Description>Tambah mesin, unduh program Mokusocial Render untuk komputernya, lalu hubungkan dengan alamat server dan tokennya.</Empty.Description></Empty.Header>
      </Empty.Root>
    {:else}
      <Table.Root>
        <Table.Header><Table.Row><Table.Head>Nama</Table.Head><Table.Head>Status</Table.Head><Table.Head class="hidden md:table-cell">Komputer</Table.Head><Table.Head>Terakhir melapor</Table.Head><Table.Head class="text-right">Selesai</Table.Head><Table.Head><span class="sr-only">Aksi</span></Table.Head></Table.Row></Table.Header>
        <Table.Body>
          {#each data.nodes as node (node.id)}
            <Table.Row>
              <Table.Cell class="font-medium">{node.name}</Table.Cell>
              <Table.Cell><Badge variant={STATE[node.state].variant}>{STATE[node.state].label}</Badge></Table.Cell>
              <Table.Cell class="text-muted-foreground hidden text-xs md:table-cell">{[node.platform, node.cores ? `${node.cores} core` : "", node.version ? `v${node.version}` : ""].filter(Boolean).join(" · ") || "—"}{#if node.gpu}<span class="text-foreground block truncate">{node.gpu.encoder}{node.gpu.name ? ` · ${node.gpu.name}` : ""}</span>{/if}{#if node.ffmpeg}<span class="block truncate">{node.ffmpeg}</span>{/if}</Table.Cell>
              <Table.Cell class="text-muted-foreground text-sm">{when(node.lastSeenAt)}</Table.Cell>
              <Table.Cell class="text-right tabular-nums">{node.tasksDone}</Table.Cell>
              <Table.Cell class="text-right">{#if node.state !== "revoked"}<Button size="sm" variant="ghost" onclick={() => revoke(node)}>Cabut</Button>{/if}</Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
  </Card.Root>

  <Card.Root id="unduh" class="gap-0 py-0" role="region" aria-labelledby="downloads-heading">
    <Card.Header class="border-b py-4">
      <Card.Title id="downloads-heading" class="text-base">Program Mokusocial Render</Card.Title>
      <Card.Description>Satu file per sistem, dibangun di server ini. ffmpeg tidak ikut: pasang sendiri di komputer itu (perintahnya di bawah).</Card.Description>
    </Card.Header>
    {#if !data.downloads.length}
      <Empty.Root class="py-10"><Empty.Header><Empty.Title>Belum ada file</Empty.Title><Empty.Description>Taruh hasil `bun build --compile` di folder unduhan server (RENDER_NODE_DOWNLOADS_DIR).</Empty.Description></Empty.Header></Empty.Root>
    {:else}
      <Table.Root>
        <Table.Header><Table.Row><Table.Head>Sistem</Table.Head><Table.Head class="hidden sm:table-cell">Versi</Table.Head><Table.Head class="hidden md:table-cell">Pasang ffmpeg dulu</Table.Head><Table.Head class="text-right">Ukuran</Table.Head><Table.Head><span class="sr-only">Unduh</span></Table.Head></Table.Row></Table.Header>
        <Table.Body>
          {#each data.downloads as item (item.file)}
            <Table.Row>
              <Table.Cell class="font-medium">{item.label}</Table.Cell>
              <Table.Cell class="text-muted-foreground hidden tabular-nums sm:table-cell">v{item.version}</Table.Cell>
              <Table.Cell class="hidden md:table-cell"><code class="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">{data.ffmpegInstall[item.os]}</code></Table.Cell>
              <Table.Cell class="text-right tabular-nums">{size(item.size)}</Table.Cell>
              <Table.Cell class="text-right"><Button size="sm" variant="outline" href={`/api/render-nodes/download/${item.file}`} download={item.file} onclick={() => downloadStarted(item)}><Icon name="download" />Unduh</Button></Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
      <div class="text-muted-foreground grid gap-1.5 border-t px-6 py-4 text-sm">
        <p class="text-foreground font-medium">Cara memakai</p>
        <ol class="list-decimal ps-5">
          <li>Pasang ffmpeg (perintah di tabel), lalu unduh program untuk sistem itu.</li>
          <li>Tambah mesin di atas: dapat alamat server dan token, sekaligus perintah <code class="font-mono text-xs">--connect</code> yang tinggal ditempel di terminal.</li>
          <li>Setelah itu cukup jalankan programnya; alamat dan token tersimpan di komputer itu. Selama programnya terbuka, status di sini "Menyala".</li>
        </ol>
        <p>Checksum: <a href={`/api/render-nodes/download/SHA256SUMS.txt`} class="underline underline-offset-2">SHA256SUMS.txt</a>.</p>
      </div>
    {/if}
  </Card.Root>

  {#if data.tasks.length}
    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="tasks-heading">
      <Card.Header class="border-b py-4"><Card.Title id="tasks-heading" class="text-base">Encode terakhir</Card.Title><Card.Description>Render video yang ditawarkan ke mesin.</Card.Description></Card.Header>
      <Table.Root>
        <Table.Header><Table.Row><Table.Head>Output</Table.Head><Table.Head>Status</Table.Head><Table.Head class="hidden md:table-cell">Mesin</Table.Head><Table.Head class="text-right">Lama encode</Table.Head><Table.Head class="hidden sm:table-cell">Dibuat</Table.Head></Table.Row></Table.Header>
        <Table.Body>
          {#each data.tasks as task (task.id)}
            <Table.Row>
              <Table.Cell class="max-w-56 truncate">{#if task.bench}Uji encode{:else if task.output}<a href={`/content/${task.output.contentId}?output=${task.outputId}`}>{task.output.name || task.outputId}</a>{:else}{task.outputId}{/if}</Table.Cell>
              <Table.Cell><span title={task.error || ""}>{TASK[task.status] || task.status}{task.status === "claimed" ? ` ${task.progress}%` : ""}</span></Table.Cell>
              <Table.Cell class="text-muted-foreground hidden md:table-cell">{task.nodeName || "—"}</Table.Cell>
              <Table.Cell class="text-right tabular-nums">{span(task.claimedAt, task.completedAt)}{#if task.report}<span class="text-muted-foreground block text-xs" title="Unduh bahan · encode · unggah hasil">{task.report.encoder}{task.report.fallback ? " (GPU gagal)" : ""} · {task.report.download}+{task.report.encode}+{task.report.upload} dtk</span>{/if}</Table.Cell>
              <Table.Cell class="text-muted-foreground hidden text-sm sm:table-cell">{when(task.createdAt)}</Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </Card.Root>
  {/if}
</div>

<Dialog.Root bind:open={addOpen}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{created ? `Mesin "${created.name}" dibuat` : "Tambah mesin render"}</Dialog.Title>
      <Dialog.Description>{created ? "Salin token ini sekarang: ia hanya tampil sekali." : "Beri nama komputernya, lalu tempel alamat server dan token di aplikasi Mokusocial Render."}</Dialog.Description>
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
          <li>Pasang ffmpeg, unduh program Mokusocial Render (kartu "Program" di halaman ini).</li>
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
