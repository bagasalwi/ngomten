<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { page } from "$app/stores";
</script>

<svelte:head><title>Belum ada workspace · Mokusocial</title></svelte:head>

<div class="row justify-content-center">
  <div class="col-12 col-md-8 col-lg-6">
    <div class="card">
      <div class="empty py-8">
        <div class="empty-icon"><Icon name="workspace" size={40} /></div>
        <p class="empty-title">Akun Anda belum tergabung di workspace</p>
        <p class="empty-subtitle text-muted-foreground">
          Halo{$page.data.user?.name ? `, ${$page.data.user.name}` : ""}. Untuk mulai membuat konten, minta admin Mokusocial menambahkan
          akun <span class="font-monospace">@{$page.data.user?.username}</span> ke workspace media Anda. Setelah itu muat ulang halaman ini.
        </p>
        <div class="empty-action d-flex flex-wrap justify-content-center gap-2">
          <a href="/tanpa-workspace" class="btn btn-outline-secondary" data-sveltekit-reload><Icon name="refresh" size={16} class="me-1" />Muat ulang</a>
          <a href="/api/auth/logout" class="btn btn-ghost-secondary"><Icon name="log-out" size={16} class="me-1" />Keluar</a>
        </div>
      </div>
    </div>
  </div>
</div>
