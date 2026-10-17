<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { untrack } from "svelte";
  import type { PageData, ActionData } from "./$types";

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // The form only seeds the field (after a failed server-side submit).
  let username = $state(untrack(() => form?.username) || "bagasalwi");
  let password = $state("");
  let showPassword = $state(false);
  let isSubmitting = $state(false);
  let clientError = $state("");

  async function handleDirectSubmit(event: SubmitEvent) {
    event.preventDefault();
    isSubmitting = true;
    clientError = "";
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        clientError = result.error || "Username atau password salah.";
        isSubmitting = false;
        return;
      }
      // Success, redirect to dashboard or requested page
      window.location.href = data.redirectTo || "/";
    } catch (err: any) {
      clientError = err.message || "Gagal menghubungkan ke server.";
      isSubmitting = false;
    }
  }
</script>

<svelte:head>
  <title>Masuk · Mokusocial</title>
</svelte:head>

<main class="bg-muted/40 flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
  <div class="flex w-full max-w-sm flex-col gap-6">
    <a href="/login" class="flex items-center gap-2 self-center font-semibold tracking-tight text-foreground no-underline">
      <span class="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg text-sm font-black" aria-hidden="true">M</span>
      Mokusocial
    </a>

    <Card.Root>
      <Card.Header class="text-center">
        <Card.Title class="text-xl">Masuk ke akun Anda</Card.Title>
        <Card.Description>Masukkan kredensial editorial untuk mengakses dashboard.</Card.Description>
      </Card.Header>
      <Card.Content>
        <form onsubmit={handleDirectSubmit} method="POST" class="grid gap-5">
          <input type="hidden" name="redirectTo" value={data.redirectTo} />

          {#if clientError || form?.error}
            <Alert.Root variant="destructive">
              <Icon name="x-circle" />
              <Alert.Description>{clientError || form?.error}</Alert.Description>
            </Alert.Root>
          {/if}

          <div class="grid gap-2">
            <Label for="username">Username</Label>
            <Input id="username" name="username" type="text" required bind:value={username} placeholder="bagasalwi" autocomplete="username" />
          </div>

          <div class="grid gap-2">
            <Label for="password">Password</Label>
            <div class="relative">
              <Input id="password" name="password" type={showPassword ? "text" : "password"} required bind:value={password} autocomplete="current-password" class="pr-10" />
              <Button type="button" variant="ghost" size="icon" class="text-muted-foreground absolute top-1/2 right-0.5 size-8 -translate-y-1/2" onclick={() => (showPassword = !showPassword)} aria-label="Toggle password visibility" aria-pressed={showPassword} title={showPassword ? "Sembunyikan password" : "Tampilkan password"}>
                <Icon name={showPassword ? "eye-off" : "eye"} />
              </Button>
            </div>
          </div>

          <Button type="submit" class="w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
            {#if isSubmitting}
              <Icon name="loader" class="animate-spin" />Memverifikasi…
            {:else}
              Masuk
            {/if}
          </Button>
        </form>
      </Card.Content>
    </Card.Root>

    <p class="text-muted-foreground flex items-center justify-center gap-2 text-center text-xs">
      <Icon name="shield" size={14} />Sesi terenkripsi dan terproteksi
    </p>
  </div>
</main>
