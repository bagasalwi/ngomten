<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import GuestShell from "$lib/components/shell/GuestShell.svelte";
  import NewPasswordFields from "$lib/components/account/NewPasswordFields.svelte";
  import PasswordInput from "$lib/components/account/PasswordInput.svelte";
  import TwoFactorSetup from "$lib/components/account/TwoFactorSetup.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  let step = $state<"password" | "two-factor">(untrack(() => (data.mustChangePassword ? "password" : "two-factor")));
  let currentPassword = $state("");
  let password = $state("");
  let confirmPassword = $state("");
  let errors = $state<{ currentPassword?: string; password?: string; confirmPassword?: string }>({});
  let error = $state("");
  let busy = $state(false);

  const total = $derived((data.mustChangePassword ? 1 : 0) + (data.needTwoFactor ? 1 : 0));
  const index = $derived(step === "password" ? 1 : total);

  async function savePassword(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    errors = {};
    try {
      const response = await fetch("/api/account/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, password, confirmPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        errors = result.errors || {};
        error = result.errors ? "" : result.error || "Password gagal disimpan.";
        return;
      }
      if (data.needTwoFactor) step = "two-factor";
      else window.location.href = "/dashboard";
    } catch {
      error = "Gagal menghubungkan ke server.";
    } finally {
      busy = false;
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  }
</script>

<svelte:head><title>Amankan akun · Ngomten</title></svelte:head>

<GuestShell back={null}>
  <div class="grid gap-2">
    {#if total > 1}<p class="text-muted-foreground font-mono text-xs tracking-[.08em] uppercase">Langkah {index} dari {total}</p>{/if}
    {#if step === "password"}
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Buat password <em class="font-semibold">sendiri</em></h1>
      <p class="mb-4 text-muted-foreground text-sm">Halo {data.name}. Password yang Anda pakai tadi dibuat oleh admin. Ganti dengan password pilihan Anda sebelum mulai bekerja.</p>
    {:else}
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Verifikasi <em class="font-semibold">dua langkah</em></h1>
      <p class="mb-4 text-muted-foreground text-sm">Server ini mewajibkannya untuk App Admin. Setelah aktif, masuk ke Ngomten butuh password dan kode dari aplikasi di HP Anda.</p>
    {/if}
  </div>

  {#if step === "password"}
    <form onsubmit={savePassword} class="grid gap-5" data-testid="secure-password-form">
      {#if error}
        <Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{error}</Alert.Description></Alert.Root>
      {/if}
      <input type="text" name="username" autocomplete="username" value={data.username} readonly hidden />
      {#if data.askCurrentPassword}
        <div class="grid gap-2">
          <Label for="secure-current">Password sementara</Label>
          <PasswordInput id="secure-current" bind:value={currentPassword} invalid={Boolean(errors.currentPassword)} describedby="secure-current-hint" />
          <p id="secure-current-hint" class={errors.currentPassword ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>{errors.currentPassword || "Password dari admin yang Anda pakai untuk masuk."}</p>
        </div>
      {/if}
      <NewPasswordFields bind:password bind:confirmPassword {errors} idPrefix="secure" />
      <Button type="submit" class="h-11 w-full" disabled={busy} aria-busy={busy}>
        {#if busy}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}Simpan password{/if}
      </Button>
    </form>
  {:else}
    <TwoFactorSetup username={data.username} onDone={() => (window.location.href = "/dashboard")} />
  {/if}

  <button type="button" class="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm underline-offset-4 hover:underline" onclick={signOut}><Icon name="log-out" size={15} />Keluar</button>
</GuestShell>
