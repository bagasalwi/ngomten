<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import PasswordInput from "$lib/components/account/PasswordInput.svelte";
  import RecoveryCodes from "$lib/components/account/RecoveryCodes.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  /**
   * Turning on two-step verification: (1) the password, (2) scan the QR code or type the key in an
   * authenticator app, (3) the first code, (4) the recovery codes, shown once.
   */
  let {
    username,
    onCancel,
    onEnabled,
    onDone,
  }: {
    username: string;
    onCancel?: () => void;
    /** The first code was right: two-step is on from now (the recovery codes are still on screen). */
    onEnabled?: () => void;
    /** After the recovery codes were shown and the person pressed "Selesai". */
    onDone: () => void;
  } = $props();

  let step = $state<"password" | "scan" | "codes">("password");
  let password = $state("");
  let code = $state("");
  let busy = $state(false);
  let error = $state("");
  let setup = $state<{ key: string; qrDataUrl: string } | null>(null);
  let codes = $state<string[]>([]);

  const keyGroups = $derived(setup ? setup.key.match(/.{1,4}/g)?.join(" ") ?? setup.key : "");

  async function call(body: Record<string, string>) {
    const response = await fetch("/api/account/two-factor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.errors ? Object.values(result.errors)[0] as string : result.error || "Gagal. Coba lagi.");
    return result;
  }

  async function begin(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const result = await call({ action: "setup", password });
      setup = { key: result.key, qrDataUrl: result.qrDataUrl };
      step = "scan";
      password = "";
    } catch (err) {
      error = err instanceof Error ? err.message : "Gagal.";
    } finally {
      busy = false;
    }
  }

  async function confirm(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const result = await call({ action: "enable", code });
      codes = result.recoveryCodes;
      step = "codes";
      onEnabled?.();
    } catch (err) {
      error = err instanceof Error ? err.message : "Gagal.";
    } finally {
      busy = false;
    }
  }
</script>

<div class="grid gap-5" data-testid="two-factor-setup">
  {#if error}
    <Alert.Root variant="destructive">
      <Icon name="x-circle" />
      <Alert.Description>{error}</Alert.Description>
    </Alert.Root>
  {/if}

  {#if step === "password"}
      <form onsubmit={begin} class="grid gap-4">
        <div class="grid gap-2">
          <Label for="tf-password">Password Anda</Label>
          <PasswordInput id="tf-password" bind:value={password} class="h-10" />
          <p class="text-muted-foreground text-xs">Untuk memastikan ini benar-benar Anda.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy} aria-busy={busy}>{#if busy}<Icon name="loader" class="animate-spin" />{/if}Lanjut</Button>
          {#if onCancel}<Button type="button" variant="ghost" onclick={onCancel}>Batal</Button>{/if}
        </div>
      </form>
  {:else if step === "scan" && setup}
    <ol class="grid gap-5 text-sm">
      <li class="grid gap-3">
        <p><span class="font-medium">1. Pindai kode QR</span> dengan aplikasi autentikator di HP: Google Authenticator, Microsoft Authenticator, 1Password, atau Aegis.</p>
        <div class="flex flex-wrap items-start gap-4">
          <img src={setup.qrDataUrl} alt="Kode QR untuk aplikasi autentikator" width="176" height="176" class="size-44 shrink-0 rounded-lg border bg-white p-1.5" data-testid="two-factor-qr" />
          <div class="grid min-w-0 flex-1 basis-48 gap-1.5">
            <p class="text-muted-foreground text-xs">Tidak bisa memindai? Ketik kunci ini di aplikasi (jenis: berbasis waktu).</p>
            <code class="bg-muted rounded-md px-2.5 py-2 font-mono text-xs break-all select-all" data-testid="two-factor-key">{keyGroups}</code>
          </div>
        </div>
      </li>
      <li>
        <form onsubmit={confirm} class="grid gap-3">
          <Label for="tf-code" class="font-medium">2. Masukkan 6 digit kode yang muncul di aplikasi</Label>
          <div class="flex flex-wrap gap-2">
            <Input id="tf-code" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength={7} placeholder="123456" class="h-10 w-36 font-mono tracking-[.25em]" required />
            <Button type="submit" disabled={busy} aria-busy={busy}>{#if busy}<Icon name="loader" class="animate-spin" />{/if}Aktifkan</Button>
            {#if onCancel}<Button type="button" variant="ghost" onclick={onCancel}>Batal</Button>{/if}
          </div>
        </form>
      </li>
    </ol>
  {:else if step === "codes"}
    <p class="text-sm"><Icon name="shield-check" class="mr-1 inline text-emerald-600 dark:text-emerald-400" />Verifikasi dua langkah aktif. Mulai sekarang, setelah password Anda juga diminta kode dari aplikasi.</p>
    <RecoveryCodes {codes} {username} />
    <div><Button onclick={onDone} data-testid="two-factor-done">Sudah saya simpan</Button></div>
  {/if}
</div>
