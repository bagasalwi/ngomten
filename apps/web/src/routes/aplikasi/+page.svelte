<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";

  let { data } = $props();

  const size = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
  const date = (iso: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  const latest = $derived(data.downloads[0] ?? null);
  const older = $derived(data.downloads.slice(1));
  // On an Android phone the button installs straight away; elsewhere the QR code takes the page to the phone.
  let onAndroid = $state(false);
  $effect(() => { onAndroid = /Android/i.test(navigator.userAgent); });
  const href = (file: string) => `/api/app/android/${file}`;
  const started = (bytes: number) => toast.info(`Unduhan ${size(bytes)} dimulai`, {
    description: onAndroid ? "Buka file dari notifikasi unduhan, lalu pilih Instal." : "Pindahkan file ke HP Android, atau pindai kode QR dengan HP.",
  });
  // Masuk di aplikasi: a one-time code (2 minutes) as a QR code; on the phone itself, a link that opens the app.
  let signIn = $state<{ link: string; qrDataUrl: string; expiresAt: number } | null>(null);
  let signInBusy = $state(false);
  let now = $state(Date.now());
  const secondsLeft = $derived(signIn ? Math.max(0, Math.ceil((signIn.expiresAt - now) / 1000)) : 0);
  $effect(() => {
    if (!signIn) return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });
  async function makeSignInCode() {
    signInBusy = true;
    try {
      const response = await fetch("/api/account/app-link", { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Kode belum bisa dibuat.");
      signIn = { link: body.link, qrDataUrl: body.qrDataUrl, expiresAt: new Date(body.expiresAt).getTime() };
      now = Date.now();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kode belum bisa dibuat.");
    } finally {
      signInBusy = false;
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(data.pageUrl);
    toast.success("Link disalin");
  }
</script>

<svelte:head><title>Aplikasi Android · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Aplikasi Android" description="Ngomten di HP: lihat konten, render di server, simpan hasilnya ke galeri, dan buat konten dari tombol Bagikan di Instagram, TikTok, atau X." />

  {#if !latest}
    <Card.Root>
      <Empty.Root class="py-10">
        <Empty.Header>
          <Empty.Title>Belum ada file aplikasi</Empty.Title>
          <Empty.Description>Taruh APK bernama ngomten-android-&lt;versi&gt;.apk di folder unduhan server (ANDROID_DOWNLOADS_DIR).</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    </Card.Root>
  {:else}
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
      <Card.Root class="gap-0 py-0" role="region" aria-labelledby="latest-heading">
        <Card.Header class="border-b py-4">
          <div class="flex flex-wrap items-center gap-2">
            <Card.Title id="latest-heading" class="text-base">Versi {latest.version}</Card.Title>
            {#if latest.debug}<Badge variant="secondary">Uji coba</Badge>{/if}
          </div>
          <Card.Description>{size(latest.size)} · diunggah {date(latest.addedAt)} · Android 10 atau lebih baru</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-5 py-5">
          <div class="flex flex-wrap gap-2">
            <Button size="lg" href={href(latest.file)} download={latest.file} onclick={() => started(latest.size)}><Icon name="download" />Unduh APK</Button>
            {#if !onAndroid}<Button size="lg" variant="outline" onclick={copyLink}><Icon name="copy" />Salin link halaman</Button>{/if}
          </div>
          <div class="grid gap-1.5 text-sm">
            <p class="font-medium">Cara memasang</p>
            <ol class="text-muted-foreground list-decimal space-y-1 ps-5">
              <li>Buka halaman ini di HP Android dan masuk dengan akun Ngomten, lalu tekan <span class="text-foreground">Unduh APK</span>.</li>
              <li>Buka file dari notifikasi unduhan. Kalau diminta, izinkan browser memasang aplikasi dari sumber ini (<span class="text-foreground">Instal aplikasi tidak dikenal</span>).</li>
              <li>Tekan <span class="text-foreground">Instal</span>. Play Protect bisa memperingatkan karena aplikasinya belum ada di Play Store: pilih <span class="text-foreground">Tetap instal</span>.</li>
              <li>Buka Ngomten, tekan <span class="text-foreground">Pindai kode QR</span>, lalu pindai kode di kartu <span class="text-foreground">Masuk di aplikasi</span> di bawah.</li>
            </ol>
            {#if latest.debug}
              <p class="text-muted-foreground mt-2">Mulai versi 0.6.0, pembaruan terpasang langsung di atas versi lama (juga dari Pengaturan aplikasi → Cek pembaruan). Dari versi 0.5.0 atau sebelumnya: hapus aplikasi lama dulu, sekali saja.</p>
            {/if}
          </div>
        </Card.Content>
      </Card.Root>

      {#if !onAndroid}
        <Card.Root class="gap-3 lg:w-72" role="region" aria-labelledby="qr-heading">
          <Card.Header>
            <Card.Title id="qr-heading" class="text-base">Buka di HP</Card.Title>
            <Card.Description>Pindai dengan kamera HP Android, masuk, lalu tekan Unduh APK.</Card.Description>
          </Card.Header>
          <Card.Content>
            <img src={data.qrDataUrl} alt={`Kode QR ke ${data.pageUrl}`} width="288" height="288" class="w-full max-w-60 rounded-md border bg-white" />
          </Card.Content>
        </Card.Root>
      {/if}
    </div>

    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="signin-heading">
      <Card.Header class="border-b py-4">
        <Card.Title id="signin-heading" class="text-base">Masuk di aplikasi</Card.Title>
        <Card.Description>{onAndroid ? "Buka aplikasi Ngomten yang sudah terpasang dan langsung masuk dengan akun ini." : "Pindai kode dengan tombol Pindai kode QR di aplikasi: aplikasi tersambung ke server ini dan langsung masuk dengan akun ini."}</Card.Description>
      </Card.Header>
      <Card.Content class="grid gap-4 py-5">
        {#if signIn && secondsLeft > 0}
          {#if onAndroid}
            <Button size="lg" href={signIn.link}><Icon name="external-link" />Buka aplikasi Ngomten</Button>
          {:else}
            <img src={signIn.qrDataUrl} alt="Kode QR untuk masuk di aplikasi Ngomten" width="320" height="320" class="w-full max-w-64 rounded-md border bg-white" />
          {/if}
          <p class="text-muted-foreground text-sm" aria-live="polite">Berlaku {secondsLeft} detik lagi, sekali pakai. Jangan tunjukkan ke orang lain: kode ini masuk sebagai Anda.</p>
          <div><Button variant="outline" onclick={makeSignInCode} disabled={signInBusy}><Icon name="refresh" />Buat kode baru</Button></div>
        {:else}
          <div><Button onclick={makeSignInCode} disabled={signInBusy}><Icon name={onAndroid ? "external-link" : "lock"} />{signIn ? "Buat kode baru" : onAndroid ? "Masuk di aplikasi" : "Tampilkan kode QR"}</Button></div>
          {#if signIn}<p class="text-muted-foreground text-sm">Kode tadi sudah kedaluwarsa.</p>{/if}
        {/if}
      </Card.Content>
    </Card.Root>

    {#if older.length}
      <Card.Root class="gap-0 py-0" role="region" aria-labelledby="older-heading">
        <Card.Header class="border-b py-4"><Card.Title id="older-heading" class="text-base">Versi sebelumnya</Card.Title></Card.Header>
        <ul class="divide-y">
          {#each older as item (item.file)}
            <li class="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <span class="font-medium tabular-nums">v{item.version}</span>
              {#if item.debug}<Badge variant="secondary">Uji coba</Badge>{/if}
              <span class="text-muted-foreground">{size(item.size)} · {date(item.addedAt)}</span>
              <Button class="ms-auto" size="sm" variant="outline" href={href(item.file)} download={item.file} onclick={() => started(item.size)}><Icon name="download" />Unduh</Button>
            </li>
          {/each}
        </ul>
      </Card.Root>
    {/if}
  {/if}
</div>
