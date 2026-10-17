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
  <title>Masuk · Mokusocial</title>
</svelte:head>

<div class="page page-center">
  <div class="container container-tight py-6">
    <div class="login-layout">
      <div class="login-brand text-center">
        <span class="login-brand__mark" aria-hidden="true">M</span>
        <h1 class="login-brand__title">Mokusocial</h1>
        <p class="text-muted-foreground font-monospace small text-uppercase mb-0">Editorial Production &amp; Publishing System</p>
      </div>

      <div class="card card-md login-form">
        <div class="card-body">
          <h2 class="h2 mb-1">Masuk ke Akun Anda</h2>
          <p class="text-muted-foreground mb-6">Masukkan kredensial resmi editorial untuk mengakses dashboard.</p>

          {#if clientError || form?.error}
            <div class="alert alert-danger d-flex align-items-center gap-2" role="alert">
              <Icon name="x-circle" size={18} />
              <div>{clientError || form?.error}</div>
            </div>
          {/if}

          <form on:submit={handleDirectSubmit} method="POST">
            <input type="hidden" name="redirectTo" value={data.redirectTo} />

            <div class="mb-4">
              <label for="username" class="form-label">Username</label>
              <div class="input-icon">
                <span class="input-icon-addon"><Icon name="user" size={18} /></span>
                <input id="username" name="username" type="text" required bind:value={username} placeholder="bagasalwi" autocomplete="username" class="form-control font-monospace" />
              </div>
            </div>

            <div class="mb-4">
              <label for="password" class="form-label">Password</label>
              <div class="input-group input-group-flat">
                <span class="input-group-text"><Icon name="lock" size={18} /></span>
                <input id="password" name="password" type={showPassword ? "text" : "password"} required bind:value={password} placeholder="••••••••••••" autocomplete="current-password" class="form-control font-monospace" />
                <button type="button" class="btn btn-icon btn-ghost-secondary" on:click={() => (showPassword = !showPassword)} aria-label="Toggle password visibility" aria-pressed={showPassword} title={showPassword ? "Sembunyikan password" : "Tampilkan password"}>
                  <Icon name={showPassword ? "eye-off" : "eye"} size={18} />
                </button>
              </div>
            </div>

            <div class="form-footer">
              <button type="submit" disabled={isSubmitting} class="btn btn-primary w-full" aria-busy={isSubmitting}>
                {#if isSubmitting}
                  <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memverifikasi...
                {:else}
                  <Icon name="lock" size={16} class="me-2" />Masuk ke Dashboard
                {/if}
              </button>
            </div>
          </form>
        </div>
      </div>

      <p class="login-footer text-muted-foreground small text-center d-flex align-items-center justify-content-center gap-2 mb-0">
        <Icon name="shield" size={14} />Akses Terenkripsi &amp; Sesi Terproteksi SHA-256
      </p>
    </div>
  </div>
</div>

<style>
  .login-layout { display: grid; gap: 1.5rem; }
  .login-brand__mark { display: inline-grid; width: 3.5rem; height: 3.5rem; place-items: center; margin-bottom: 1rem; border-radius: 1rem; background: var(--tblr-primary); color: var(--tblr-primary-fg); font-size: 1.5rem; font-weight: 900; }
  .login-brand__title { margin: 0 0 .25rem; font-size: 1.5rem; font-weight: 900; letter-spacing: -.02em; text-transform: uppercase; }
  .login-form { min-width: 0; }
  /* Wide screens: brand on the left, form on the right, both centred on the same axis. */
  @media (min-width: 900px) {
    .page-center > .container { max-width: 64rem; }
    .login-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 2rem; }
    .login-brand { grid-row: 1 / 3; padding: 3rem; border-right: 1px solid var(--tblr-border-color); text-align: left; }
    .login-brand__title { font-size: clamp(2rem, 4vw, 3.5rem); }
    .login-footer { grid-column: 2; }
  }
</style>
