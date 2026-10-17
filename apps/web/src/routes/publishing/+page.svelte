<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { page } from "$app/stores";
  export let data;

  let socialAccounts: any[] = data.socialAccounts || [];
  const graphVersion = data.metaGraphApiVersion || "v26.0";

  let editingId: string | null = null;
  let formData: Record<string, any> = {};
  let busy = false;
  let statusMessage: { type: "success" | "error"; text: string } | null = null;

  function startEdit(account: any) {
    const meta = (account.metadata || {}) as Record<string, any>;
    editingId = account.id;
    formData = {
      displayName: account.displayName,
      externalAccountId: account.externalAccountId,
      apiBaseUrl: meta.apiBaseUrl || (account.platform === "instagram" ? `https://graph.instagram.com/${graphVersion}` : `https://graph.facebook.com/${graphVersion}`),
      defaultCollaborators: (meta.defaultCollaborators || []).join(", "),
      token: "",
      isActive: account.isActive,
    };
    statusMessage = null;
  }

  async function saveAccount(id: string) {
    busy = true;
    statusMessage = null;
    try {
      const response = await fetch(`/api/social-accounts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(formData) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.error || payload.message || "Gagal menyimpan akun.");
      socialAccounts = socialAccounts.map((account) => (account.id === id ? payload.account : account));
      editingId = null;
      statusMessage = { type: "success", text: "Akun publikasi disimpan." };
    } catch (error: any) {
      statusMessage = { type: "error", text: error.message || "Gagal menyimpan akun." };
    } finally {
      busy = false;
    }
  }

  async function testConnection(id: string) {
    busy = true;
    statusMessage = null;
    try {
      const response = await fetch(`/api/social-accounts/${id}/test`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.error || payload.message || "Uji koneksi gagal.");
      statusMessage = { type: "success", text: payload.message || "Koneksi berhasil." };
    } catch (error: any) {
      statusMessage = { type: "error", text: error.message || "Uji koneksi gagal." };
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Akun publikasi · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <h1 class="page-title">Akun publikasi</h1>
  <p class="text-muted-foreground mb-0">Akun Instagram, Facebook dan TikTok milik {$page.data.workspace?.name || "workspace ini"}. Publikasi langsung sedang dinonaktifkan; unduh hasil render dari halaman konten.</p>
</div>

{#if statusMessage}
  <div class="alert alert-dismissible {statusMessage.type === 'success' ? 'alert-success' : 'alert-danger'}" role={statusMessage.type === "success" ? "status" : "alert"}>
    {statusMessage.text}
    <button type="button" class="btn-close" on:click={() => (statusMessage = null)} aria-label="Tutup"></button>
  </div>
{/if}

<div class="card">
  {#if socialAccounts.length === 0}
    <div class="empty">
      <div class="empty-icon"><Icon name="users" size={32} /></div>
      <p class="empty-title">Belum ada akun publikasi</p>
      <p class="empty-subtitle text-muted-foreground">Akun untuk workspace ini ditambahkan oleh App Admin saat publikasi diaktifkan.</p>
    </div>
  {:else}
    <div class="list-group list-group-flush">
      {#each socialAccounts as account (account.id)}
        {@const editing = editingId === account.id}
        <div class="list-group-item vstack gap-4">
          <div class="d-flex flex-wrap align-items-start justify-content-between gap-4">
            <div class="d-flex align-items-center gap-4">
              <span class="avatar bg-secondary-lt"><Icon name={account.platform} size={22} /></span>
              <div>
                <div class="d-flex align-items-center gap-2"><h2 class="h4 mb-0">{account.displayName}</h2><span class="badge {account.isActive ? 'bg-green-lt' : 'bg-secondary-lt'}">{account.isActive ? "Aktif" : "Nonaktif"}</span></div>
                <span class="text-muted-foreground small font-monospace">{account.platform} · ID {account.externalAccountId}</span>
              </div>
            </div>
            {#if !editing}
              <div class="btn-list">
                <button type="button" class="btn btn-outline-secondary" disabled={busy} on:click={() => testConnection(account.id)}><Icon name="activity" size={14} class="me-1" />Tes koneksi</button>
                <button type="button" class="btn btn-outline-secondary" on:click={() => startEdit(account)}><Icon name="edit" size={14} class="me-1" />Ubah</button>
              </div>
            {/if}
          </div>
          {#if editing}
            <form class="row g-3 border-top pt-4" on:submit|preventDefault={() => saveAccount(account.id)}>
              <div class="col-md-6"><label class="form-label" for="acc-name">Nama tampilan</label><input id="acc-name" class="form-control" bind:value={formData.displayName} /></div>
              <div class="col-md-6"><label class="form-label" for="acc-ext">ID akun / halaman</label><input id="acc-ext" class="form-control font-monospace" bind:value={formData.externalAccountId} /></div>
              {#if account.platform === "instagram"}
                <div class="col-md-6"><label class="form-label" for="acc-collab">Kolaborator default</label><input id="acc-collab" class="form-control font-monospace" bind:value={formData.defaultCollaborators} placeholder="akun_partner" /></div>
              {/if}
              <div class="col-12"><label class="form-label" for="acc-token">Access token baru</label><input id="acc-token" type="password" class="form-control font-monospace" bind:value={formData.token} placeholder="Kosongkan jika tidak diubah" autocomplete="off" /></div>
              <div class="col-12 d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-link link-secondary" disabled={busy} on:click={() => (editingId = null)}>Batal</button>
                <button type="submit" class="btn btn-primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button>
              </div>
            </form>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
