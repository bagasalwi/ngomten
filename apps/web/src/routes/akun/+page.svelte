<script lang="ts">
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { untrack } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import NewPasswordFields from "$lib/components/account/NewPasswordFields.svelte";
  import PasswordInput from "$lib/components/account/PasswordInput.svelte";
  import RecoveryCodes from "$lib/components/account/RecoveryCodes.svelte";
  import TwoFactorSetup from "$lib/components/account/TwoFactorSetup.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import type { PageData } from "./$types";

  /** Akun: profile, password, two-step verification and the sign-in history of the signed-in person. */
  let { data }: { data: PageData } = $props();

  type Errors = Partial<Record<"name" | "email" | "currentPassword" | "password" | "confirmPassword" | "code", string>>;

  async function post(path: string, body: Record<string, unknown> = {}) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    return { ok: response.ok && result.success !== false, result };
  }

  // ── Profil ─────────────────────────────────────────────────────────────────
  let name = $state(untrack(() => data.profile.name));
  let email = $state(untrack(() => data.profile.email));
  let profilePassword = $state("");
  let profileErrors = $state<Errors>({});
  let profileBusy = $state(false);
  let savedProfile = $state(untrack(() => ({ name: data.profile.name, email: data.profile.email })));
  const emailChanged = $derived(email.trim().toLowerCase() !== savedProfile.email.toLowerCase());
  const profileDirty = $derived(name.trim() !== savedProfile.name || emailChanged);

  async function saveProfile(event: SubmitEvent) {
    event.preventDefault();
    profileBusy = true;
    profileErrors = {};
    const { ok, result } = await post("/api/account/profile", { name, email, currentPassword: profilePassword });
    profileBusy = false;
    if (!ok) {
      profileErrors = result.errors || {};
      if (!result.errors) toast.error(result.error || "Profil gagal disimpan.");
      return;
    }
    savedProfile = { name: result.name, email: result.email };
    name = result.name;
    email = result.email;
    profilePassword = "";
    toast.success("Profil tersimpan.");
    await invalidateAll();
  }

  // ── Password ───────────────────────────────────────────────────────────────
  let currentPassword = $state("");
  let password = $state("");
  let confirmPassword = $state("");
  let passwordErrors = $state<Errors>({});
  let passwordBusy = $state(false);

  async function savePassword(event: SubmitEvent) {
    event.preventDefault();
    passwordBusy = true;
    passwordErrors = {};
    const { ok, result } = await post("/api/account/password", { currentPassword, password, confirmPassword });
    passwordBusy = false;
    if (!ok) {
      passwordErrors = result.errors || {};
      if (!result.errors) toast.error(result.error || "Password gagal diganti.");
      return;
    }
    currentPassword = password = confirmPassword = "";
    toast.success("Password diganti. Perangkat lain sudah dikeluarkan.");
  }

  // ── Verifikasi dua langkah ────────────────────────────────────────────────
  let twoFactor = $state(untrack(() => data.twoFactor));
  let settingUp = $state(false);
  /** "codes" (new recovery codes) or "disable", waiting for the password. */
  let asking = $state<"" | "codes" | "disable">("");
  let askPassword = $state("");
  let askError = $state("");
  let askBusy = $state(false);
  let freshCodes = $state<string[]>([]);

  /** Two-step is on as soon as the first code was right, while the recovery codes are still shown. */
  let justEnabled = $state(false);

  async function finishSetup() {
    settingUp = false;
    justEnabled = false;
    twoFactor = { enabled: true, enabledAt: new Date().toISOString(), recoveryCodesLeft: 10 };
    toast.success("Verifikasi dua langkah aktif.");
    await invalidateAll();
  }

  async function submitAsk(event: SubmitEvent) {
    event.preventDefault();
    askBusy = true;
    askError = "";
    const { ok, result } = await post("/api/account/two-factor", { action: asking, password: askPassword });
    askBusy = false;
    if (!ok) {
      askError = result.errors?.password || result.error || "Gagal. Coba lagi.";
      return;
    }
    if (asking === "codes") {
      freshCodes = result.recoveryCodes;
      twoFactor = { ...twoFactor, recoveryCodesLeft: freshCodes.length };
    } else {
      twoFactor = { enabled: false, enabledAt: null, recoveryCodesLeft: 0 };
      toast.success("Verifikasi dua langkah dimatikan.");
    }
    asking = "";
    askPassword = "";
  }

  function startAsk(kind: "codes" | "disable") {
    asking = kind;
    askPassword = "";
    askError = "";
    freshCodes = [];
  }

  // ── Riwayat masuk ─────────────────────────────────────────────────────────
  const METHOD: Record<string, string> = { password: "Password", two_factor: "Password + kode", recovery: "Kode pemulihan", link: "Link undangan", app_qr: "Kode QR aplikasi" };
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string) => new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone });

  async function signOutOthers() {
    const confirmed = await confirmAction({
      title: "Keluarkan perangkat lain?",
      description: "Semua browser dan HP lain yang masuk dengan akun ini harus masuk lagi. Perangkat ini tetap masuk.",
      confirmLabel: "Keluarkan",
    });
    if (!confirmed) return;
    const { ok, result } = await post("/api/account/sign-out-others");
    if (ok) toast.success("Perangkat lain sudah dikeluarkan.");
    else toast.error(result.error || "Gagal. Coba lagi.");
  }
</script>

<svelte:head><title>Akun · Ngomten</title></svelte:head>

<div data-slot="page" class="max-w-3xl">
  <PageHeader title="Akun" description="Profil, password, verifikasi dua langkah, dan riwayat masuk akun Anda." />

  <Card.Root role="region" aria-labelledby="profile-title">
    <Card.Header>
      <Card.Title id="profile-title">Profil</Card.Title>
      <Card.Description>Nama tampil di menu akun dan di riwayat konten. Email dipakai untuk Lupa password dan pemberitahuan.</Card.Description>
    </Card.Header>
    <Card.Content>
      <form onsubmit={saveProfile} class="grid gap-4" data-testid="account-profile">
        <div class="grid items-start gap-4 sm:grid-cols-2">
          <div class="grid gap-2">
            <Label for="account-name">Nama</Label>
            <Input id="account-name" bind:value={name} autocomplete="name" aria-invalid={Boolean(profileErrors.name) || undefined} />
            {#if profileErrors.name}<p class="text-destructive text-xs" role="alert">{profileErrors.name}</p>{/if}
          </div>
          <div class="grid gap-2">
            <Label for="account-username">Username</Label>
            <Input id="account-username" value={data.profile.username} readonly disabled />
            <p class="text-muted-foreground text-xs">Hanya App Admin yang bisa menggantinya.</p>
          </div>
        </div>
        <div class="grid gap-2">
          <Label for="account-email">Email</Label>
          <Input id="account-email" type="email" bind:value={email} autocomplete="email" aria-invalid={Boolean(profileErrors.email) || undefined} />
          {#if profileErrors.email}<p class="text-destructive text-xs" role="alert">{profileErrors.email}</p>{/if}
        </div>
        {#if emailChanged}
          <div class="grid gap-2">
            <Label for="account-email-password">Password sekarang</Label>
            <PasswordInput id="account-email-password" bind:value={profilePassword} class="h-9" invalid={Boolean(profileErrors.currentPassword)} />
            <p class={profileErrors.currentPassword ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>{profileErrors.currentPassword || "Mengganti email butuh password Anda."}</p>
          </div>
        {/if}
        <div class="flex justify-end"><Button type="submit" variant={profileDirty ? "default" : "outline"} disabled={!profileDirty || profileBusy} aria-busy={profileBusy}>{#if profileBusy}<Icon name="loader" class="animate-spin" />{/if}Simpan profil</Button></div>
      </form>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="password-title">
    <Card.Header>
      <Card.Title id="password-title">Password</Card.Title>
      <Card.Description>Setelah diganti, semua perangkat lain dikeluarkan; perangkat ini tetap masuk.</Card.Description>
    </Card.Header>
    <Card.Content>
      <form onsubmit={savePassword} class="grid gap-4" data-testid="account-password">
        <input type="text" name="username" autocomplete="username" value={data.profile.username} readonly hidden />
        <div class="grid gap-2">
          <Label for="account-current">Password sekarang</Label>
          <PasswordInput id="account-current" bind:value={currentPassword} class="h-9" invalid={Boolean(passwordErrors.currentPassword)} />
          {#if passwordErrors.currentPassword}<p class="text-destructive text-xs" role="alert">{passwordErrors.currentPassword}</p>{/if}
        </div>
        <NewPasswordFields bind:password bind:confirmPassword errors={passwordErrors} idPrefix="account" />
        <div class="flex justify-end"><Button type="submit" variant={password ? "default" : "outline"} disabled={passwordBusy || !password} aria-busy={passwordBusy}>{#if passwordBusy}<Icon name="loader" class="animate-spin" />{/if}Ganti password</Button></div>
      </form>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="two-factor-title">
    <Card.Header>
      <div class="flex items-start justify-between gap-3">
        <div class="grid gap-1.5">
          <Card.Title id="two-factor-title">Verifikasi dua langkah</Card.Title>
          <Card.Description>Setelah password, Ngomten juga meminta kode dari aplikasi autentikator di HP. Password yang bocor saja tidak cukup untuk masuk.</Card.Description>
        </div>
        <StatusBadge tone={twoFactor.enabled || justEnabled ? "success" : "neutral"} label={twoFactor.enabled || justEnabled ? "Aktif" : "Mati"} />
      </div>
    </Card.Header>
    <Card.Content class="grid gap-4">
      {#if !twoFactor.enabled}
        {#if settingUp}
          <TwoFactorSetup username={data.profile.username} onCancel={() => (settingUp = false)} onEnabled={() => (justEnabled = true)} onDone={finishSetup} />
        {:else}
          <div><Button variant="outline" onclick={() => (settingUp = true)} data-testid="two-factor-start"><Icon name="shield-check" />Aktifkan</Button></div>
        {/if}
      {:else}
        <p class="text-sm" data-testid="two-factor-codes-left">
          Kode pemulihan tersisa: <span class="font-medium">{twoFactor.recoveryCodesLeft}</span> dari 10.
          {#if twoFactor.recoveryCodesLeft <= 3}<span class="text-amber-700 dark:text-amber-400">Buat kode baru sebelum habis.</span>{/if}
        </p>
        {#if freshCodes.length}
          <RecoveryCodes codes={freshCodes} username={data.profile.username} />
          <div><Button variant="outline" onclick={() => (freshCodes = [])}>Sudah saya simpan</Button></div>
        {:else if asking}
          <form onsubmit={submitAsk} class="grid gap-3">
            <Label for="two-factor-password">{asking === "codes" ? "Password Anda, untuk membuat kode pemulihan baru" : "Password Anda, untuk mematikan verifikasi dua langkah"}</Label>
            <PasswordInput id="two-factor-password" bind:value={askPassword} class="h-9" invalid={Boolean(askError)} />
            {#if askError}<p class="text-destructive text-xs" role="alert">{askError}</p>{/if}
            {#if asking === "codes"}<p class="text-muted-foreground text-xs">Kode pemulihan yang lama langsung tidak berlaku.</p>{/if}
            <div class="flex flex-wrap gap-2">
              <Button type="submit" variant={asking === "disable" ? "destructive" : "default"} disabled={askBusy} aria-busy={askBusy}>{#if askBusy}<Icon name="loader" class="animate-spin" />{/if}{asking === "codes" ? "Buat kode baru" : "Matikan"}</Button>
              <Button type="button" variant="ghost" onclick={() => (asking = "")}>Batal</Button>
            </div>
          </form>
        {:else}
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" onclick={() => startAsk("codes")}><Icon name="key" />Buat kode pemulihan baru</Button>
            {#if !data.twoFactorLocked}
              <Button variant="ghost" onclick={() => startAsk("disable")}>Matikan</Button>
            {/if}
          </div>
          {#if data.twoFactorLocked}<p class="text-muted-foreground text-xs">Wajib untuk App Admin di server ini, jadi tidak bisa dimatikan.</p>{/if}
        {/if}
      {/if}
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="history-title" class="gap-0 pb-0">
    <Card.Header class="pb-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="grid gap-1.5">
          <Card.Title id="history-title">Riwayat masuk</Card.Title>
          <Card.Description>15 kali masuk terakhir. Ada yang tidak Anda kenali? Ganti password, lalu keluarkan perangkat lain.</Card.Description>
        </div>
        <Button variant="outline" size="sm" onclick={signOutOthers} data-testid="sign-out-others"><Icon name="log-out" />Keluarkan perangkat lain</Button>
      </div>
    </Card.Header>
    {#if data.signIns.length}
      <ul class="divide-y border-t" data-testid="sign-in-history">
        {#each data.signIns as event (event.id)}
          <li class="flex items-start gap-3 px-(--card-spacing) py-3">
            <Icon name={/iPhone|Android|iPad/.test(event.device) ? "smartphone" : "monitor"} class="text-muted-foreground mt-0.5" />
            <div class="grid min-w-0 flex-1 gap-0.5">
              <p class="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                {event.device}
                {#if event.current}<span class="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[11px] font-normal">Perangkat ini</span>{/if}
              </p>
              <p class="text-muted-foreground truncate text-xs">{when(event.createdAt)}{event.ip ? ` · ${event.ip}` : ""} · {METHOD[event.method] ?? event.method}</p>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-muted-foreground border-t px-(--card-spacing) py-4 text-sm">Belum ada catatan. Riwayat mulai tercatat dari masuk berikutnya.</p>
    {/if}
  </Card.Root>
</div>
