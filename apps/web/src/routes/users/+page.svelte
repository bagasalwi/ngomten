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
      if (!response.ok) throw new Error(payload.error || "Unable to load users.");
      users = payload.users || [];
      page = payload.page;
      limit = payload.limit;
      total = payload.total;
    } catch (error) {
      listError = error instanceof Error ? error.message : "Unable to load users.";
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
        formError = payload.error || "Unable to save the user.";
        return;
      }

      statusMessage = dialogMode === "create"
        ? "Created " + payload.user.name + ". Share the credentials privately."
        : "Saved changes for " + payload.user.name + ".";
      userDialog.close();
      if (payload.sessionRevoked) {
        window.location.href = "/login";
        return;
      }
      await loadUsers(dialogMode === "create" ? 1 : page);
    } catch (error) {
      formError = error instanceof Error ? error.message : "Unable to save the user.";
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
        deleteError = payload.error || "Unable to delete the user.";
        return;
      }
      statusMessage = "Deleted " + deletingUser.name + ". Historical content was preserved.";
      deleteDialog.close();
      const nextPage = users.length === 1 && page > 1 ? page - 1 : page;
      await loadUsers(nextPage);
    } catch (error) {
      deleteError = error instanceof Error ? error.message : "Unable to delete the user.";
    } finally {
      deletePending = false;
    }
  }
</script>

<svelte:head>
  <title>Users · Mokusocial</title>
</svelte:head>

<div class="page-header mb-3">
  <div class="row align-items-center g-3">
    <div class="col">
      <div class="page-pretitle">Administration</div>
      <h1 class="page-title">Users</h1>
      <p class="text-secondary mb-0">Create editor accounts, update login details, reset passwords, and remove editor access. Add accounts to a workspace on <a href="/workspaces">Workspaces</a>.</p>
    </div>
    <div class="col-12 col-sm-auto"><button class="btn btn-primary w-100" type="button" on:click={openCreate}>Add user</button></div>
  </div>
</div>

{#if statusMessage}
  <div class="alert alert-success" role="status">{statusMessage}</div>
{/if}

{#if listError}
  <div class="alert alert-danger d-flex align-items-center justify-content-between gap-3" role="alert">
    <span>{listError}</span>
    <button class="btn btn-sm btn-outline-danger" type="button" on:click={() => loadUsers(page)}>Try again</button>
  </div>
{/if}

<section class="card" aria-labelledby="user-list-heading" aria-busy={listLoading}>
  <div class="card-header">
    <div>
      <h2 id="user-list-heading" class="card-title mb-0">Workspace accounts</h2>
      <div class="text-secondary small">{total} {total === 1 ? "account" : "accounts"}</div>
    </div>
    {#if listLoading}<div class="card-actions text-secondary small" role="status"><span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Loading users...</div>{/if}
  </div>

  {#if !listLoading && users.length === 0 && !listError}
    <div class="empty">
      <p class="empty-title">No workspace accounts</p>
      <p class="empty-subtitle text-secondary">Create an editor account to give someone access to the shared workspace.</p>
      <div class="empty-action"><button class="btn btn-primary" type="button" on:click={openCreate}>Add the first user</button></div>
    </div>
  {:else if users.length > 0}
    <div class="table-responsive d-none d-md-block">
      <table class="table table-vcenter card-table">
        <thead>
          <tr><th>Name</th><th>Login</th><th>Role</th><th>Workspace</th><th>Created</th><th class="text-end">Actions</th></tr>
        </thead>
        <tbody>
          {#each users as user (user.id)}
            <tr>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <span class="avatar avatar-sm">{(user.name || user.email).slice(0, 2).toUpperCase()}</span>
                  <div><div class="fw-bold">{user.name}</div>{#if user.id === currentUserId}<div class="text-secondary small">Signed in</div>{/if}</div>
                </div>
              </td>
              <td><div>@{user.username}</div><div class="text-secondary small">{user.email}</div></td>
              <td><span class="badge bg-secondary-lt text-capitalize">{user.role === "admin" ? "App Admin" : user.role}</span></td>
              <td>
                {#if user.memberships?.length}
                  <div class="d-flex flex-wrap gap-1">{#each user.memberships as membership (membership.workspaceId)}<span class="badge bg-secondary-lt">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</span>{/each}</div>
                {:else}<span class="text-secondary small">{user.role === "admin" ? "Semua workspace" : "Belum ada"}</span>{/if}
              </td>
              <td class="text-secondary">{formatDate(user.createdAt)}</td>
              <td class="text-end">
                <div class="btn-list flex-nowrap justify-content-end">
                  <button class="btn btn-sm btn-outline-secondary" type="button" aria-label={`Edit ${user.name}`} on:click={(event) => openEdit(user, event)}>Edit</button>
                  {#if user.role === "editor" && user.id !== currentUserId}
                    <button class="btn btn-sm btn-outline-danger" type="button" aria-label={`Delete ${user.name}`} on:click={(event) => openDelete(user, event)}>Delete</button>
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
          <div class="d-flex align-items-start justify-content-between gap-3">
            <div class="min-w-0">
              <h3 class="h4 mb-1">{user.name}</h3>
              <div>@{user.username}</div>
              <div class="text-secondary small text-break">{user.email}</div>
            </div>
            <span class="badge bg-secondary-lt text-capitalize flex-shrink-0">{user.role === "admin" ? "App Admin" : user.role}</span>
          </div>
          <div class="d-flex flex-wrap gap-1 mt-2">
            {#each user.memberships || [] as membership (membership.workspaceId)}<span class="badge bg-secondary-lt">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</span>{:else}<span class="text-secondary small">{user.role === "admin" ? "Semua workspace" : "Belum ada workspace"}</span>{/each}
          </div>
          <div class="d-flex align-items-center justify-content-between text-secondary small mt-2">
            <span>{formatDate(user.createdAt)}</span>{#if user.id === currentUserId}<span>Signed in</span>{/if}
          </div>
          <div class="row g-2 mt-1">
            <div class="col-6"><button class="btn btn-outline-secondary w-100" type="button" on:click={(event) => openEdit(user, event)}>Edit user</button></div>
            <div class="col-6">
              {#if user.role === "editor" && user.id !== currentUserId}
                <button class="btn btn-outline-danger w-100" type="button" on:click={(event) => openDelete(user, event)}>Delete user</button>
              {:else}
                <span class="btn btn-ghost-secondary w-100 disabled">Protected account</span>
              {/if}
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}

  {#if totalPages > 1}
    <div class="card-footer d-flex align-items-center justify-content-between gap-3" aria-label="User list pages">
      <button class="btn btn-outline-secondary" type="button" disabled={page <= 1 || listLoading} on:click={() => loadUsers(page - 1)}>Previous</button>
      <span class="text-secondary">Page {page} of {totalPages}</span>
      <button class="btn btn-outline-secondary" type="button" disabled={page >= totalPages || listLoading} on:click={() => loadUsers(page + 1)}>Next</button>
    </div>
  {/if}
</section>

<dialog bind:this={userDialog} class="app-dialog app-dialog--lg" aria-labelledby="user-dialog-title" on:close={restoreDialogFocus} on:cancel={(event) => { event.preventDefault(); closeUserDialog(); }} on:click={(event) => { if (event.target === userDialog) closeUserDialog(); }}>
  <form class="modal-content" on:submit|preventDefault={submitUser}>
    <div class="modal-header">
      <div>
        <h2 id="user-dialog-title" class="modal-title">{dialogMode === "create" ? "Create editor account" : "Edit user"}</h2>
        <div class="text-secondary small">{dialogMode === "create" ? "Add login access to the shared workspace." : "Update profile details or set a new password."}</div>
      </div>
      <button class="btn-close" type="button" aria-label="Close user form" on:click={closeUserDialog}></button>
    </div>
    <div class="modal-body">
      {#if formError}<div class="alert alert-danger" role="alert">{formError}</div>{/if}
      <div class="row g-3">
        <div class="col-sm-6">
          <label class="form-label" for="user-name">Name</label>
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

      <fieldset class="mt-4 pt-3 border-top">
        <legend class="form-label fw-bold">{dialogMode === "create" ? "Account password" : "New password (optional)"}</legend>
        <p class="form-hint mb-3">{dialogMode === "create" ? "Use 12 to 128 characters." : "Leave both fields empty to keep the current password. Setting a new password signs the user out everywhere."}</p>
        <div class="row g-3">
          <div class="col-sm-6">
            <label class="form-label" for="user-password">{dialogMode === "create" ? "Password" : "New password"}</label>
            <input id="user-password" class="form-control" class:is-invalid={Boolean(fieldErrors.password)} bind:value={form.password} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create"} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "user-password-error" : undefined} />
            {#if fieldErrors.password}<div id="user-password-error" class="invalid-feedback d-block">{fieldErrors.password}</div>{/if}
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="user-confirm-password">Confirm password</label>
            <input id="user-confirm-password" class="form-control" class:is-invalid={Boolean(fieldErrors.confirmPassword)} bind:value={form.confirmPassword} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create" || Boolean(form.password)} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.confirmPassword)} aria-describedby={fieldErrors.confirmPassword ? "user-confirm-password-error" : undefined} />
            {#if fieldErrors.confirmPassword}<div id="user-confirm-password-error" class="invalid-feedback d-block">{fieldErrors.confirmPassword}</div>{/if}
          </div>
        </div>
        <button class="btn btn-outline-secondary btn-sm mt-3" type="button" aria-pressed={showPassword} class:active={showPassword} on:click={() => (showPassword = !showPassword)}>{showPassword ? "Hide passwords" : "Show passwords"}</button>
      </fieldset>
    </div>
    <div class="modal-footer">
      <button class="btn btn-link link-secondary" type="button" disabled={formPending} on:click={closeUserDialog}>Cancel</button>
      <button class="btn btn-primary ms-auto" type="submit" disabled={formPending}>{formPending ? "Saving user..." : dialogMode === "create" ? "Create editor account" : "Save changes"}</button>
    </div>
  </form>
</dialog>

<dialog bind:this={deleteDialog} class="app-dialog" aria-labelledby="delete-dialog-title" on:close={restoreDialogFocus} on:cancel={(event) => { event.preventDefault(); closeDeleteDialog(); }} on:click={(event) => { if (event.target === deleteDialog) closeDeleteDialog(); }}>
  <div class="modal-content">
    <div class="modal-status bg-danger"></div>
    <div class="modal-body text-center py-4">
      <Icon name="alert-triangle" size={48} class="text-danger mb-2" />
      <h2 id="delete-dialog-title" class="modal-title">Delete {deletingUser?.name}?</h2>
      <p class="text-secondary">This permanently removes login access for <strong class="text-break">{deletingUser?.email}</strong>. Historical content and attribution records remain available.</p>
      {#if deleteError}<div class="alert alert-danger text-start" role="alert">{deleteError}</div>{/if}
    </div>
    <div class="modal-footer">
      <div class="row g-2 w-100">
        <div class="col"><button bind:this={deleteCancelButton} class="btn btn-outline-secondary w-100" type="button" disabled={deletePending} on:click={closeDeleteDialog}>Cancel</button></div>
        <div class="col"><button class="btn btn-danger w-100" type="button" disabled={deletePending} on:click={deleteUser}>{deletePending ? "Deleting user..." : "Delete user"}</button></div>
      </div>
    </div>
  </div>
</dialog>

<style>
  .min-w-0 { min-width: 0; }
</style>
