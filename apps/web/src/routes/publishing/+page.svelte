<script lang="ts">
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { untrack } from "svelte";

  let { data } = $props();

  let socialAccounts = $state<any[]>(untrack(() => data.socialAccounts || []));
  const graphVersion = $derived(data.metaGraphApiVersion || "v26.0");

  let editingId = $state<string | null>(null);
  let formData = $state<Record<string, any>>({});
  let busy = $state(false);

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
  }

  async function saveAccount(event: SubmitEvent, id: string) {
    event.preventDefault();
    busy = true;
    try {
      const response = await fetch(`/api/social-accounts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(formData) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.error || payload.message || "Gagal menyimpan akun.");
      socialAccounts = socialAccounts.map((account) => (account.id === id ? payload.account : account));
      editingId = null;
      toast.success("Akun publikasi disimpan.");
    } catch (error: any) {
      toast.error(error.message || "Gagal menyimpan akun.");
    } finally {
      busy = false;
    }
  }

  async function testConnection(id: string) {
    busy = true;
    try {
      const response = await fetch(`/api/social-accounts/${id}/test`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.error || payload.message || "Uji koneksi gagal.");
      toast.success(payload.message || "Koneksi berhasil.");
    } catch (error: any) {
      toast.error(error.message || "Uji koneksi gagal.");
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Akun publikasi · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Akun publikasi" description={`Akun Instagram, Facebook dan TikTok milik ${$page.data.workspace?.name || "workspace ini"}. Publikasi langsung sedang dinonaktifkan; unduh hasil render dari halaman konten.`} />

  <Card.Root class="gap-0 py-0">
    {#if socialAccounts.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="users" /></Empty.Media>
          <Empty.Title>Belum ada akun publikasi</Empty.Title>
          <Empty.Description>Akun untuk workspace ini ditambahkan oleh App Admin saat publikasi diaktifkan.</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <ul class="divide-y">
        {#each socialAccounts as account (account.id)}
          {@const editing = editingId === account.id}
          <li class="grid gap-4 px-6 py-5">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div class="flex items-center gap-3">
                <span class="bg-muted grid size-10 place-items-center rounded-lg"><Icon name={account.platform} size={20} /></span>
                <div class="grid gap-0.5">
                  <div class="flex items-center gap-2"><h2 class="text-base font-semibold">{account.displayName}</h2><StatusBadge tone={account.isActive ? "success" : "neutral"} label={account.isActive ? "Aktif" : "Nonaktif"} /></div>
                  <span class="text-muted-foreground font-mono text-xs">{account.platform} · ID {account.externalAccountId}</span>
                </div>
              </div>
              {#if !editing}
                <div class="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" disabled={busy} onclick={() => testConnection(account.id)}><Icon name="activity" />Tes koneksi</Button>
                  <Button variant="outline" size="sm" onclick={() => startEdit(account)}><Icon name="edit" />Ubah</Button>
                </div>
              {/if}
            </div>
            {#if editing}
              <form class="grid gap-4 border-t pt-4 md:grid-cols-2" onsubmit={(event) => saveAccount(event, account.id)}>
                <div class="grid gap-2"><Label for="acc-name">Nama tampilan</Label><Input id="acc-name" bind:value={formData.displayName} /></div>
                <div class="grid gap-2"><Label for="acc-ext">ID akun / halaman</Label><Input id="acc-ext" class="font-mono" bind:value={formData.externalAccountId} /></div>
                {#if account.platform === "instagram"}
                  <div class="grid gap-2"><Label for="acc-collab">Kolaborator default</Label><Input id="acc-collab" class="font-mono" bind:value={formData.defaultCollaborators} placeholder="akun_partner" /></div>
                {/if}
                <div class="grid gap-2 md:col-span-2"><Label for="acc-token">Access token baru</Label><Input id="acc-token" type="password" class="font-mono" bind:value={formData.token} placeholder="Kosongkan jika tidak diubah" autocomplete="off" /></div>
                <div class="flex justify-end gap-2 md:col-span-2">
                  <Button type="button" variant="ghost" disabled={busy} onclick={() => (editingId = null)}>Batal</Button>
                  <Button type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
                </div>
              </form>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Card.Root>
</div>
