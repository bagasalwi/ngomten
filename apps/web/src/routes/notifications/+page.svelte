<script lang="ts">
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { onMount, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Spinner } from "$lib/components/ui/spinner/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { currentSubscription, endpointHash, pushSupport, subscribe, type PushSupport } from "$lib/push-client";
  import { installPrompt, isIos, isStandalone } from "$lib/pwa";
  import type { PageData } from "./$types";

  /** Notifikasi: turn push on for this device (permission only after a tap), per type, test, other devices. */
  let { data }: { data: PageData } = $props();

  type Device = PageData["devices"][number];
  type Preferences = Device["preferences"];

  let devices = $state<Device[]>(untrack(() => data.devices));
  let support = $state<PushSupport | "checking">("checking");
  let permission = $state<NotificationPermission | "unknown">("unknown");
  /** sha256 of this browser's endpoint, when it has a subscription. */
  let currentHash = $state<string | null>(null);
  let busy = $state<"" | "on" | "off" | "test">("");
  let installed = $state(false);
  let ios = $state(false);

  const current = $derived(currentHash ? devices.find((device) => device.endpointHash === currentHash) ?? null : null);
  const others = $derived(devices.filter((device) => device.id !== current?.id));

  onMount(async () => {
    ios = isIos();
    installed = isStandalone();
    support = pushSupport();
    if (support !== "supported") return;
    permission = Notification.permission;
    const subscription = await currentSubscription().catch(() => null);
    currentHash = subscription ? await endpointHash(subscription.endpoint) : null;
  });

  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string | Date | null) => value
    ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone })
    : "";

  async function api(path: string, init: RequestInit = {}) {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init.headers || {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.message || "Permintaan gagal. Coba lagi."), { status: response.status });
    return body;
  }

  async function turnOn() {
    if (!data.publicKey) return;
    busy = "on";
    try {
      permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error(permission === "denied" ? "Notifikasi diblokir untuk Ngomten di browser ini." : "Izin notifikasi belum diberikan.");
        return;
      }
      const subscription = await subscribe(data.publicKey);
      const { device } = await api("/api/push", { method: "POST", body: JSON.stringify({ subscription: subscription.toJSON(), preferences: current?.preferences }) });
      devices = [device, ...devices.filter((item) => item.id !== device.id)];
      currentHash = device.endpointHash;
      toast.success("Notifikasi aktif di perangkat ini.");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Notifikasi gagal diaktifkan. Coba lagi.");
    } finally {
      busy = "";
    }
  }

  async function turnOff() {
    if (!current) return;
    const id = current.id;
    busy = "off";
    try {
      await api(`/api/push/${id}`, { method: "DELETE" });
      const subscription = await currentSubscription().catch(() => null);
      await subscription?.unsubscribe().catch(() => false);
      devices = devices.filter((device) => device.id !== id);
      currentHash = null;
      toast.success("Notifikasi dimatikan di perangkat ini.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Notifikasi gagal dimatikan. Coba lagi.");
    } finally {
      busy = "";
    }
  }

  async function setType(device: Device, type: keyof Preferences, on: boolean) {
    const before = device.preferences;
    const next = { ...before, [type]: on };
    devices = devices.map((item) => (item.id === device.id ? { ...item, preferences: next } : item));
    try {
      await api(`/api/push/${device.id}`, { method: "PATCH", body: JSON.stringify({ preferences: next }) });
    } catch {
      devices = devices.map((item) => (item.id === device.id ? { ...item, preferences: before } : item));
      toast.error("Pilihan notifikasi gagal disimpan. Coba lagi.");
    }
  }

  async function sendTest() {
    if (!current) return;
    const id = current.id;
    busy = "test";
    try {
      await api(`/api/push/${id}/test`, { method: "POST" });
      toast.success("Tes terkirim. Notifikasinya muncul dalam beberapa detik.");
    } catch (error) {
      if ((error as { status?: number }).status === 410) {
        devices = devices.filter((device) => device.id !== id);
        currentHash = null;
      }
      toast.error(error instanceof Error ? error.message : "Tes gagal dikirim.");
    } finally {
      busy = "";
    }
  }

  async function removeDevice(device: Device) {
    try {
      await api(`/api/push/${device.id}`, { method: "DELETE" });
      devices = devices.filter((item) => item.id !== device.id);
      toast.success(`${device.label} tidak lagi menerima notifikasi.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Perangkat gagal dihapus.");
    }
  }

  async function install() {
    const prompt = $installPrompt;
    if (!prompt) return;
    await prompt.prompt().catch(() => {});
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") installPrompt.set(null);
  }

  const status = $derived(
    support === "checking" ? { tone: "neutral" as const, label: "Memeriksa…" }
    : support !== "supported" ? { tone: "neutral" as const, label: "Belum bisa" }
    : permission === "denied" ? { tone: "danger" as const, label: "Diblokir" }
    : current ? { tone: "success" as const, label: "Aktif" }
    : { tone: "neutral" as const, label: "Mati" },
  );
</script>

<svelte:head><title>Notifikasi · Ngomten</title></svelte:head>

<div data-slot="page" class="mx-auto grid w-full max-w-2xl gap-6">
  <PageHeader title="Notifikasi" description="Kabar di HP atau komputer ini saat konten siap, render selesai, post tayang, akun publikasi perlu login ulang, atau akun Anda dipakai masuk dari perangkat baru." />

  {#if !data.enabled}
    <Alert.Root>
      <Icon name="info" />
      <Alert.Title>Notifikasi belum disiapkan</Alert.Title>
      <Alert.Description>Server ini belum punya kunci notifikasi. Minta App Admin mengisinya, lalu buka halaman ini lagi.</Alert.Description>
    </Alert.Root>
  {:else}
    <Card.Root>
      <Card.Header>
        <div class="flex items-start justify-between gap-3">
          <div class="grid gap-1.5">
            <Card.Title>Perangkat ini</Card.Title>
            <Card.Description>{current ? current.label : "Notifikasi muncul di layar kunci dan pusat notifikasi perangkat ini."}</Card.Description>
          </div>
          <StatusBadge tone={status.tone} label={status.label} />
        </div>
      </Card.Header>
      <Card.Content class="grid gap-4">
        {#if support === "checking"}
          <p class="text-muted-foreground flex items-center gap-2 text-sm" role="status"><Spinner aria-hidden="true" />Memeriksa browser…</p>
        {:else if support === "ios-install"}
          <Alert.Root>
            <Icon name="smartphone" />
            <Alert.Title>Di iPhone, tambahkan ke Layar Utama dulu</Alert.Title>
            <Alert.Description>
              Notifikasi web di iPhone dan iPad jalan setelah Ngomten ditambahkan ke Layar Utama (iOS 16.4 ke atas): di Safari ketuk Bagikan, pilih "Tambahkan ke Layar Utama", lalu buka Ngomten dari ikon itu dan aktifkan di sini.
            </Alert.Description>
          </Alert.Root>
        {:else if support === "unsupported"}
          <p class="text-muted-foreground text-sm">Browser ini belum mendukung notifikasi web. Coba Chrome, Edge, Firefox, atau Safari versi terbaru.</p>
        {:else if permission === "denied"}
          <Alert.Root variant="destructive">
            <Icon name="alert-triangle" />
            <Alert.Title>Notifikasi diblokir di browser ini</Alert.Title>
            <Alert.Description>Izinkan notifikasi untuk situs ini di pengaturan browser (ikon gembok di samping alamat), lalu muat ulang halaman ini.</Alert.Description>
          </Alert.Root>
        {:else if !current}
          <div class="flex flex-wrap items-center gap-3">
            <Button onclick={turnOn} disabled={busy !== ""} aria-busy={busy === "on"} class="min-h-11">
              {#if busy === "on"}<Spinner aria-hidden="true" />Mengaktifkan…{:else}<Icon name="bell" />Aktifkan notifikasi{/if}
            </Button>
            <p class="text-muted-foreground text-xs">Browser akan meminta izin setelah Anda mengetuk tombol ini.</p>
          </div>
        {:else}
          <fieldset class="grid gap-2">
            <legend class="mb-1 text-sm font-medium">Kabari saya tentang</legend>
            {#each data.types as item (item.type)}
              <div class="flex items-start gap-3 rounded-lg border p-3">
                <Switch id={`push-${item.type}`} checked={current.preferences[item.type]} onCheckedChange={(on) => setType(current!, item.type, on)} class="mt-0.5" />
                <Label for={`push-${item.type}`} class="grid min-w-0 gap-1 font-normal">
                  <span class="font-medium">{item.label}</span>
                  <span class="text-muted-foreground text-xs leading-snug">{item.hint}</span>
                </Label>
              </div>
            {/each}
          </fieldset>
          <div class="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" onclick={turnOff} disabled={busy !== ""} class="text-muted-foreground">
              {#if busy === "off"}<Spinner aria-hidden="true" />{/if}Matikan di perangkat ini
            </Button>
            <Button variant="outline" onclick={sendTest} disabled={busy !== ""} aria-busy={busy === "test"}>
              {#if busy === "test"}<Spinner aria-hidden="true" />Mengirim…{:else}<Icon name="send" />Kirim tes{/if}
            </Button>
          </div>
        {/if}
        {#if ios && support !== "ios-install"}
          <p class="text-muted-foreground text-xs">Di iPhone, notifikasi hanya jalan dari ikon Ngomten di Layar Utama (iOS 16.4 ke atas).</p>
        {/if}
      </Card.Content>
    </Card.Root>

    {#if others.length}
      <Card.Root>
        <Card.Header>
          <Card.Title>Perangkat lain</Card.Title>
          <Card.Description>Browser lain tempat akun ini mengaktifkan notifikasi.</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-2">
          {#each others as device (device.id)}
            <div class="flex items-center gap-3 rounded-lg border p-3">
              <span class="bg-muted grid size-9 shrink-0 place-items-center rounded-lg" aria-hidden="true"><Icon name="smartphone" size={16} /></span>
              <div class="grid min-w-0 flex-1 gap-0.5">
                <span class="truncate text-sm font-medium">{device.label}</span>
                <span class="text-muted-foreground text-xs tabular-nums">Aktif sejak {when(device.createdAt)}{device.lastSuccessAt ? ` · terakhir terkirim ${when(device.lastSuccessAt)}` : ""}</span>
              </div>
              <Button variant="ghost" size="sm" onclick={() => removeDevice(device)} aria-label={`Hapus ${device.label}`}>Hapus</Button>
            </div>
          {/each}
        </Card.Content>
      </Card.Root>
    {/if}
  {/if}

  <Card.Root>
    <Card.Header>
      <Card.Title>Bagikan link ke Ngomten</Card.Title>
      <Card.Description>Dari aplikasi X, TikTok, atau Facebook langsung jadi konten, tanpa salin-tempel.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-3 text-sm">
      {#if installed}
        <p>Ngomten sudah terpasang di perangkat ini.{ios ? "" : " Di menu Bagikan aplikasi lain, pilih Ngomten."}</p>
      {:else if $installPrompt}
        <div class="flex flex-wrap items-center gap-3">
          <Button variant="outline" onclick={install}><Icon name="download" />Instal aplikasi</Button>
          <p class="text-muted-foreground text-xs">Setelah terpasang, Ngomten muncul di menu Bagikan.</p>
        </div>
      {:else}
        <p><span class="font-medium">Android:</span> di Chrome, buka menu ⋮ lalu "Instal aplikasi" atau "Tambahkan ke layar utama". Setelah itu Ngomten muncul di menu Bagikan.</p>
      {/if}
      {#if ios}
        <p class="text-muted-foreground text-xs">iPhone belum punya menu Bagikan untuk aplikasi web: salin link post, lalu ketuk Tempel di Buat konten.</p>
      {/if}
    </Card.Content>
  </Card.Root>
</div>
