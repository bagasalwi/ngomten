<script lang="ts">
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Avatar from "$lib/components/ui/avatar/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";

  let { data } = $props();

  type User = {
    id: string;
    name: string;
    username: string | null;
    email: string;
    role: string;
    createdAt: string | Date;
    memberships?: Array<{ workspaceId: string; workspaceName: string; role: "admin" | "creator" }>;
  };
  type UserForm = { name: string; username: string; email: string; password: string; confirmPassword: string };

  const ROLE_LABEL: Record<string, string> = { admin: "Admin", creator: "Creator" };

  let users = $state<User[]>(untrack(() => data.users || []));
  let page = $state(untrack(() => data.page || 1));
  let limit = $state(untrack(() => data.limit || 25));
  let total = $state(untrack(() => data.total || users.length));
  let listLoading = $state(false);
  let listError = $state("");

  let dialogOpen = $state(false);
  let dialogMode = $state<"create" | "edit">("create");
  let editingUser = $state<User | null>(null);
  let formPending = $state(false);
  let formError = $state("");
  let fieldErrors = $state<Record<string, string>>({});
  let showPassword = $state(false);
  let form = $state<UserForm>(emptyForm());

  const totalPages = $derived(Math.max(1, Math.ceil(total / limit)));
  const currentUserId = $derived(data.user?.id || "");

  function emptyForm(): UserForm {
    return { name: "", username: "", email: "", password: "", confirmPassword: "" };
  }

  function formatDate(value: string | Date): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Baru saja";
    return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
  }
  const initials = (user: User) => (user.name || user.email).slice(0, 2).toUpperCase();
  const roleText = (user: User) => (user.role === "admin" ? "App Admin" : user.role);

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

  function openCreate() {
    dialogMode = "create";
    editingUser = null;
    form = emptyForm();
    fieldErrors = {};
    formError = "";
    showPassword = false;
    dialogOpen = true;
  }

  function openEdit(user: User) {
    dialogMode = "edit";
    editingUser = user;
    form = { name: user.name, username: user.username || "", email: user.email, password: "", confirmPassword: "" };
    fieldErrors = {};
    formError = "";
    showPassword = false;
    dialogOpen = true;
  }

  async function submitUser(event: SubmitEvent) {
    event.preventDefault();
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
      toast.success(dialogMode === "create"
        ? "Akun " + payload.user.name + " dibuat. Bagikan data loginnya secara pribadi."
        : "Perubahan untuk " + payload.user.name + " disimpan.");
      dialogOpen = false;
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

  async function deleteUser(user: User) {
    const confirmed = await confirmAction({
      title: `Hapus ${user.name}?`,
      description: `Akses login untuk ${user.email} dihapus permanen. Konten dan riwayat lamanya tetap tersimpan.`,
      confirmLabel: "Hapus pengguna",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const response = await fetch("/api/users/" + user.id, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Gagal menghapus pengguna.");
      toast.success(user.name + " dihapus. Konten lamanya tetap tersimpan.");
      await loadUsers(users.length === 1 && page > 1 ? page - 1 : page);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menghapus pengguna.");
    }
  }
</script>

<svelte:head>
  <title>Pengguna · Mokusocial</title>
</svelte:head>

{#snippet fieldError(id: string, key: string)}
  {#if fieldErrors[key]}<p id={id} class="text-destructive text-xs">{fieldErrors[key]}</p>{/if}
{/snippet}

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Pengguna">
    {#snippet description()}Buat akun, ubah data login, reset password, dan hapus akses. Masukkan akun ke workspace di halaman <a href="/workspaces" class="text-foreground underline underline-offset-4">Workspace</a>.{/snippet}
    {#snippet actions()}<Button onclick={openCreate}><Icon name="plus" />Tambah pengguna</Button>{/snippet}
  </PageHeader>

  {#if listError}
    <Alert.Root variant="destructive">
      <Icon name="x-circle" />
      <Alert.Description class="flex flex-wrap items-center justify-between gap-3">
        <span>{listError}</span>
        <Button variant="outline" size="sm" onclick={() => loadUsers(page)}>Coba lagi</Button>
      </Alert.Description>
    </Alert.Root>
  {/if}

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="user-list-heading" aria-busy={listLoading}>
    <Card.Header class="flex items-center justify-between border-b py-4">
      <div class="grid gap-1">
        <Card.Title id="user-list-heading" class="text-base">Akun</Card.Title>
        <Card.Description>{total} akun</Card.Description>
      </div>
      {#if listLoading}<span class="text-muted-foreground flex items-center gap-2 text-sm" role="status"><Icon name="loader" class="animate-spin" />Memuat pengguna…</span>{/if}
    </Card.Header>

    {#if !listLoading && users.length === 0 && !listError}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="users" /></Empty.Media>
          <Empty.Title>Belum ada akun</Empty.Title>
          <Empty.Description>Buat akun supaya anggota tim bisa masuk.</Empty.Description>
        </Empty.Header>
        <Empty.Content><Button onclick={openCreate}>Tambah pengguna pertama</Button></Empty.Content>
      </Empty.Root>
    {:else if users.length > 0}
      <div class="hidden md:block">
        <Table.Root>
          <Table.Header>
            <Table.Row><Table.Head class="pl-6">Nama</Table.Head><Table.Head>Login</Table.Head><Table.Head>Peran</Table.Head><Table.Head>Workspace</Table.Head><Table.Head>Dibuat</Table.Head><Table.Head class="pr-6 text-right">Aksi</Table.Head></Table.Row>
          </Table.Header>
          <Table.Body>
            {#each users as user (user.id)}
              <Table.Row>
                <Table.Cell class="pl-6">
                  <div class="flex items-center gap-3">
                    <Avatar.Root class="size-8"><Avatar.Fallback class="text-foreground text-xs">{initials(user)}</Avatar.Fallback></Avatar.Root>
                    <div><div class="font-medium">{user.name}</div>{#if user.id === currentUserId}<div class="text-muted-foreground text-xs">Sedang masuk</div>{/if}</div>
                  </div>
                </Table.Cell>
                <Table.Cell><div>@{user.username}</div><div class="text-muted-foreground text-xs">{user.email}</div></Table.Cell>
                <Table.Cell><Badge variant="secondary" class="capitalize">{roleText(user)}</Badge></Table.Cell>
                <Table.Cell class="whitespace-normal">
                  {#if user.memberships?.length}
                    <div class="flex flex-wrap gap-1">{#each user.memberships as membership (membership.workspaceId)}<Badge variant="outline">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</Badge>{/each}</div>
                  {:else}<span class="text-muted-foreground text-xs">{user.role === "admin" ? "Semua workspace" : "Belum ada"}</span>{/if}
                </Table.Cell>
                <Table.Cell class="text-muted-foreground">{formatDate(user.createdAt)}</Table.Cell>
                <Table.Cell class="pr-6 text-right">
                  <div class="flex justify-end gap-2">
                    <Button variant="outline" size="sm" aria-label={`Ubah ${user.name}`} onclick={() => openEdit(user)}>Ubah</Button>
                    {#if user.role === "editor" && user.id !== currentUserId}
                      <Button variant="outline" size="sm" class="text-destructive hover:text-destructive" aria-label={`Hapus ${user.name}`} onclick={() => deleteUser(user)}>Hapus</Button>
                    {/if}
                  </div>
                </Table.Cell>
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>

      <ul class="divide-y md:hidden">
        {#each users as user (user.id)}
          <li class="grid gap-3 px-4 py-4">
            <div class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <h3 class="font-semibold">{user.name}</h3>
                <div class="text-sm">@{user.username}</div>
                <div class="text-muted-foreground text-xs break-all">{user.email}</div>
              </div>
              <Badge variant="secondary" class="capitalize">{roleText(user)}</Badge>
            </div>
            <div class="flex flex-wrap gap-1">
              {#each user.memberships || [] as membership (membership.workspaceId)}<Badge variant="outline">{membership.workspaceName} · {ROLE_LABEL[membership.role]}</Badge>{:else}<span class="text-muted-foreground text-xs">{user.role === "admin" ? "Semua workspace" : "Belum ada workspace"}</span>{/each}
            </div>
            <div class="text-muted-foreground flex items-center justify-between text-xs">
              <span>{formatDate(user.createdAt)}</span>{#if user.id === currentUserId}<span>Sedang masuk</span>{/if}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <Button variant="outline" onclick={() => openEdit(user)}>Ubah pengguna</Button>
              {#if user.role === "editor" && user.id !== currentUserId}
                <Button variant="outline" class="text-destructive hover:text-destructive" onclick={() => deleteUser(user)}>Hapus pengguna</Button>
              {:else}
                <Button variant="ghost" disabled>Akun terlindungi</Button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    {#if totalPages > 1}
      <nav class="flex items-center justify-between gap-4 border-t px-6 py-3" aria-label="Halaman daftar pengguna">
        <Button variant="outline" size="sm" disabled={page <= 1 || listLoading} onclick={() => loadUsers(page - 1)}>Sebelumnya</Button>
        <span class="text-muted-foreground text-sm">Halaman {page} dari {totalPages}</span>
        <Button variant="outline" size="sm" disabled={page >= totalPages || listLoading} onclick={() => loadUsers(page + 1)}>Berikutnya</Button>
      </nav>
    {/if}
  </Card.Root>
</div>

<Dialog.Root bind:open={dialogOpen}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-xl" interactOutsideBehavior={formPending ? "ignore" : "close"} escapeKeydownBehavior={formPending ? "ignore" : "close"}>
    <form class="grid gap-6" onsubmit={submitUser}>
      <Dialog.Header>
        <Dialog.Title>{dialogMode === "create" ? "Buat akun" : "Ubah pengguna"}</Dialog.Title>
        <Dialog.Description>{dialogMode === "create" ? "Beri akses login untuk anggota tim." : "Ubah data profil atau atur password baru."}</Dialog.Description>
      </Dialog.Header>
      {#if formError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{formError}</Alert.Description></Alert.Root>{/if}
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="grid gap-2">
          <Label for="user-name">Nama</Label>
          <Input id="user-name" bind:value={form.name} maxlength={255} required autocomplete="name" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "user-name-error" : undefined} />
          {@render fieldError("user-name-error", "name")}
        </div>
        <div class="grid gap-2">
          <Label for="user-username">Username</Label>
          <Input id="user-username" bind:value={form.username} required minlength={3} maxlength={64} pattern={"[A-Za-z0-9_\\-]{3,64}"} autocomplete="username" aria-invalid={Boolean(fieldErrors.username)} aria-describedby={fieldErrors.username ? "user-username-error" : undefined} />
          {@render fieldError("user-username-error", "username")}
        </div>
        <div class="grid gap-2 sm:col-span-2">
          <Label for="user-email">Email</Label>
          <Input id="user-email" type="email" bind:value={form.email} maxlength={255} required autocomplete="email" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "user-email-error" : undefined} />
          {@render fieldError("user-email-error", "email")}
        </div>
      </div>

      <fieldset class="grid gap-4 border-t pt-5">
        <legend class="float-left mb-1 text-sm font-semibold">{dialogMode === "create" ? "Password akun" : "Password baru (opsional)"}</legend>
        <p class="text-muted-foreground clear-left text-xs">{dialogMode === "create" ? "Gunakan 12 sampai 128 karakter." : "Kosongkan keduanya untuk tetap memakai password lama. Password baru membuat pengguna keluar dari semua perangkat."}</p>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="grid gap-2">
            <Label for="user-password">{dialogMode === "create" ? "Password" : "Password baru"}</Label>
            <Input id="user-password" type={showPassword ? "text" : "password"} bind:value={form.password} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength={128} required={dialogMode === "create"} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "user-password-error" : undefined} />
            {@render fieldError("user-password-error", "password")}
          </div>
          <div class="grid gap-2">
            <Label for="user-confirm-password">Ulangi password</Label>
            <Input id="user-confirm-password" type={showPassword ? "text" : "password"} bind:value={form.confirmPassword} minlength={dialogMode === "create" || form.password ? 12 : undefined} maxlength={128} required={dialogMode === "create" || Boolean(form.password)} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.confirmPassword)} aria-describedby={fieldErrors.confirmPassword ? "user-confirm-password-error" : undefined} />
            {@render fieldError("user-confirm-password-error", "confirmPassword")}
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" class="w-fit" aria-pressed={showPassword} onclick={() => (showPassword = !showPassword)}>
          <Icon name={showPassword ? "eye-off" : "eye"} />{showPassword ? "Sembunyikan password" : "Tampilkan password"}
        </Button>
      </fieldset>

      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={formPending} onclick={() => (dialogOpen = false)}>Batal</Button>
        <Button type="submit" disabled={formPending}>{formPending ? "Menyimpan…" : dialogMode === "create" ? "Buat akun" : "Simpan perubahan"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
