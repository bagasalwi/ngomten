<script lang="ts">
  import { tick } from "svelte";
  import Icon from "$lib/components/Icon.svelte";

  export let data;

  type User = {
    id: string;
    name: string;
    username: string | null;
    email: string;
    role: string;
    createdAt: string | Date;
    memberships?: Array<{ workspaceId: string; workspaceName: string; role: "admin" | "creator" }>;
  };

  const ROLE_LABEL: Record<string, string> = { admin: "Admin", creator: "Creator" };

  type UserForm = {
    name: string;
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
  };

  let users: User[] = data.users || [];
  let page = data.page || 1;
  let limit = data.limit || 25;
  let total = data.total || users.length;
  let listLoading = false;
  let listError = "";
  let statusMessage = "";

  let userDialog: HTMLDialogElement;
  let deleteDialog: HTMLDialogElement;
  let dialogTrigger: HTMLElement | null = null;
  let firstInput: HTMLInputElement;
  let deleteCancelButton: HTMLButtonElement;
  let dialogMode: "create" | "edit" = "create";
  let editingUser: User | null = null;
  let deletingUser: User | null = null;
  let formPending = false;
  let deletePending = false;
  let formError = "";
  let deleteError = "";
  let fieldErrors: Record<string, string> = {};
  let showPassword = false;
  let form: UserForm = emptyForm();

  $: totalPages = Math.max(1, Math.ceil(total / limit));
  $: currentUserId = data.user?.id || "";

  function emptyForm(): UserForm {
    return { name: "", username: "", email: "", password: "", confirmPassword: "" };
  }

  function formatDate(value: string | Date): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Just now";
    return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
  }

  async function loadUsers(nextPage = page) {
    listLoading = true;
    listError = "";
    try {
      const response = await fetch("/api/users?page=" + nextPage + "&limit=" + limit, { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Gagal memuat pengguna.");
      users = payload.users || [];
      page = payload.page;
      limit = payload.limit;
      total = payload.total;
    } catch (error) {
      listError = error instanceof Error ? error.message : "Gagal memuat pengguna.";
    } finally {
      listLoading = false;
    }
  }

  async function openCreate(event: MouseEvent) {
    dialogTrigger = event.currentTarget as HTMLElement;
    dialogMode = "create";
    editingUser = null;
    form = emptyForm();
    fieldErrors = {};
    formError = "";
    showPassword = false;
    userDialog.showModal();
    await tick();
    firstInput?.focus();
  }

  async function openEdit(user: User, event: MouseEvent) {
    dialogTrigger = event.currentTarget as HTMLElement;
    dialogMode = "edit";
    editingUser = user;
    form = { name: user.name, username: user.username || "", email: user.email, password: "", confirmPassword: "" };
    fieldErrors = {};
    formError = "";
    showPassword = false;
    userDialog.showModal();
    await tick();
    firstInput?.focus();
  }

  function closeUserDialog() {
    if (formPending) return;
    userDialog.close();
  }

  function restoreDialogFocus() {
    window.setTimeout(() => dialogTrigger?.focus(), 0);
  }

  async function submitUser() {
    formPending = true;
    formError = "";
    fieldErrors = {};
    const endpoint = dialogMode === "create" ? "/api/users" : "/api/users/" + editingUser?.id;
    try {
      const response = await fetch(endpoint, {
        method: dialogMode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        fieldErrors = payload.fields || {};
        formError = payload.error || "Gagal menyimpan pengguna.";
        return;
      }

      statusMessage = dialogMode === "create"
        ? "Akun " + payload.user.name + " dibuat. Bagikan data loginnya secara pribadi."
        : "Perubahan untuk " + payload.user.name + " disimpan.";
      userDialog.close();
      if (payload.sessionRevoked) {
        window.location.href = "/login";
        return;
      }
      await loadUsers(dialogMode === "create" ? 1 : page);
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gagal menyimpan pengguna.";
    } finally {
      formPending = false;
    }
  }

  async function openDelete(user: User, event: MouseEvent) {
    dialogTrigger = event.currentTarget as HTMLElement;
    deletingUser = user;
    deleteError = "";
    deleteDialog.showModal();
    await tick();
    deleteCancelButton?.focus();
  }

  function closeDeleteDialog() {
    if (deletePending) return;
    deleteDialog.close();
  }

  async function deleteUser() {
    if (!deletingUser) return;
    deletePending = true;
    deleteError = "";
    try {
      const response = await fetch("/api/users/" + deletingUser.id, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        deleteError = payload.error || "Gagal menghapus pengguna.";
        return;
      }
      statusMessage = deletingUser.name + " dihapus. Konten lamanya tetap tersimpan.";
      deleteDialog.close();
      const nextPage = users.length === 1 && page > 1 ? page - 1 : page;
      await loadUsers(nextPage);
    } catch (error) {
      deleteError = error instanceof Error ? error.message : "Gagal menghapus pengguna.";
    } finally {
      deletePending = false;
    }
  }
</script>

<svelte:head>
  <title>Pengguna · Mokusocial</title>
</svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-center g-3">
    <div class="col">
      <div class="page-pretitle">Admin aplikasi</div>
      <h1 class="page-title">Pengguna</h1>
      <p class="text-muted-foreground mb-0">Buat akun, ubah data login, reset password, dan hapus akses. Masukkan akun ke workspace di halaman <a href="/workspaces">Workspace</a>.</p>
    </div>
    <div class="col-12 col-sm-auto"><button class="btn btn-primary w-full" type="button" on:click={openCreate}>Tambah pengguna</button></div>
  </div>
</div>

{#if statusMessage}
  <div class="alert alert-success" role="status">{statusMessage}</div>
{/if}

{#if listError}
  <div class="alert alert-danger d-flex align-items-center justify-content-between gap-4" role="alert">
    <span>{listError}</span>
    <button class="btn btn-sm btn-outline-danger" type="button" on:click={() => loadUsers(page)}>Coba lagi</button>
  </div>
{/if}

<section class="card" aria-labelledby="user-list-heading" aria-busy={listLoading}>
  <div class="card-header">
    <div>
      <h2 id="user-list-heading" class="card-title mb-0">Akun</h2>
      <div class="text-muted-foreground small">{total} {total === 1 ? "account" : "accounts"}</div>
    </div>
    {#if listLoading}<div class="card-actions text-muted-foreground small" role="status"><span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat pengguna...</div>{/if}
  </div>

  {#if !listLoading && users.length === 0 && !listError}
    <div class="empty">
      <p class="empty-title">Belum ada akun</p>
      <p class="empty-subtitle text-muted-foreground">Buat akun supaya anggota tim bisa masuk.</p>
      <div class="empty-action"><button class="btn btn-primary" type="button" on:click={openCreate}>Tambah pengguna pertama</button></div>
    </div>
  {:else if users.length > 0}
    <div class="table-responsive d-none d-md-block">
      <table class="table table-vcenter card-table">
        <thead>
          <tr><th>Nama</th><th>Login</th><th>Peran</th><th>Workspace</th><th>Dibuat</th><th class="text-end">Aksi</th></tr>
        </thead>
        <tbody>
          {#each users as user (user.id)}
            <tr>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <span class="avatar avatar-sm">{(user.name || user.email).slice(0, 2).toUpperCase()}</span>
                  <div><div class="fw-bold">{user.name}</div>{#if user.id === currentUserId}<div class="text-muted-foreground small">Sedang masuk</div>{/if}</div>
                </div>
              </td>
              <td><div>@{user.username}</div><div class="text-muted-foreground small">{user.email}</div></td>
              <td><span class="badge bg-secondary-lt text-capitalize">{user.role === "admin" ? "App Admin" : user.role}</span></td>
              <td>
                {#if user.memberships?.length}
                  <div class="d-flex flex-wrap gap-1">{#each user.memberships as membership (membership.workspaceId)}<span class="badge bg-secondary-lt">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</span>{/each}</div>
                {:else}<span class="text-muted-foreground small">{user.role === "admin" ? "Semua workspace" : "Belum ada"}</span>{/if}
              </td>
              <td class="text-muted-foreground">{formatDate(user.createdAt)}</td>
              <td class="text-end">
                <div class="btn-list flex-nowrap justify-content-end">
                  <button class="btn btn-sm btn-outline-secondary" type="button" aria-label={`Ubah ${user.name}`} on:click={(event) => openEdit(user, event)}>Ubah</button>
                  {#if user.role === "editor" && user.id !== currentUserId}
                    <button class="btn btn-sm btn-outline-danger" type="button" aria-label={`Hapus ${user.name}`} on:click={(event) => openDelete(user, event)}>Hapus</button>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="list-group list-group-flush d-md-none">
      {#each users as user (user.id)}
        <article class="list-group-item">
          <div class="d-flex align-items-start justify-content-between gap-4">
            <div class="min-w-0">
              <h3 class="h4 mb-1">{user.name}</h3>
              <div>@{user.username}</div>
              <div class="text-muted-foreground small text-break">{user.email}</div>
            </div>
            <span class="badge bg-secondary-lt text-capitalize flex-shrink-0">{user.role === "admin" ? "App Admin" : user.role}</span>
          </div>
          <div class="d-flex flex-wrap gap-1 mt-2">
            {#each user.memberships || [] as membership (membership.workspaceId)}<span class="badge bg-secondary-lt">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</span>{:else}<span class="text-muted-foreground small">{user.role === "admin" ? "Semua workspace" : "Belum ada workspace"}</span>{/each}
          </div>
          <div class="d-flex align-items-center justify-content-between text-muted-foreground small mt-2">
            <span>{formatDate(user.createdAt)}</span>{#if user.id === currentUserId}<span>Sedang masuk</span>{/if}
          </div>
          <div class="row g-2 mt-1">
            <div class="col-6"><button class="btn btn-outline-secondary w-full" type="button" on:click={(event) => openEdit(user, event)}>Ubah pengguna</button></div>
            <div class="col-6">
              {#if user.role === "editor" && user.id !== currentUserId}
                <button class="btn btn-outline-danger w-full" type="button" on:click={(event) => openDelete(user, event)}>Hapus pengguna</button>
              {:else}
                <span class="btn btn-ghost-secondary w-full disabled">Akun terlindungi</span>
              {/if}
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}

  {#if totalPages > 1}
    <div class="card-footer d-flex align-items-center justify-content-between gap-4" aria-label="Halaman daftar pengguna">
      <button class="btn btn-outline-secondary" type="button" disabled={page <= 1 || listLoading} on:click={() => loadUsers(page - 1)}>Sebelumnya</button>
      <span class="text-muted-foreground">Page {page} of {totalPages}</span>
      <button class="btn btn-outline-secondary" type="button" disabled={page >= totalPages || listLoading} on:click={() => loadUsers(page + 1)}>Berikutnya</button>
    </div>
  {/if}
</section>

<dialog bind:this={userDialog} class="app-dialog app-dialog--lg" aria-labelledby="user-dialog-title" on:close={restoreDialogFocus} on:cancel={(event) => { event.preventDefault(); closeUserDialog(); }} on:click={(event) => { if (event.target === userDialog) closeUserDialog(); }}>
  <form class="modal-content" on:submit|preventDefault={submitUser}>
    <div class="modal-header">
      <div>
        <h2 id="user-dialog-title" class="modal-title">{dialogMode === "create" ? "Buat akun" : "Ubah pengguna"}</h2>
        <div class="text-muted-foreground small">{dialogMode === "create" ? "Beri akses login untuk anggota tim." : "Ubah data profil atau atur password baru."}</div>
      </div>
      <button class="btn-close" type="button" aria-label="Tutup formulir pengguna" on:click={closeUserDialog}></button>
    </div>
    <div class="modal-body">
      {#if formError}<div class="alert alert-danger" role="alert">{formError}</div>{/if}
      <div class="row g-3">
        <div class="col-sm-6">
          <label class="form-label" for="user-name">Nama</label>
          <input bind:this={firstInput} id="user-name" class="form-control" class:is-invalid={Boolean(fieldErrors.name)} bind:value={form.name} maxlength="255" required autocomplete="name" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "user-name-error" : undefined} />
          {#if fieldErrors.name}<div id="user-name-error" class="invalid-feedback d-block">{fieldErrors.name}</div>{/if}
        </div>
        <div class="col-sm-6">
          <label class="form-label" for="user-username">Username</label>
          <input id="user-username" class="form-control" class:is-invalid={Boolean(fieldErrors.username)} bind:value={form.username} required minlength="3" maxlength="64" pattern={"[A-Za-z0-9_\\-]{3,64}"} autocomplete="username" aria-invalid={Boolean(fieldErrors.username)} aria-describedby={fieldErrors.username ? "user-username-error" : undefined} />
          {#if fieldErrors.username}<div id="user-username-error" class="invalid-feedback d-block">{fieldErrors.username}</div>{/if}
        </div>
        <div class="col-12">
          <label class="form-label" for="user-email">Email</label>
          <input id="user-email" class="form-control" class:is-invalid={Boolean(fieldErrors.email)} bind:value={form.email} type="email" maxlength="255" required autocomplete="email" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "user-email-error" : undefined} />
          {#if fieldErrors.email}<div id="user-email-error" class="invalid-feedback d-block">{fieldErrors.email}</div>{/if}
        </div>
      </div>

      <fieldset class="mt-6 pt-4 border-top">
        <legend class="form-label fw-bold">{dialogMode === "create" ? "Password akun" : "Password baru (opsional)"}</legend>
        <p class="form-hint mb-4">{dialogMode === "create" ? "Gunakan 12 sampai 128 karakter." : "Kosongkan keduanya untuk tetap memakai password lama. Password baru membuat pengguna keluar dari semua perangkat."}</p>
        <div class="row g-3">
          <div class="col-sm-6">
            <label class="form-label" for="user-password">{dialogMode === "create" ? "Password" : "Password baru"}</label>
            <input id="user-password" class="form-control" class:is-invalid={Boolean(fieldErrors.password)} bind:value={form.password} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create"} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "user-password-error" : undefined} />
            {#if fieldErrors.password}<div id="user-password-error" class="invalid-feedback d-block">{fieldErrors.password}</div>{/if}
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="user-confirm-password">Ulangi password</label>
            <input id="user-confirm-password" class="form-control" class:is-invalid={Boolean(fieldErrors.confirmPassword)} bind:value={form.confirmPassword} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create" || Boolean(form.password)} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.confirmPassword)} aria-describedby={fieldErrors.confirmPassword ? "user-confirm-password-error" : undefined} />
            {#if fieldErrors.confirmPassword}<div id="user-confirm-password-error" class="invalid-feedback d-block">{fieldErrors.confirmPassword}</div>{/if}
          </div>
        </div>
        <button class="btn btn-outline-secondary btn-sm mt-4" type="button" aria-pressed={showPassword} class:active={showPassword} on:click={() => (showPassword = !showPassword)}>{showPassword ? "Sembunyikan password" : "Tampilkan password"}</button>
      </fieldset>
    </div>
    <div class="modal-footer">
      <button class="btn btn-link link-secondary" type="button" disabled={formPending} on:click={closeUserDialog}>Batal</button>
      <button class="btn btn-primary ms-auto" type="submit" disabled={formPending}>{formPending ? "Menyimpan..." : dialogMode === "create" ? "Buat akun" : "Simpan perubahan"}</button>
    </div>
  </form>
</dialog>

<dialog bind:this={deleteDialog} class="app-dialog" aria-labelledby="delete-dialog-title" on:close={restoreDialogFocus} on:cancel={(event) => { event.preventDefault(); closeDeleteDialog(); }} on:click={(event) => { if (event.target === deleteDialog) closeDeleteDialog(); }}>
  <div class="modal-content">
    <div class="modal-status bg-danger"></div>
    <div class="modal-body text-center py-6">
      <Icon name="alert-triangle" size={48} class="text-danger mb-2" />
      <h2 id="delete-dialog-title" class="modal-title">Hapus {deletingUser?.name}?</h2>
      <p class="text-muted-foreground">Akses login untuk <strong class="text-break">{deletingUser?.email}</strong> dihapus permanen. Konten dan riwayat lamanya tetap tersimpan.</p>
      {#if deleteError}<div class="alert alert-danger text-start" role="alert">{deleteError}</div>{/if}
    </div>
    <div class="modal-footer">
      <div class="row g-2 w-full">
        <div class="col"><button bind:this={deleteCancelButton} class="btn btn-outline-secondary w-full" type="button" disabled={deletePending} on:click={closeDeleteDialog}>Batal</button></div>
        <div class="col"><button class="btn btn-danger w-full" type="button" disabled={deletePending} on:click={deleteUser}>{deletePending ? "Menghapus..." : "Hapus pengguna"}</button></div>
      </div>
    </div>
  </div>
</dialog>

<style>
  .min-w-0 { min-width: 0; }
</style>
