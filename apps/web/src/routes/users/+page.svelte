<script lang="ts">
  import { tick } from "svelte";

  export let data;

  type User = {
    id: string;
    name: string;
    username: string | null;
    email: string;
    role: string;
    createdAt: string | Date;
  };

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

  function trapDialogFocus(event: KeyboardEvent, dialog: HTMLDialogElement) {
    if (event.key !== "Tab") return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])",
    )).filter((element) => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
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

<div class="space-y-6">
  <header class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
    <div class="min-w-0">
      <p class="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">Administration</p>
      <h1 class="mt-1 text-2xl font-black text-neutral-950 dark:text-white">Users</h1>
      <p class="mt-1 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-300">Create editor accounts, update login details, reset passwords, and remove editor access.</p>
    </div>
    <button class="btn-primary min-h-11 shrink-0 justify-center" type="button" on:click={openCreate}>Add user</button>
  </header>

  {#if statusMessage}
    <div class="rounded-lg border border-emerald-700/40 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" role="status">
      {statusMessage}
    </div>
  {/if}

  {#if listError}
    <div class="flex flex-col gap-3 rounded-lg border border-red-700/40 bg-red-50 px-4 py-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100 sm:flex-row sm:items-center sm:justify-between" role="alert">
      <span>{listError}</span>
      <button class="min-h-11 rounded-lg border border-red-800 px-3 font-semibold dark:border-red-300" type="button" on:click={() => loadUsers(page)}>Try again</button>
    </div>
  {/if}

  <section aria-labelledby="user-list-heading" aria-busy={listLoading}>
    <div class="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 id="user-list-heading" class="text-base font-bold text-neutral-950 dark:text-white">Workspace accounts</h2>
        <p class="text-sm text-neutral-600 dark:text-neutral-400">{total} {total === 1 ? "account" : "accounts"}</p>
      </div>
      {#if listLoading}<p class="text-sm text-neutral-600 dark:text-neutral-300" role="status">Loading users...</p>{/if}
    </div>

    {#if !listLoading && users.length === 0 && !listError}
      <div class="rounded-xl border border-neutral-300 bg-white px-5 py-10 text-center dark:border-white/15 dark:bg-[#121214]">
        <h3 class="font-bold text-neutral-950 dark:text-white">No workspace accounts</h3>
        <p class="mx-auto mt-1 max-w-md text-sm text-neutral-600 dark:text-neutral-300">Create an editor account to give someone access to the shared workspace.</p>
        <button class="btn-primary mt-4 min-h-11" type="button" on:click={openCreate}>Add the first user</button>
      </div>
    {:else if users.length > 0}
      <div class="hidden overflow-hidden rounded-xl border border-neutral-300 bg-white dark:border-white/15 dark:bg-[#121214] md:block">
        <table class="w-full table-fixed text-left text-sm">
          <thead class="border-b border-neutral-300 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-600 dark:border-white/15 dark:bg-white/[0.03] dark:text-neutral-300">
            <tr>
              <th class="w-[24%] p-4">Name</th>
              <th class="w-[34%] p-4">Login</th>
              <th class="w-[12%] p-4">Role</th>
              <th class="w-[14%] p-4">Created</th>
              <th class="w-[16%] p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {#each users as user}
              <tr class="border-b border-neutral-200 last:border-0 dark:border-white/10">
                <td class="p-4 align-top">
                  <div class="break-words font-semibold text-neutral-950 dark:text-white">{user.name}</div>
                  {#if user.id === currentUserId}<div class="mt-1 text-xs text-neutral-600 dark:text-neutral-300">Signed in</div>{/if}
                </td>
                <td class="p-4 align-top">
                  <div class="break-all text-neutral-800 dark:text-neutral-100">@{user.username}</div>
                  <div class="mt-1 break-all text-xs text-neutral-600 dark:text-neutral-300">{user.email}</div>
                </td>
                <td class="p-4 align-top capitalize text-neutral-800 dark:text-neutral-100">{user.role}</td>
                <td class="p-4 align-top text-neutral-600 dark:text-neutral-300">{formatDate(user.createdAt)}</td>
                <td class="p-4 align-top">
                  <div class="flex justify-end gap-2">
                    <button class="min-h-11 rounded-lg border border-neutral-400 px-3 font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-neutral-500 dark:text-neutral-100 dark:hover:bg-white/10" type="button" aria-label={`Edit ${user.name}`} on:click={(event) => openEdit(user, event)}>Edit</button>
                    {#if user.role === "editor" && user.id !== currentUserId}
                      <button class="min-h-11 rounded-lg border border-red-700 px-3 font-semibold text-red-800 hover:bg-red-50 dark:border-red-400 dark:text-red-200 dark:hover:bg-red-950/40" type="button" aria-label={`Delete ${user.name}`} on:click={(event) => openDelete(user, event)}>Delete</button>
                    {/if}
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="grid gap-3 md:hidden">
        {#each users as user}
          <article class="rounded-xl border border-neutral-300 bg-white p-4 dark:border-white/15 dark:bg-[#121214]">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h3 class="break-words font-bold text-neutral-950 dark:text-white">{user.name}</h3>
                <p class="mt-1 break-all text-sm text-neutral-700 dark:text-neutral-200">@{user.username}</p>
                <p class="mt-0.5 break-all text-sm text-neutral-600 dark:text-neutral-300">{user.email}</p>
              </div>
              <span class="shrink-0 text-xs font-semibold capitalize text-neutral-700 dark:text-neutral-200">{user.role}</span>
            </div>
            <div class="mt-3 flex items-center justify-between gap-3 border-t border-neutral-200 pt-3 text-xs text-neutral-600 dark:border-white/10 dark:text-neutral-300">
              <span>{formatDate(user.createdAt)}</span>
              {#if user.id === currentUserId}<span>Signed in</span>{/if}
            </div>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <button class="min-h-11 rounded-lg border border-neutral-400 px-3 font-semibold text-neutral-800 dark:border-neutral-500 dark:text-neutral-100" type="button" on:click={(event) => openEdit(user, event)}>Edit user</button>
              {#if user.role === "editor" && user.id !== currentUserId}
                <button class="min-h-11 rounded-lg border border-red-700 px-3 font-semibold text-red-800 dark:border-red-400 dark:text-red-200" type="button" on:click={(event) => openDelete(user, event)}>Delete user</button>
              {:else}
                <span class="flex min-h-11 items-center justify-center text-center text-xs text-neutral-600 dark:text-neutral-300">Protected account</span>
              {/if}
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>

  {#if totalPages > 1}
    <nav class="flex items-center justify-between gap-3" aria-label="User list pages">
      <button class="min-h-11 rounded-lg border border-neutral-400 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-500" type="button" disabled={page <= 1 || listLoading} on:click={() => loadUsers(page - 1)}>Previous</button>
      <span class="text-sm text-neutral-700 dark:text-neutral-200">Page {page} of {totalPages}</span>
      <button class="min-h-11 rounded-lg border border-neutral-400 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-500" type="button" disabled={page >= totalPages || listLoading} on:click={() => loadUsers(page + 1)}>Next</button>
    </nav>
  {/if}
</div>

<dialog
  bind:this={userDialog}
  class="m-auto w-[min(42rem,calc(100%_-_2rem))] max-h-[calc(100dvh_-_2rem)] overflow-hidden rounded-xl border border-neutral-300 bg-white p-0 text-neutral-950 shadow-2xl backdrop:bg-black/60 dark:border-white/15 dark:bg-[#121214] dark:text-white"
  aria-labelledby="user-dialog-title"
  aria-modal="true"
  on:keydown={(event) => trapDialogFocus(event, userDialog)}
  on:close={restoreDialogFocus}
  on:cancel={(event) => { event.preventDefault(); closeUserDialog(); }}
  on:click={(event) => { if (event.target === userDialog) closeUserDialog(); }}
>
  <form class="flex max-h-[calc(100dvh_-_2rem)] flex-col" on:submit|preventDefault={submitUser}>
    <div class="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4 dark:border-white/10">
      <div>
        <h2 id="user-dialog-title" class="text-lg font-bold">{dialogMode === "create" ? "Create editor account" : "Edit user"}</h2>
        <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{dialogMode === "create" ? "Add login access to the shared workspace." : "Update profile details or set a new password."}</p>
      </div>
      <button class="min-h-11 min-w-11 rounded-lg border border-neutral-400 px-3 text-sm font-semibold dark:border-neutral-500" type="button" aria-label="Close user form" on:click={closeUserDialog}>Close</button>
    </div>

    <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
      {#if formError}
        <div class="rounded-lg border border-red-700/40 bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100" role="alert">{formError}</div>
      {/if}

      <div class="grid gap-4 sm:grid-cols-2">
        <label class="text-sm font-semibold" for="user-name">
          Name
          <input bind:this={firstInput} id="user-name" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base text-neutral-950 dark:border-neutral-500 dark:bg-[#09090B] dark:text-white" bind:value={form.name} maxlength="255" required autocomplete="name" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "user-name-error" : undefined} />
          {#if fieldErrors.name}<span id="user-name-error" class="mt-1 block text-xs font-normal text-red-800 dark:text-red-200">{fieldErrors.name}</span>{/if}
        </label>
        <label class="text-sm font-semibold" for="user-username">
          Username
          <input id="user-username" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base text-neutral-950 dark:border-neutral-500 dark:bg-[#09090B] dark:text-white" bind:value={form.username} required minlength="3" maxlength="64" pattern={"[A-Za-z0-9_\\-]{3,64}"} autocomplete="username" aria-invalid={Boolean(fieldErrors.username)} aria-describedby={fieldErrors.username ? "user-username-error" : undefined} />
          {#if fieldErrors.username}<span id="user-username-error" class="mt-1 block text-xs font-normal text-red-800 dark:text-red-200">{fieldErrors.username}</span>{/if}
        </label>
      </div>

      <label class="block text-sm font-semibold" for="user-email">
        Email
        <input id="user-email" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base text-neutral-950 dark:border-neutral-500 dark:bg-[#09090B] dark:text-white" bind:value={form.email} type="email" maxlength="255" required autocomplete="email" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "user-email-error" : undefined} />
        {#if fieldErrors.email}<span id="user-email-error" class="mt-1 block text-xs font-normal text-red-800 dark:text-red-200">{fieldErrors.email}</span>{/if}
      </label>

      <fieldset class="space-y-3 border-t border-neutral-200 pt-4 dark:border-white/10">
        <legend class="text-sm font-bold">{dialogMode === "create" ? "Account password" : "New password (optional)"}</legend>
        <p class="text-xs text-neutral-600 dark:text-neutral-300">{dialogMode === "create" ? "Use 12 to 128 characters." : "Leave both fields empty to keep the current password. Setting a new password signs the user out everywhere."}</p>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="text-sm font-semibold" for="user-password">
            {dialogMode === "create" ? "Password" : "New password"}
            <input id="user-password" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base text-neutral-950 dark:border-neutral-500 dark:bg-[#09090B] dark:text-white" bind:value={form.password} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create"} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "user-password-error" : undefined} />
            {#if fieldErrors.password}<span id="user-password-error" class="mt-1 block text-xs font-normal text-red-800 dark:text-red-200">{fieldErrors.password}</span>{/if}
          </label>
          <label class="text-sm font-semibold" for="user-confirm-password">
            Confirm password
            <input id="user-confirm-password" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base text-neutral-950 dark:border-neutral-500 dark:bg-[#09090B] dark:text-white" bind:value={form.confirmPassword} type={showPassword ? "text" : "password"} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength="128" required={dialogMode === "create" || Boolean(form.password)} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.confirmPassword)} aria-describedby={fieldErrors.confirmPassword ? "user-confirm-password-error" : undefined} />
            {#if fieldErrors.confirmPassword}<span id="user-confirm-password-error" class="mt-1 block text-xs font-normal text-red-800 dark:text-red-200">{fieldErrors.confirmPassword}</span>{/if}
          </label>
        </div>
        <button class="min-h-11 rounded-lg border border-neutral-400 px-3 text-sm font-semibold dark:border-neutral-500" type="button" aria-pressed={showPassword} on:click={() => (showPassword = !showPassword)}>{showPassword ? "Hide passwords" : "Show passwords"}</button>
      </fieldset>
    </div>

    <div class="flex flex-col-reverse gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:justify-end">
      <button class="min-h-11 rounded-lg border border-neutral-400 px-4 text-sm font-semibold dark:border-neutral-500" type="button" disabled={formPending} on:click={closeUserDialog}>Cancel</button>
      <button class="btn-primary min-h-11 justify-center" type="submit" disabled={formPending}>{formPending ? "Saving user..." : dialogMode === "create" ? "Create editor account" : "Save changes"}</button>
    </div>
  </form>
</dialog>

<dialog
  bind:this={deleteDialog}
  class="m-auto w-[min(30rem,calc(100%_-_2rem))] rounded-xl border border-neutral-300 bg-white p-0 text-neutral-950 shadow-2xl backdrop:bg-black/60 dark:border-white/15 dark:bg-[#121214] dark:text-white"
  aria-labelledby="delete-dialog-title"
  aria-modal="true"
  on:keydown={(event) => trapDialogFocus(event, deleteDialog)}
  on:close={restoreDialogFocus}
  on:cancel={(event) => { event.preventDefault(); closeDeleteDialog(); }}
  on:click={(event) => { if (event.target === deleteDialog) closeDeleteDialog(); }}
>
  <div class="p-5">
    <h2 id="delete-dialog-title" class="text-lg font-bold">Delete {deletingUser?.name}?</h2>
    <p class="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-300">This permanently removes login access for <span class="break-all font-semibold text-neutral-900 dark:text-white">{deletingUser?.email}</span>. Historical content and attribution records remain available.</p>
    {#if deleteError}<div class="mt-4 rounded-lg border border-red-700/40 bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100" role="alert">{deleteError}</div>{/if}
    <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button bind:this={deleteCancelButton} class="min-h-11 rounded-lg border border-neutral-400 px-4 text-sm font-semibold dark:border-neutral-500" type="button" disabled={deletePending} on:click={closeDeleteDialog}>Cancel</button>
      <button class="min-h-11 rounded-lg bg-red-800 px-4 text-sm font-bold text-white hover:bg-red-900 disabled:opacity-50 dark:bg-red-300 dark:text-red-950 dark:hover:bg-red-200" type="button" disabled={deletePending} on:click={deleteUser}>{deletePending ? "Deleting user..." : "Delete user"}</button>
    </div>
  </div>
</dialog>
