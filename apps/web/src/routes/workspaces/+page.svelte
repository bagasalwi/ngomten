<script lang="ts">
  import { tick } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import Icon from "$lib/components/Icon.svelte";

  export let data;

  type Role = "admin" | "creator";
  type Member = { userId: string; name: string; username: string | null; email: string; appRole: string; role: Role };
  type Workspace = { id: string; name: string; slug: string; contentCount: number; members: Member[] };
  type UserOption = { id: string; name: string; username: string | null; role: string };

  const ROLE_LABEL: Record<Role, string> = { admin: "Admin", creator: "Creator" };
  const ROLE_HINT: Record<Role, string> = {
    admin: "Mengatur default template, brand kit, caption profile, sumber otomatis dan akun publikasi.",
    creator: "Membuat, mengedit, merender dan mengunduh konten.",
  };

  $: workspaces = (data.workspaces || []) as Workspace[];
  $: users = (data.users || []) as UserOption[];

  let notice: { tone: "success" | "error"; text: string } | null = null;
  let busy = "";
  /** Per-workspace "add member" selections. */
  let addUser: Record<string, string> = {};
  let addRole: Record<string, Role> = {};
  /** Workspace being renamed and its draft name. */
  let renamingId = "";
  let renameDraft = "";
  let renameInput: HTMLInputElement;

  let deleteDialog: HTMLDialogElement;
  let deleteTarget: Workspace | null = null;
  let deleteConfirm = "";
  let deleteError = "";
  let deleteInput: HTMLInputElement;

  let createDialog: HTMLDialogElement;
  let createName = "";
  let createSlug = "";
  let createError = "";
  let createFields: Record<string, string> = {};
  let createInput: HTMLInputElement;

  function candidates(workspace: Workspace): UserOption[] {
    const members = new Set(workspace.members.map((member) => member.userId));
    return users.filter((user) => !members.has(user.id));
  }

  async function call(key: string, url: string, method: string, body?: unknown): Promise<any | null> {
    busy = key;
    notice = null;
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        notice = { tone: "error", text: payload.message && payload.error !== payload.message ? payload.message : payload.error || "Permintaan gagal." };
        return null;
      }
      await invalidateAll();
      return payload;
    } catch (error) {
      notice = { tone: "error", text: error instanceof Error ? error.message : "Permintaan gagal." };
      return null;
    } finally {
      busy = "";
    }
  }

  async function addMember(workspace: Workspace) {
    const userId = addUser[workspace.id];
    const role = addRole[workspace.id] || "creator";
    if (!userId) return;
    const user = users.find((item) => item.id === userId);
    if (await call(`add:${workspace.id}`, `/api/workspaces/${workspace.id}/members`, "POST", { userId, role })) {
      addUser = { ...addUser, [workspace.id]: "" };
      notice = { tone: "success", text: `${user?.name || "Pengguna"} ditambahkan ke ${workspace.name} sebagai ${ROLE_LABEL[role]}.` };
    }
  }

  async function changeRole(workspace: Workspace, member: Member, role: Role) {
    if (role === member.role) return;
    if (await call(`role:${workspace.id}:${member.userId}`, `/api/workspaces/${workspace.id}/members/${member.userId}`, "PATCH", { role })) {
      notice = { tone: "success", text: `${member.name} sekarang ${ROLE_LABEL[role]} di ${workspace.name}.` };
    }
  }

  async function removeMember(workspace: Workspace, member: Member) {
    if (!window.confirm(`Keluarkan ${member.name} dari ${workspace.name}? Konten yang sudah dibuat tetap ada.`)) return;
    if (await call(`remove:${workspace.id}:${member.userId}`, `/api/workspaces/${workspace.id}/members/${member.userId}`, "DELETE")) {
      notice = { tone: "success", text: `${member.name} dikeluarkan dari ${workspace.name}.` };
    }
  }

  async function startRename(workspace: Workspace) {
    renamingId = workspace.id;
    renameDraft = workspace.name;
    await tick();
    renameInput?.focus();
  }

  async function saveRename(workspace: Workspace) {
    if (await call(`rename:${workspace.id}`, `/api/workspaces/${workspace.id}`, "PATCH", { name: renameDraft })) {
      notice = { tone: "success", text: `Workspace diganti nama menjadi ${renameDraft.trim()}.` };
      renamingId = "";
    }
  }

  async function openDelete(workspace: Workspace) {
    deleteTarget = workspace;
    deleteConfirm = "";
    deleteError = "";
    deleteDialog.showModal();
    await tick();
    deleteInput?.focus();
  }

  async function submitDelete() {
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
      deleteDialog.close();
      notice = { tone: "success", text: `Workspace ${payload.deleted.name} dihapus beserta ${payload.deleted.contents} konten.` };
      await invalidateAll();
    } finally {
      busy = "";
    }
  }

  async function openCreate() {
    createName = "";
    createSlug = "";
    createError = "";
    createFields = {};
    createDialog.showModal();
    await tick();
    createInput?.focus();
  }

  async function submitCreate() {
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
      createDialog.close();
      notice = { tone: "success", text: `Workspace ${payload.workspace.name} dibuat. Tambahkan anggotanya di bawah.` };
      await invalidateAll();
    } finally {
      busy = "";
    }
  }
</script>

<svelte:head><title>Workspace · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-center g-3">
    <div class="col">
      <div class="page-pretitle">Administration</div>
      <h1 class="page-title">Workspace</h1>
      <p class="text-muted-foreground mb-0">Setiap media punya workspace sendiri. Tambahkan akun yang sudah ada sebagai admin atau creator.</p>
    </div>
    <div class="col-12 col-sm-auto"><button class="btn btn-primary w-full" type="button" on:click={openCreate}><Icon name="plus" size={16} class="me-1" />Buat workspace</button></div>
  </div>
</div>

{#if notice}
  <div class="alert alert-dismissible {notice.tone === 'success' ? 'alert-success' : 'alert-danger'}" role={notice.tone === "success" ? "status" : "alert"}>
    {notice.text}
    <button type="button" class="btn-close" aria-label="Tutup pesan" on:click={() => (notice = null)}></button>
  </div>
{/if}

{#if workspaces.length === 0}
  <div class="card">
    <div class="empty">
      <div class="empty-icon"><Icon name="workspace" size={32} /></div>
      <p class="empty-title">Belum ada workspace</p>
      <p class="empty-subtitle text-muted-foreground">Buat workspace pertama untuk media Anda.</p>
      <div class="empty-action"><button class="btn btn-outline-secondary" type="button" on:click={openCreate}>Buat workspace</button></div>
    </div>
  </div>
{/if}

<div class="vstack gap-4">
  {#each workspaces as workspace (workspace.id)}
    <section class="card" aria-labelledby={`ws-${workspace.id}`} data-workspace={workspace.slug}>
      <div class="card-header flex-wrap gap-2">
        {#if renamingId === workspace.id}
          <form class="d-flex flex-wrap gap-2 align-items-center flex-grow-1" on:submit|preventDefault={() => saveRename(workspace)}>
            <label class="visually-hidden" for={`rename-${workspace.id}`}>Nama workspace</label>
            <input bind:this={renameInput} id={`rename-${workspace.id}`} class="form-control workspace-name-input" bind:value={renameDraft} maxlength="100" required />
            <button class="btn btn-outline-secondary" type="submit" disabled={busy === `rename:${workspace.id}`}>Simpan</button>
            <button class="btn btn-link link-secondary" type="button" on:click={() => (renamingId = "")}>Batal</button>
          </form>
        {:else}
          <div class="flex-grow-1">
            <h2 id={`ws-${workspace.id}`} class="card-title mb-0 d-flex align-items-center gap-2"><Icon name="workspace" size={18} />{workspace.name}</h2>
            <div class="text-muted-foreground small"><span class="font-monospace">{workspace.slug}</span> · {workspace.members.length} anggota</div>
          </div>
          <button class="btn btn-ghost-secondary" type="button" on:click={() => startRename(workspace)}><Icon name="edit" size={16} class="me-1" />Ganti nama</button>
          {#if workspaces.length > 1}
            <button class="btn btn-ghost-secondary workspace-delete" type="button" on:click={() => openDelete(workspace)}><Icon name="trash" size={16} class="me-1" />Hapus</button>
          {/if}
        {/if}
      </div>

      {#if workspace.members.length}
        <div class="list-group list-group-flush">
          {#each workspace.members as member (member.userId)}
            <div class="list-group-item">
              <div class="row g-2 align-items-center">
                <div class="col-12 col-md">
                  <div class="fw-bold">{member.name}{#if member.appRole === "admin"}<span class="badge bg-secondary-lt ms-2">App Admin</span>{/if}</div>
                  <div class="text-muted-foreground small">@{member.username} · {member.email}</div>
                </div>
                <div class="col col-md-auto">
                  <label class="visually-hidden" for={`role-${workspace.id}-${member.userId}`}>Peran {member.name}</label>
                  <select id={`role-${workspace.id}-${member.userId}`} class="form-select" value={member.role} disabled={busy === `role:${workspace.id}:${member.userId}`}
                    on:change={(event) => changeRole(workspace, member, event.currentTarget.value === "admin" ? "admin" : "creator")}>
                    <option value="admin">Admin</option>
                    <option value="creator">Creator</option>
                  </select>
                </div>
                <div class="col-auto">
                  <button class="btn btn-icon btn-ghost-secondary member-remove" type="button" aria-label={`Keluarkan ${member.name} dari ${workspace.name}`} title="Keluarkan" disabled={busy === `remove:${workspace.id}:${member.userId}`} on:click={() => removeMember(workspace, member)}><Icon name="trash" size={16} /></button>
                </div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <div class="card-body text-muted-foreground">Belum ada anggota.</div>
      {/if}

      <div class="card-footer">
        <form class="row g-2 align-items-end" on:submit|preventDefault={() => addMember(workspace)}>
          <div class="col-12 col-md">
            <label class="form-label" for={`add-user-${workspace.id}`}>Tambah akun</label>
            <select id={`add-user-${workspace.id}`} class="form-select" bind:value={addUser[workspace.id]}>
              <option value="">Pilih akun…</option>
              {#each candidates(workspace) as user (user.id)}<option value={user.id}>{user.name} (@{user.username})</option>{/each}
            </select>
          </div>
          <div class="col-7 col-md-auto">
            <label class="form-label" for={`add-role-${workspace.id}`}>Peran</label>
            <select id={`add-role-${workspace.id}`} class="form-select" bind:value={addRole[workspace.id]}>
              <option value="creator">Creator</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div class="col-5 col-md-auto">
            <button class="btn btn-outline-secondary w-full" type="submit" disabled={!addUser[workspace.id] || busy === `add:${workspace.id}`}><Icon name="plus" size={16} class="me-1" />Tambah</button>
          </div>
          <div class="col-12 form-hint mt-1">{ROLE_HINT[addRole[workspace.id] || "creator"]}</div>
        </form>
      </div>
    </section>
  {/each}
</div>

<dialog bind:this={deleteDialog} class="app-dialog" aria-labelledby="delete-ws-title" on:cancel={(event) => { if (busy === "delete") event.preventDefault(); }}>
  <form class="modal-content" on:submit|preventDefault={submitDelete}>
    <div class="modal-status bg-danger"></div>
    <div class="modal-header">
      <h2 id="delete-ws-title" class="modal-title">Hapus workspace {deleteTarget?.name ?? ""}?</h2>
      <button class="btn-close" type="button" aria-label="Tutup" disabled={busy === "delete"} on:click={() => deleteDialog.close()}></button>
    </div>
    <div class="modal-body vstack gap-4">
      {#if deleteError}<div class="alert alert-danger mb-0" role="alert">{deleteError}</div>{/if}
      {#if deleteTarget}
        <p class="mb-0">
          Semua isi workspace ini terhapus permanen: <strong>{deleteTarget.contentCount} konten</strong> beserta output, file render dan caption,
          juga brand kit, caption profile, sumber otomatis, akun publikasi dan default template.
          {deleteTarget.members.length} anggota dikeluarkan, tetapi akunnya tetap ada. Tindakan ini tidak bisa dibatalkan.
        </p>
        <div>
          <label class="form-label" for="ws-delete-confirm">Ketik <strong>{deleteTarget.name}</strong> untuk konfirmasi</label>
          <input bind:this={deleteInput} id="ws-delete-confirm" class="form-control" bind:value={deleteConfirm} autocomplete="off" required />
        </div>
      {/if}
    </div>
    <div class="modal-footer">
      <button class="btn btn-link link-secondary" type="button" disabled={busy === "delete"} on:click={() => deleteDialog.close()}>Batal</button>
      <button class="btn btn-danger ms-auto" type="submit" disabled={busy === "delete" || !deleteTarget || deleteConfirm.trim() !== deleteTarget.name}>{busy === "delete" ? "Menghapus…" : "Hapus workspace"}</button>
    </div>
  </form>
</dialog>

<dialog bind:this={createDialog} class="app-dialog" aria-labelledby="create-ws-title" on:cancel={(event) => { if (busy === "create") event.preventDefault(); }}>
  <form class="modal-content" on:submit|preventDefault={submitCreate}>
    <div class="modal-header">
      <h2 id="create-ws-title" class="modal-title">Buat workspace</h2>
      <button class="btn-close" type="button" aria-label="Tutup" on:click={() => createDialog.close()}></button>
    </div>
    <div class="modal-body vstack gap-4">
      {#if createError}<div class="alert alert-danger mb-0" role="alert">{createError}</div>{/if}
      <div>
        <label class="form-label" for="ws-name">Nama media</label>
        <input bind:this={createInput} id="ws-name" class="form-control" class:is-invalid={Boolean(createFields.name)} bind:value={createName} maxlength="100" required placeholder="Seputarotaku" />
        {#if createFields.name}<div class="invalid-feedback d-block">{createFields.name}</div>{/if}
      </div>
      <div>
        <label class="form-label" for="ws-slug">Slug (opsional)</label>
        <input id="ws-slug" class="form-control font-monospace" class:is-invalid={Boolean(createFields.slug)} bind:value={createSlug} maxlength="64" placeholder="seputarotaku" />
        {#if createFields.slug}<div class="invalid-feedback d-block">{createFields.slug}</div>{/if}
        <div class="form-hint">Semua template aktif dengan default bawaan. Atur default dan brand kit dari dalam workspace.</div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-link link-secondary" type="button" disabled={busy === "create"} on:click={() => createDialog.close()}>Batal</button>
      <button class="btn btn-primary ms-auto" type="submit" disabled={busy === "create"}>{busy === "create" ? "Membuat…" : "Buat workspace"}</button>
    </div>
  </form>
</dialog>

<style>
  .workspace-name-input { max-width: 20rem; }
  .member-remove:hover, .member-remove:focus-visible,
  .workspace-delete:hover, .workspace-delete:focus-visible { color: var(--tblr-danger); }
</style>
