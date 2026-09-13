<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import type { PageData, ActionData } from "./$types";

  export let data: PageData;
  export let form: ActionData;

  let username = form?.username || "bagasalwi";
  let password = "";
  let showPassword = false;
  let isSubmitting = false;
  let clientError = "";

  async function handleDirectSubmit(e: Event) {
    e.preventDefault();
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
      const target = data.redirectTo || "/";
      window.location.href = target;
    } catch (err: any) {
      clientError = err.message || "Gagal menghubungkan ke server.";
      isSubmitting = false;
    }
  }
</script>

<svelte:head>
  <title>Login — Mokusocial</title>
</svelte:head>

<div class="min-h-screen bg-neutral-50 dark:bg-[#09090b] text-neutral-900 dark:text-neutral-100 flex flex-col justify-center items-center p-4 transition-colors">
  <!-- Auth Container -->
  <div class="w-full max-w-md">
    <!-- Brand Header -->
    <div class="text-center mb-8">
      <div class="inline-flex items-center justify-center h-14 w-14 bg-black text-white dark:bg-white dark:text-black rounded-2xl font-black text-2xl shadow-sm mb-4">
        M
      </div>
      <h1 class="text-2xl font-black tracking-tight uppercase">Mokusocial</h1>
      <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-1 uppercase tracking-widest font-mono">
        Editorial Production & Publishing System
      </p>
    </div>

    <!-- Login Card -->
    <div class="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-sm">
      <div class="mb-6">
        <h2 class="text-lg font-bold text-neutral-900 dark:text-white">Masuk ke Akun Anda</h2>
        <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
          Masukkan kredensial resmi editorial untuk mengakses dashboard.
        </p>
      </div>

      {#if clientError || form?.error}
        <div class="mb-5 p-3.5 bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-medium text-neutral-800 dark:text-neutral-200 flex items-center gap-2.5">
          <Icon name="x-circle" size={16} class="shrink-0 text-black dark:text-white" />
          <span>{clientError || form?.error}</span>
        </div>
      {/if}

      <form on:submit={handleDirectSubmit} method="POST" class="space-y-4">
        <input type="hidden" name="redirectTo" value={data.redirectTo} />

        <!-- Username Input -->
        <div>
          <label for="username" class="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
            Username
          </label>
          <div class="relative">
            <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
              <Icon name="user" size={16} />
            </div>
            <input
              id="username"
              name="username"
              type="text"
              required
              bind:value={username}
              placeholder="bagasalwi"
              autocomplete="username"
              class="w-full pl-10 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:border-black dark:focus:border-white focus:ring-1 focus:ring-black dark:focus:ring-white outline-none transition-all font-mono"
            />
          </div>
        </div>

        <!-- Password Input -->
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label for="password" class="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
              Password
            </label>
          </div>
          <div class="relative">
            <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
              <Icon name="lock" size={16} />
            </div>
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              bind:value={password}
              placeholder="••••••••••••"
              autocomplete="current-password"
              class="w-full pl-10 pr-11 py-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:border-black dark:focus:border-white focus:ring-1 focus:ring-black dark:focus:ring-white outline-none transition-all font-mono"
            />
            <button
              type="button"
              on:click={() => (showPassword = !showPassword)}
              class="absolute inset-y-0 right-0 pr-3.5 flex items-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 focus:outline-none"
              tabindex="-1"
              aria-label="Toggle password visibility"
            >
              <Icon name={showPassword ? "eye-off" : "eye"} size={16} />
            </button>
          </div>
        </div>

        <!-- Submit Button -->
        <div class="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            class="w-full py-3 px-4 bg-black hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black font-bold text-sm rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {#if isSubmitting}
              <Icon name="refresh" size={16} class="animate-spin" />
              <span>Memverifikasi...</span>
            {:else}
              <Icon name="lock" size={16} />
              <span>Masuk ke Dashboard</span>
            {/if}
          </button>
        </div>
      </form>
    </div>

    <!-- Security Footer -->
    <div class="mt-8 text-center">
      <p class="text-[11px] text-neutral-400 dark:text-neutral-500 flex items-center justify-center gap-1.5">
        <Icon name="shield" size={12} />
        <span>Akses Terenkripsi & Sesi Terproteksi SHA-256</span>
      </p>
    </div>
  </div>
</div>
