<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import GuestShell from "$lib/components/shell/GuestShell.svelte";
  import PasswordInput from "$lib/components/account/PasswordInput.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { tick, untrack } from "svelte";
  import type { PageData, ActionData } from "./$types";

  /** Masuk: username (or email) and password; then, with two-step verification on, the code. */
  let { data, form }: { data: PageData; form: ActionData } = $props();

  // The form only seeds the field (after a failed server-side submit).
  let username = $state(untrack(() => form?.username) || "");
  let password = $state("");
  let isSubmitting = $state(false);
  let clientError = $state("");
  let step = $state<"password" | "code">(untrack(() => (form?.twoFactor ? "code" : "password")));
  let code = $state("");
  let useRecovery = $state(false);
  let codeInput = $state<HTMLInputElement | null>(null);

  const error = $derived(clientError || form?.error || "");

  async function post(path: string, body: Record<string, string>) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, result: await res.json().catch(() => ({})) };
  }

  function goOn(next: string | null | undefined) {
    window.location.href = next || data.redirectTo || "/";
  }

  async function submitPassword(event: SubmitEvent) {
    event.preventDefault();
    isSubmitting = true;
    clientError = "";
    try {
      const { ok, result } = await post("/api/auth/login", { username, password });
      if (!ok || !result.success) {
        clientError = result.error || "Username atau password salah.";
        isSubmitting = false;
        return;
      }
      if (result.twoFactor) {
        step = "code";
        password = "";
        isSubmitting = false;
        await tick();
        codeInput?.focus();
        return;
      }
      goOn(result.next);
    } catch (err: any) {
      clientError = err.message || "Gagal menghubungkan ke server.";
      isSubmitting = false;
    }
  }

  async function submitCode(event: SubmitEvent) {
    event.preventDefault();
    isSubmitting = true;
    clientError = "";
    try {
      const { ok, result } = await post("/api/auth/two-factor", { code });
      if (!ok || !result.success) {
        clientError = result.error || "Kode tidak cocok.";
        isSubmitting = false;
        if (result.expired) {
          step = "password";
          code = "";
        }
        return;
      }
      goOn(result.next);
    } catch (err: any) {
      clientError = err.message || "Gagal menghubungkan ke server.";
      isSubmitting = false;
    }
  }

  async function switchRecovery() {
    useRecovery = !useRecovery;
    code = "";
    clientError = "";
    await tick();
    codeInput?.focus();
  }

  function backToPassword() {
    step = "password";
    code = "";
    clientError = "";
  }
</script>

<svelte:head>
  <title>Masuk · Ngomten</title>
</svelte:head>

<GuestShell>
  {#if step === "password"}
    <div class="grid gap-2">
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Masuk ke <em class="font-semibold">workspace</em></h1>
      <p class="mb-4 text-muted-foreground text-sm">Masukkan akun yang dibuat admin workspace untuk membuka dashboard.</p>
    </div>

    <form onsubmit={submitPassword} method="POST" class="grid gap-5">
      {#if data.reset && !error}
        <Alert.Root data-testid="login-reset-done">
          <Icon name="check-circle" />
          <Alert.Description>Password baru tersimpan. Masuk dengan password itu.</Alert.Description>
        </Alert.Root>
      {/if}
      {#if error}
        <Alert.Root variant="destructive">
          <Icon name="x-circle" />
          <Alert.Description>{error}</Alert.Description>
        </Alert.Root>
      {/if}

      <div class="grid gap-2">
        <Label for="username">Username atau email</Label>
        <Input id="username" name="username" type="text" required bind:value={username} placeholder="nama pengguna" autocomplete="username" class="h-11" />
      </div>

      <div class="grid gap-2">
        <div class="flex items-baseline justify-between gap-3">
          <Label for="password">Password</Label>
          <a href="/lupa-password" class="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline" data-testid="login-forgot">Lupa password?</a>
        </div>
        <PasswordInput id="password" name="password" bind:value={password} />
      </div>

      <Button type="submit" class="h-11 w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
        {#if isSubmitting}
          <Icon name="loader" class="animate-spin" />Memverifikasi…
        {:else}
          Masuk
        {/if}
      </Button>
    </form>

    <p class="mb-4 text-muted-foreground flex items-center gap-2 text-xs">
      <Icon name="shield" size={14} />Sesi terenkripsi dan terproteksi
    </p>
  {:else}
    <div class="grid gap-2">
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Masukkan <em class="font-semibold">kode</em></h1>
      <p class="mb-4 text-muted-foreground text-sm">
        {#if useRecovery}
          Ketik salah satu kode pemulihan yang Anda simpan saat mengaktifkan verifikasi dua langkah. Tiap kode hanya bisa dipakai sekali.
        {:else}
          Buka aplikasi autentikator di HP Anda, lalu masukkan 6 digit kode Ngomten{username ? ` untuk ${username}` : ""}.
        {/if}
      </p>
    </div>

    <form onsubmit={submitCode} method="POST" action="?/code" class="grid gap-5" data-testid="login-code-form">
      {#if error}
        <Alert.Root variant="destructive">
          <Icon name="x-circle" />
          <Alert.Description>{error}</Alert.Description>
        </Alert.Root>
      {/if}
      <div class="grid gap-2">
        <Label for="code">{useRecovery ? "Kode pemulihan" : "Kode 6 digit"}</Label>
        {#if useRecovery}
          <Input id="code" name="code" type="text" required bind:value={code} bind:ref={codeInput} autocomplete="off" autocapitalize="off" spellcheck={false} placeholder="abcde-fghjk" class="h-11 font-mono tracking-wider" />
        {:else}
          <Input id="code" name="code" type="text" required bind:value={code} bind:ref={codeInput} inputmode="numeric" pattern="[0-9 ]*" maxlength={7} autocomplete="one-time-code" placeholder="123456" class="h-11 font-mono text-lg tracking-[.3em]" />
        {/if}
      </div>

      <Button type="submit" class="h-11 w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
        {#if isSubmitting}
          <Icon name="loader" class="animate-spin" />Memeriksa…
        {:else}
          Lanjut
        {/if}
      </Button>
    </form>

    <div class="grid gap-2 text-sm">
      <button type="button" class="text-muted-foreground hover:text-foreground w-fit underline-offset-4 hover:underline" onclick={switchRecovery} data-testid="login-use-recovery">
        {useRecovery ? "Pakai kode dari aplikasi" : "HP tidak ada? Pakai kode pemulihan"}
      </button>
      <button type="button" class="text-muted-foreground hover:text-foreground w-fit underline-offset-4 hover:underline" onclick={backToPassword}>Masuk dengan akun lain</button>
    </div>
  {/if}
</GuestShell>
