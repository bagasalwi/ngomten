<script lang="ts">
  import { page } from "$app/state";
  import Icon from "$lib/components/Icon.svelte";
  import GuestShell from "$lib/components/shell/GuestShell.svelte";
  import NewPasswordFields from "$lib/components/account/NewPasswordFields.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import type { PageData } from "./$types";

  /** A password from an email link: Lupa password ("reset") or a new member's first password ("invite"). */
  let { data }: { data: PageData } = $props();

  let password = $state("");
  let confirmPassword = $state("");
  let errors = $state<{ password?: string; confirmPassword?: string }>({});
  let error = $state("");
  let busy = $state(false);
  let expired = $state(false);

  const invite = $derived(data.valid && data.purpose === "invite");

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    errors = {};
    try {
      const response = await fetch("/api/auth/password-link", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: page.params.token, password, confirmPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        errors = result.errors || {};
        error = result.errors ? "" : result.error || "Password gagal disimpan. Coba lagi.";
        expired = Boolean(result.expired);
        busy = false;
        return;
      }
      if (result.signedIn) window.location.href = "/dashboard";
      else if (result.twoFactor) window.location.href = "/login";
      else window.location.href = "/login?reset=1";
    } catch {
      error = "Gagal menghubungkan ke server.";
      busy = false;
    }
  }
</script>

<svelte:head><title>{invite ? "Buat password" : "Password baru"} · Ngomten</title></svelte:head>

<GuestShell back={{ href: "/login", label: "Ke halaman Masuk" }}>
  {#if !data.valid || expired}
    <div class="grid gap-2">
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">Link <em class="font-semibold">tidak berlaku</em></h1>
      <p class="mb-4 text-muted-foreground text-sm" data-testid="password-link-invalid">
        {#if !data.valid && data.throttled}
          Terlalu banyak percobaan dari jaringan ini. Tunggu 15 menit lalu buka link-nya lagi.
        {:else}
          Link ini sudah dipakai atau sudah kedaluwarsa. Link Lupa password berlaku 30 menit, link undangan 7 hari.
        {/if}
      </p>
    </div>
    <div class="grid gap-3">
      <Button href="/lupa-password" class="h-11 w-full">Minta link baru</Button>
      <p class="text-muted-foreground text-xs">Link undangan yang kedaluwarsa? Minta admin workspace Anda mengirim ulang undangannya.</p>
    </div>
  {:else}
    <div class="grid gap-2">
      <h1 class="mb-2 font-serif text-4xl leading-tight font-normal tracking-tight">
        {#if invite}Buat <em class="font-semibold">password</em>{:else}Password <em class="font-semibold">baru</em>{/if}
      </h1>
      <p class="mb-4 text-muted-foreground text-sm">
        {#if invite}
          Halo {data.name}, buat password untuk akun <span class="text-foreground font-medium">{data.username}</span>. Setelah itu Anda langsung masuk ke workspace.
        {:else}
          Untuk akun <span class="text-foreground font-medium">{data.username}</span>. Semua perangkat yang masih masuk dengan password lama akan dikeluarkan.
        {/if}
      </p>
    </div>
    <form onsubmit={submit} class="grid gap-5" data-testid="password-link-form">
      {#if error}
        <Alert.Root variant="destructive">
          <Icon name="x-circle" />
          <Alert.Description>{error}</Alert.Description>
        </Alert.Root>
      {/if}
      <input type="text" name="username" autocomplete="username" value={data.username} readonly hidden />
      <NewPasswordFields bind:password bind:confirmPassword {errors} idPrefix="link" label={invite ? "Password" : "Password baru"} />
      <Button type="submit" class="h-11 w-full" disabled={busy} aria-busy={busy}>
        {#if busy}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}{invite ? "Simpan dan masuk" : "Simpan password"}{/if}
      </Button>
    </form>
  {/if}
</GuestShell>
