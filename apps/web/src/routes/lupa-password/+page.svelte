<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import GuestShell from "$lib/components/shell/GuestShell.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import type { PageData } from "./$types";

  /** Lupa password: a link to make a new password, sent to the account's email. */
  let { data }: { data: PageData } = $props();

  let account = $state("");
  let busy = $state(false);
  let error = $state("");
  let sent = $state("");

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const response = await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) error = result.error || "Permintaan gagal. Coba lagi.";
      else sent = result.message;
    } catch {
      error = "Gagal menghubungkan ke server.";
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Lupa password · Ngomten</title></svelte:head>

<GuestShell back={{ href: "/login", label: "Kembali ke Masuk" }}>
  <div class="grid gap-2">
    <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Lupa <em class="font-semibold">password</em></h1>
    <p class="mb-4 text-muted-foreground text-sm">
      {#if data.mail}
        Masukkan username atau email akun Anda. Kami kirim link untuk membuat password baru ke email akun itu.
      {:else}
        Server Ngomten ini belum bisa mengirim email.
      {/if}
    </p>
  </div>

  {#if !data.mail}
    <Alert.Root data-testid="forgot-no-mail">
      <Icon name="info" />
      <Alert.Title>Minta bantuan admin</Alert.Title>
      <Alert.Description>Admin workspace Anda bisa membuat password sementara di halaman Anggota. Setelah masuk dengan password itu, Anda langsung diminta membuat password sendiri.</Alert.Description>
    </Alert.Root>
    <Button href="/login" variant="outline" class="h-11 w-full">Kembali ke Masuk</Button>
  {:else if sent}
    <Alert.Root data-testid="forgot-sent">
      <Icon name="mail" />
      <Alert.Title>Cek email Anda</Alert.Title>
      <Alert.Description>{sent} Tidak ada di kotak masuk? Lihat juga folder spam.</Alert.Description>
    </Alert.Root>
    <Button href="/login" variant="outline" class="h-11 w-full">Kembali ke Masuk</Button>
  {:else}
    <form onsubmit={submit} class="grid gap-5" data-testid="forgot-form">
      {#if error}
        <Alert.Root variant="destructive">
          <Icon name="x-circle" />
          <Alert.Description>{error}</Alert.Description>
        </Alert.Root>
      {/if}
      <div class="grid gap-2">
        <Label for="account">Username atau email</Label>
        <Input id="account" type="text" required bind:value={account} autocomplete="username" class="h-11" />
      </div>
      <Button type="submit" class="h-11 w-full" disabled={busy} aria-busy={busy}>
        {#if busy}<Icon name="loader" class="animate-spin" />Mengirim…{:else}Kirim link{/if}
      </Button>
    </form>
  {/if}
</GuestShell>
