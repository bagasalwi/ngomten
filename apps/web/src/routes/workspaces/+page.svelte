<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";

  let { data } = $props();

  type Role = "admin" | "creator";
  type Member = { userId: string; name: string; username: string | null; email: string; appRole: string; role: Role };
  type Workspace = { id: string; name: string; slug: string; contentCount: number; members: Member[] };
  type UserOption = { id: string; name: string; username: string | null; role: string };

  const ROLE_LABEL: Record<Role, string> = { admin: "Admin", creator: "Creator" };
  const ROLE_HINT: Record<Role, string> = {
    admin: "Mengatur default template, brand kit, caption profile, sumber otomatis dan akun publikasi.",
    creator: "Membuat, mengedit, merender dan mengunduh konten.",
  };

  const workspaces = $derived((data.workspaces || []) as Workspace[]);
  const users = $derived((data.users || []) as UserOption[]);

  let busy = $state("");
  /** Per-workspace "add member" selections. */
  let addUser = $state<Record<string, string>>({});
  let addRole = $state<Record<string, Role>>({});
  /** Workspace being renamed and its draft name. */
  let renamingId = $state("");
  let renameDraft = $state("");

  let deleteOpen = $state(false);
  let deleteTarget = $state<Workspace | null>(null);
  let deleteConfirm = $state("");
  let deleteError = $state("");

  let createOpen = $state(false);
  let createName = $state("");
  let createSlug = $state("");
  let createError = $state("");
  let createFields = $state<Record<string, string>>({});

  function candidates(workspace: Workspace): UserOption[] {
    const members = new Set(workspace.members.map((member) => member.userId));
    return users.filter((user) => !members.has(user.id));
  }

  async function call(key: string, url: string, method: string, body?: unknown): Promise<any | null> {
    busy = key;
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message && payload.error !== payload.message ? payload.message : payload.error || "Permintaan gagal.");
        return null;
      }
      await invalidateAll();
      return payload;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Permintaan gagal.");
      return null;
    } finally {
      busy = "";
    }
  }

  async function addMember(event: SubmitEvent, workspace: Workspace) {
    event.preventDefault();
    const userId = addUser[workspace.id];
    const role = addRole[workspace.id] || "creator";
    if (!userId) return;
    const user = users.find((item) => item.id === userId);
    if (await call(`add:${workspace.id}`, `/api/workspaces/${workspace.id}/members`, "POST", { userId, role })) {
      addUser[workspace.id] = "";
      toast.success(`${user?.name || "Pengguna"} ditambahkan ke ${workspace.name} sebagai ${ROLE_LABEL[role]}.`);
    }
  }

  async function changeRole(workspace: Workspace, member: Member, role: Role) {
    if (role === member.role) return;
    if (await call(`role:${workspace.id}:${member.userId}`, `/api/workspaces/${workspace.id}/members/${member.userId}`, "PATCH", { role })) {
      toast.success(`${member.name} sekarang ${ROLE_LABEL[role]} di ${workspace.name}.`);
    }
  }

  async function removeMember(workspace: Workspace, member: Member) {
    const confirmed = await confirmAction({ title: `Keluarkan ${member.name}?`, description: `${member.name} dikeluarkan dari ${workspace.name}. Konten yang sudah dibuat tetap ada.`, confirmLabel: "Keluarkan", destructive: true });
    if (!confirmed) return;
    if (await call(`remove:${workspace.id}:${member.userId}`, `/api/workspaces/${workspace.id}/members/${member.userId}`, "DELETE")) {
      toast.success(`${member.name} dikeluarkan dari ${workspace.name}.`);
    }
  }

  function startRename(workspace: Workspace) {
    renamingId = workspace.id;
    renameDraft = workspace.name;
  }

  async function saveRename(event: SubmitEvent, workspace: Workspace) {
    event.preventDefault();
    if (await call(`rename:${workspace.id}`, `/api/workspaces/${workspace.id}`, "PATCH", { name: renameDraft })) {
      toast.success(`Workspace diganti nama menjadi ${renameDraft.trim()}.`);
      renamingId = "";
    }
  }

  function openDelete(workspace: Workspace) {
    deleteTarget = workspace;
    deleteConfirm = "";
    deleteError = "";
    deleteOpen = true;
  }

  async function submitDelete(event: SubmitEvent) {
    event.preventDefault();
    if (!deleteTarget || deleteConfirm.trim() !== deleteTarget.name) return;
    busy = "delete";
    deleteError = "";
    try {
      const response = await fetch(`/api/workspaces/${deleteTarget.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: deleteConfirm.trim() }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        deleteError = payload.error || "Workspace gagal dihapus.";
        return;
      }
      deleteOpen = false;
      toast.success(`Workspace ${payload.deleted.name} dihapus beserta ${payload.deleted.contents} konten.`);
      await invalidateAll();
    } finally {
      busy = "";
    }
  }

  function openCreate() {
    createName = "";
    createSlug = "";
    createError = "";
    createFields = {};
    createOpen = true;
  }

  async function setUpBrand(workspaceId: string) {
    const response = await fetch("/api/workspaces/active", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId }) });
    if (!response.ok) { toast.error("Workspace belum bisa dibuka. Coba lagi."); return; }
    // A full load: the layout, the switcher and the brand all change with the active workspace.
    window.location.href = "/brand/mulai";
  }

  async function submitCreate(event: SubmitEvent) {
    event.preventDefault();
    busy = "create";
    createError = "";
    createFields = {};
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: createName, ...(createSlug.trim() ? { slug: createSlug.trim() } : {}) }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        createFields = payload.fields || {};
        createError = payload.error || "Workspace gagal dibuat.";
        return;
      }
      createOpen = false;
      // Siapkan workspace: switch to the new one and open the guided setup (name, logo, colours, fonts).
      const created = payload.workspace as { id: string; name: string };
      toast.success(`Workspace ${created.name} dibuat. Tambahkan anggotanya di bawah.`, {
        duration: 10_000,
        action: { label: "Siapkan brand", onClick: () => void setUpBrand(created.id) },
      });
      await invalidateAll();
    } finally {
      busy = "";
    }
  }
</script>

<svelte:head><title>Workspace · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Workspace" description="Setiap media punya workspace sendiri. Tambahkan akun yang sudah ada sebagai admin atau creator.">
    {#snippet actions()}{#if workspaces.length}<Button onclick={openCreate}><Icon name="plus" />Buat workspace</Button>{/if}{/snippet}
  </PageHeader>

  {#if workspaces.length === 0}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="workspace" /></Empty.Media>
        <Empty.Title>Belum ada workspace</Empty.Title>
        <Empty.Description>Buat workspace pertama untuk media Anda.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button onclick={openCreate}><Icon name="plus" />Buat workspace</Button></Empty.Content>
    </Empty.Root>
  {/if}

  {#each workspaces as workspace (workspace.id)}
    <Card.Root class="gap-0 py-0" role="region" aria-labelledby={`ws-${workspace.id}`} data-workspace={workspace.slug}>
      <Card.Header class="flex flex-wrap items-center gap-2 border-b py-4">
        {#if renamingId === workspace.id}
          <form class="flex flex-1 flex-wrap items-center gap-2" onsubmit={(event) => saveRename(event, workspace)}>
            <Label class="sr-only" for={`rename-${workspace.id}`}>Nama workspace</Label>
            <!-- svelte-ignore a11y_autofocus -->
            <Input id={`rename-${workspace.id}`} class="max-w-80" bind:value={renameDraft} maxlength={100} required autofocus />
            <Button variant="outline" type="submit" disabled={busy === `rename:${workspace.id}`}>Simpan</Button>
            <Button variant="ghost" type="button" onclick={() => (renamingId = "")}>Batal</Button>
          </form>
        {:else}
          <div class="grid flex-1 gap-1">
            <Card.Title id={`ws-${workspace.id}`} class="flex items-center gap-2 text-base"><Icon name="workspace" />{workspace.name}</Card.Title>
            <Card.Description><span class="font-mono">{workspace.slug}</span> · {workspace.members.length} anggota</Card.Description>
          </div>
          <Button variant="ghost" onclick={() => startRename(workspace)}><Icon name="edit" />Ganti nama</Button>
          {#if workspaces.length > 1}
            <Button variant="ghost" class="hover:text-destructive" onclick={() => openDelete(workspace)}><Icon name="trash" />Hapus</Button>
          {/if}
        {/if}
      </Card.Header>

      {#if workspace.members.length}
        <ul class="divide-y">
          {#each workspace.members as member (member.userId)}
            <li class="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3">
              <div class="w-full min-w-0 md:w-auto md:flex-1">
                <div class="flex items-center gap-2 font-medium">{member.name}{#if member.appRole === "admin"}<Badge variant="secondary">App Admin</Badge>{/if}</div>
                <div class="text-muted-foreground truncate text-xs">@{member.username} · {member.email}</div>
              </div>
              <Label class="sr-only" for={`role-${workspace.id}-${member.userId}`}>Peran {member.name}</Label>
              <NativeSelect.Root id={`role-${workspace.id}-${member.userId}`} class="flex-1 md:w-36 md:flex-none" value={member.role} disabled={busy === `role:${workspace.id}:${member.userId}`}
                onchange={(event) => changeRole(workspace, member, event.currentTarget.value === "admin" ? "admin" : "creator")}>
                <NativeSelect.Option value="admin">Admin</NativeSelect.Option>
                <NativeSelect.Option value="creator">Creator</NativeSelect.Option>
              </NativeSelect.Root>
              <Button variant="ghost" size="icon" class="hover:text-destructive" aria-label={`Keluarkan ${member.name} dari ${workspace.name}`} title="Keluarkan" disabled={busy === `remove:${workspace.id}:${member.userId}`} onclick={() => removeMember(workspace, member)}><Icon name="trash" /></Button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="text-muted-foreground px-6 py-4 text-sm">Belum ada anggota.</p>
      {/if}

      <form class="bg-muted/40 grid grid-cols-[1fr_auto] items-end gap-3 border-t px-6 py-4 md:grid-cols-[1fr_auto_auto]" onsubmit={(event) => addMember(event, workspace)}>
        <div class="col-span-2 grid gap-2 md:col-span-1">
          <Label for={`add-user-${workspace.id}`}>Tambah akun</Label>
          <NativeSelect.Root id={`add-user-${workspace.id}`} class="w-full" bind:value={addUser[workspace.id]}>
            <NativeSelect.Option value="">Pilih akun…</NativeSelect.Option>
            {#each candidates(workspace) as user (user.id)}<NativeSelect.Option value={user.id}>{user.name} (@{user.username})</NativeSelect.Option>{/each}
          </NativeSelect.Root>
        </div>
        <div class="grid gap-2">
          <Label for={`add-role-${workspace.id}`}>Peran</Label>
          <NativeSelect.Root id={`add-role-${workspace.id}`} class="w-full" bind:value={addRole[workspace.id]}>
            <NativeSelect.Option value="creator">Creator</NativeSelect.Option>
            <NativeSelect.Option value="admin">Admin</NativeSelect.Option>
          </NativeSelect.Root>
        </div>
        <Button variant="outline" type="submit" disabled={!addUser[workspace.id] || busy === `add:${workspace.id}`}><Icon name="plus" />Tambah</Button>
        <p class="text-muted-foreground col-span-full text-xs">{ROLE_HINT[addRole[workspace.id] || "creator"]}</p>
      </form>
    </Card.Root>
  {/each}
</div>

<Dialog.Root bind:open={deleteOpen}>
  <Dialog.Content escapeKeydownBehavior={busy === "delete" ? "ignore" : "close"} interactOutsideBehavior={busy === "delete" ? "ignore" : "close"}>
    <form class="grid gap-4" onsubmit={submitDelete}>
      <Dialog.Header>
        <Dialog.Title>Hapus workspace {deleteTarget?.name ?? ""}?</Dialog.Title>
        {#if deleteTarget}
          <Dialog.Description>
            Semua isi workspace ini terhapus permanen: <strong class="text-foreground">{deleteTarget.contentCount} konten</strong> beserta output, file render dan caption,
            juga brand kit, caption profile, sumber otomatis, akun publikasi dan default template.
            {deleteTarget.members.length} anggota dikeluarkan, tetapi akunnya tetap ada. Tindakan ini tidak bisa dibatalkan.
          </Dialog.Description>
        {/if}
      </Dialog.Header>
      {#if deleteError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{deleteError}</Alert.Description></Alert.Root>{/if}
      {#if deleteTarget}
        <div class="grid gap-2">
          <Label for="ws-delete-confirm">Ketik <strong>{deleteTarget.name}</strong> untuk konfirmasi</Label>
          <Input id="ws-delete-confirm" bind:value={deleteConfirm} autocomplete="off" required />
        </div>
      {/if}
      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={busy === "delete"} onclick={() => (deleteOpen = false)}>Batal</Button>
        <Button type="submit" variant="destructive" disabled={busy === "delete" || !deleteTarget || deleteConfirm.trim() !== deleteTarget.name}>{busy === "delete" ? "Menghapus…" : "Hapus workspace"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={createOpen}>
  <Dialog.Content escapeKeydownBehavior={busy === "create" ? "ignore" : "close"} interactOutsideBehavior={busy === "create" ? "ignore" : "close"}>
    <form class="grid gap-4" onsubmit={submitCreate}>
      <Dialog.Header><Dialog.Title>Buat workspace</Dialog.Title></Dialog.Header>
      {#if createError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{createError}</Alert.Description></Alert.Root>{/if}
      <div class="grid gap-2">
        <Label for="ws-name">Nama media</Label>
        <Input id="ws-name" bind:value={createName} maxlength={100} required placeholder="Kabar Kota" aria-invalid={Boolean(createFields.name)} />
        {#if createFields.name}<p class="text-destructive text-xs">{createFields.name}</p>{/if}
      </div>
      <div class="grid gap-2">
        <Label for="ws-slug">Slug (opsional)</Label>
        <Input id="ws-slug" class="font-mono" bind:value={createSlug} maxlength={64} placeholder="kabar-kota" aria-invalid={Boolean(createFields.slug)} />
        {#if createFields.slug}<p class="text-destructive text-xs">{createFields.slug}</p>{/if}
        <p class="text-muted-foreground text-xs">Semua template aktif dengan default bawaan. Atur default dan brand kit dari dalam workspace.</p>
      </div>
      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={busy === "create"} onclick={() => (createOpen = false)}>Batal</Button>
        <Button type="submit" disabled={busy === "create"}>{busy === "create" ? "Membuat…" : "Buat workspace"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
