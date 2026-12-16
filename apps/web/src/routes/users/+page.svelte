<script lang="ts">
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { goto, invalidateAll } from "$app/navigation";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import OneTimePassword from "$lib/components/OneTimePassword.svelte";
  import * as Avatar from "$lib/components/ui/avatar/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";

  type Tier = "app-admin" | "workspace-admin" | "creator" | "none";
  type User = {
    id: string; name: string; username: string | null; email: string; role: string; createdAt: string | Date; tier: Tier;
    /** Two-step verification on (0050). */
    twoFactor?: boolean;
    memberships: Array<{ workspaceId: string; workspaceName: string; role: "admin" | "creator" }>;
  };
  let { data } = $props();

  const TIERS: Array<{ key: Tier | "all"; label: string; short: string }> = [
    { key: "all", label: "Semua", short: "Semua" },
    { key: "app-admin", label: "App Admin", short: "App" },
    { key: "workspace-admin", label: "Admin workspace", short: "Admin" },
    { key: "creator", label: "Creator", short: "Creator" },
    { key: "none", label: "Tanpa workspace", short: "Tanpa" },
  ];
  const TIER_INFO: Array<{ key: Tier; icon: string; title: string; body: string }> = [
    { key: "app-admin", icon: "shield", title: "App Admin", body: "Mengelola seluruh aplikasi: workspace, pengguna, pengaturan AI, antrian proses, dan bank template." },
    { key: "workspace-admin", icon: "workspace", title: "Admin workspace", body: "Mengelola satu workspace: template, brand, sumber otomatis, profil caption, dan anggotanya." },
    { key: "creator", icon: "pen", title: "Creator", body: "Membuat, mengedit, merender, dan mengunduh konten di workspace tempat ia bergabung." },
  ];
  const TIER_BADGE: Record<Tier, { label: string; variant: "default" | "secondary" | "outline" }> = {
    "app-admin": { label: "App Admin", variant: "default" },
    "workspace-admin": { label: "Admin workspace", variant: "secondary" },
    creator: { label: "Creator", variant: "outline" },
    none: { label: "Tanpa workspace", variant: "outline" },
  };

  const users = $derived(data.users as User[]);
  const totalPages = $derived(Math.max(1, Math.ceil(data.total / data.limit)));
  const currentUserId = $derived(data.user?.id || "");
  let searchTerm = $state(untrack(() => data.q || ""));

  function listUrl(change: { tier?: string; q?: string; page?: number } = {}) {
    const next = { tier: data.tier, q: data.q || "", page: 1, ...change };
    const params = new URLSearchParams();
    if (next.tier !== "all") params.set("tier", next.tier);
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return `/users${query ? `?${query}` : ""}`;
  }
  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { if (searchTerm.trim() !== (data.q || "")) void goto(listUrl({ q: searchTerm }), { keepFocus: true, noScroll: true, replaceState: true }); }, 300);
  }

  // --- Create / edit ---
  type Form = { name: string; username: string; email: string; password: string; confirmPassword: string; workspaceId: string; workspaceRole: "admin" | "creator" };
  const emptyForm = (): Form => ({ name: "", username: "", email: "", password: "", confirmPassword: "", workspaceId: data.workspaces[0]?.id || "", workspaceRole: "creator" });
  let dialogOpen = $state(false);
  let mode = $state<"create" | "edit">("create");
  let editing = $state<User | null>(null);
  let form = $state<Form>(emptyForm());
  let pending = $state(false);
  let formError = $state("");
  let fieldErrors = $state<Record<string, string>>({});
  let showPassword = $state(false);
  let oneTime = $state<{ email: string; password: string; name: string } | null>(null);
  let oneTimeOpen = $state(false);

  function openCreate() { mode = "create"; editing = null; form = emptyForm(); fieldErrors = {}; formError = ""; showPassword = false; dialogOpen = true; }
  function openEdit(user: User) {
    mode = "edit"; editing = user;
    form = { ...emptyForm(), name: user.name, username: user.username || "", email: user.email };
    fieldErrors = {}; formError = ""; showPassword = false; dialogOpen = true;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    pending = true; formError = ""; fieldErrors = {};
    const { workspaceId, workspaceRole, ...fields } = form;
    const body = mode === "create" ? { ...fields, ...(workspaceId ? { workspaceId, workspaceRole } : {}) } : fields;
    try {
      const response = await fetch(mode === "create" ? "/api/users" : `/api/users/${editing?.id}`, {
        method: mode === "create" ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { fieldErrors = payload.fields || {}; formError = payload.error || "Gagal menyimpan pengguna."; return; }
      dialogOpen = false;
      if (payload.sessionRevoked) { window.location.href = "/login"; return; }
      if (payload.temporaryPassword) {
        oneTime = { email: payload.user.email, password: payload.temporaryPassword, name: payload.user.name };
        oneTimeOpen = true;
      }
      toast.success(mode === "create" ? `Akun ${payload.user.name} dibuat.` : `Perubahan untuk ${payload.user.name} disimpan.`);
      await invalidateAll();
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gagal menyimpan pengguna.";
    } finally {
      pending = false;
    }
  }

  async function setAppAdmin(user: User, appAdmin: boolean) {
    const ok = await confirmAction(appAdmin
      ? { title: `Jadikan ${user.name} App Admin?`, description: "App Admin bisa mengelola seluruh aplikasi: semua workspace, pengguna, pengaturan AI, dan antrian proses. Ia perlu masuk ulang.", confirmLabel: "Jadikan App Admin" }
      : { title: `Cabut App Admin dari ${user.name}?`, description: "Ia hanya bisa masuk ke workspace tempat ia menjadi anggota, dengan perannya di sana. Ia perlu masuk ulang.", confirmLabel: "Cabut App Admin", destructive: true });
    if (!ok) return;
    const response = await fetch(`/api/users/${user.id}/app-role`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appAdmin }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(payload.error || "Peran gagal diubah."); return; }
    toast.success(appAdmin ? `${user.name} sekarang App Admin.` : `${user.name} bukan App Admin lagi.`);
    await invalidateAll();
  }

  async function resetTwoFactor(user: User) {
    const ok = await confirmAction({
      title: `Matikan verifikasi dua langkah ${user.name}?`,
      description: "Untuk orang yang kehilangan HP dan kode pemulihannya. Semua perangkatnya dikeluarkan; ia masuk lagi dengan password saja lalu bisa mengaktifkannya kembali di halaman Akun.",
      confirmLabel: "Matikan", destructive: true,
    });
    if (!ok) return;
    const response = await fetch(`/api/users/${user.id}/two-factor`, { method: "DELETE" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(payload.error || "Gagal mematikan verifikasi dua langkah."); return; }
    toast.success(`Verifikasi dua langkah ${user.name} dimatikan.`);
    await invalidateAll();
  }

  async function deleteUser(user: User) {
    const ok = await confirmAction({
      title: `Hapus akun ${user.name}?`,
      description: `${user.email} tidak bisa masuk lagi ke workspace mana pun. Konten dan riwayat yang pernah dibuatnya tetap tersimpan. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: "Hapus akun", destructive: true,
    });
    if (!ok) return;
    const response = await fetch(`/api/users/${user.id}`, { method: "DELETE" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(payload.error || "Gagal menghapus pengguna."); return; }
    toast.success(`Akun ${user.name} dihapus. Kontennya tetap tersimpan.`);
    await invalidateAll();
  }

  const initials = (user: User) => (user.name || user.email).split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const created = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone });
</script>

<svelte:head><title>Pengguna · Ngomten</title></svelte:head>

{#snippet fieldError(key: string)}
  {#if fieldErrors[key]}<p id={`user-${key}-error`} class="text-destructive text-xs">{fieldErrors[key]}</p>{/if}
{/snippet}

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Pengguna" description="Semua akun di aplikasi. Anggota tiap workspace juga bisa dikelola admin workspace-nya sendiri di halaman Anggota.">
    {#snippet actions()}
      <Button variant="outline" href="/workspaces"><Icon name="workspaces" />Workspace</Button>
      <Button onclick={openCreate}><Icon name="plus" />Tambah pengguna</Button>
    {/snippet}
  </PageHeader>

  <!-- The three tiers, in one line each. -->
  <section class="grid gap-2 sm:gap-3 md:grid-cols-3" aria-label="Tingkatan peran">
    {#each TIER_INFO as item, index (item.key)}
      <a href={listUrl({ tier: item.key })} data-sveltekit-noscroll class={cn("bg-card hover:border-foreground/30 focus-visible:ring-ring/50 flex gap-3 rounded-xl border p-4 text-card-foreground no-underline outline-none focus-visible:ring-[3px]", data.tier === item.key && "border-foreground/80 shadow-sm")}>
        <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg"><Icon name={item.icon} size={16} /></span>
        <span class="grid gap-0.5">
          <span class="flex items-center gap-2 font-medium"><span class="text-muted-foreground text-xs tabular-nums">{index + 1}</span>{item.title}<span class="text-muted-foreground ms-auto text-xs font-normal tabular-nums">{data.counts[item.key]} akun</span></span>
          <span class="text-muted-foreground text-sm max-sm:hidden">{item.body}</span>
        </span>
      </a>
    {/each}
  </section>

  <section class="flex flex-wrap items-center gap-2" aria-label="Cari dan saring pengguna">
    <div class="relative min-w-0 basis-full md:basis-72 lg:basis-80">
      <Label class="sr-only" for="user-search">Cari pengguna</Label>
      <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
      <Input id="user-search" type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder="Cari nama, username, atau email…" autocomplete="off" class="bg-background h-9 pr-10 pl-8 [&::-webkit-search-cancel-button]:hidden" />
      {#if searchTerm}<Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>{/if}
    </div>
    <nav class="bg-muted text-muted-foreground grid h-9 basis-full grid-cols-5 items-center rounded-lg p-[3px] md:ms-auto md:inline-flex md:basis-auto" aria-label="Saring peran">
      {#each TIERS as tab (tab.key)}
        {@const active = data.tier === tab.key}
        <a href={listUrl({ tier: tab.key })} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={active ? "page" : undefined} data-active={active || undefined} aria-label={`${tab.label}, ${data.counts[tab.key]} akun`}
          class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 hover:text-foreground inline-flex h-full min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] data-active:shadow-sm">
          <span class="truncate"><span class="sm:hidden">{tab.short}</span><span class="max-sm:hidden">{tab.label}</span></span>
          <span class="text-xs tabular-nums opacity-70 max-sm:hidden">{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
  </section>

  <div class="bg-card overflow-hidden rounded-lg border" role="region" aria-label="Daftar pengguna">
    {#if users.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="users" /></Empty.Media>
          <Empty.Title>{data.q || data.tier !== "all" ? "Tidak ada yang cocok" : "Belum ada akun"}</Empty.Title>
          <Empty.Description>{data.q || data.tier !== "all" ? "Coba kata lain atau saringan lain." : "Buat akun supaya anggota tim bisa masuk."}</Empty.Description>
        </Empty.Header>
        <Empty.Content>{#if data.q || data.tier !== "all"}<Button variant="outline" href="/users">Tampilkan semua</Button>{:else}<Button onclick={openCreate}><Icon name="plus" />Tambah pengguna</Button>{/if}</Empty.Content>
      </Empty.Root>
    {:else}
      <Table.Root class="table-fixed">
        <Table.Header class="bg-muted/40">
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="ps-4">Pengguna</Table.Head>
            <Table.Head class="w-40 max-md:hidden">Peran</Table.Head>
            <Table.Head class="w-[28%] max-lg:hidden">Workspace</Table.Head>
            <Table.Head class="w-28 max-xl:hidden">Dibuat</Table.Head>
            <Table.Head class="w-14 pe-3"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each users as user (user.id)}
            {@const self = user.id === currentUserId}
            {@const badge = TIER_BADGE[user.tier]}
            <Table.Row>
              <Table.Cell class="ps-4 py-2.5 whitespace-normal">
                <div class="flex min-w-0 items-center gap-3">
                  <Avatar.Root class="size-8"><Avatar.Fallback class="text-xs">{initials(user)}</Avatar.Fallback></Avatar.Root>
                  <span class="grid min-w-0 gap-0.5">
                    <span class="flex min-w-0 items-center gap-1.5 font-medium"><span class="truncate">{user.name}</span>{#if self}<span class="text-muted-foreground shrink-0 text-xs font-normal">(Anda)</span>{/if}</span>
                    <span class="text-muted-foreground truncate text-xs">@{user.username} · {user.email}</span>
                    <span class="flex flex-wrap gap-1 md:hidden"><Badge variant={badge.variant}>{badge.label}</Badge></span>
                  </span>
                </div>
              </Table.Cell>
              <Table.Cell class="max-md:hidden"><Badge variant={badge.variant}>{badge.label}</Badge></Table.Cell>
              <Table.Cell class="whitespace-normal max-lg:hidden">
                {#if user.tier === "app-admin" && !user.memberships.length}<span class="text-muted-foreground text-xs">Semua workspace</span>
                {:else if user.memberships.length}
                  <span class="flex flex-wrap gap-1">{#each user.memberships as membership (membership.workspaceId)}<Badge variant="outline" class="font-normal">{membership.workspaceName}<span class="text-muted-foreground">· {membership.role === "admin" ? "Admin" : "Creator"}</span></Badge>{/each}</span>
                {:else}<span class="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>Belum bisa masuk ke workspace mana pun</span>{/if}
              </Table.Cell>
              <Table.Cell class="text-muted-foreground max-xl:hidden">{created(user.createdAt)}</Table.Cell>
              <Table.Cell class="pe-3 text-end">
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: "text-muted-foreground size-9" })} aria-label={`Opsi ${user.name}`}><Icon name="more" size={16} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-60">
                    <DropdownMenu.Item onSelect={() => openEdit(user)}><Icon name="edit" />Ubah data & password</DropdownMenu.Item>
                    <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/workspaces"><Icon name="workspaces" />Atur workspace-nya</a>{/snippet}</DropdownMenu.Item>
                    {#if !self}
                      <DropdownMenu.Separator />
                      {#if user.twoFactor}
                        <DropdownMenu.Item onSelect={() => resetTwoFactor(user)}><Icon name="shield-check" />Matikan verifikasi dua langkah</DropdownMenu.Item>
                      {/if}
                      {#if user.tier === "app-admin"}
                        <DropdownMenu.Item onSelect={() => setAppAdmin(user, false)}><Icon name="shield" />Cabut App Admin</DropdownMenu.Item>
                      {:else}
                        <DropdownMenu.Item onSelect={() => setAppAdmin(user, true)}><Icon name="shield" />Jadikan App Admin</DropdownMenu.Item>
                        <DropdownMenu.Item variant="destructive" onSelect={() => deleteUser(user)}><Icon name="trash" />Hapus akun</DropdownMenu.Item>
                      {/if}
                    {/if}
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
    <div class="text-muted-foreground flex min-h-12 items-center justify-between gap-3 border-t px-3 py-2 text-sm">
      <span class="tabular-nums">{data.total} akun{#if totalPages > 1} · halaman {data.page} dari {totalPages}{/if}</span>
      {#if totalPages > 1}
        <span class="flex gap-2">
          <a href={listUrl({ page: data.page - 1 })} class={buttonVariants({ variant: "outline", size: "sm", class: data.page <= 1 ? "pointer-events-none opacity-50" : "" })} aria-disabled={data.page <= 1}>Sebelumnya</a>
          <a href={listUrl({ page: data.page + 1 })} class={buttonVariants({ variant: "outline", size: "sm", class: data.page >= totalPages ? "pointer-events-none opacity-50" : "" })} aria-disabled={data.page >= totalPages}>Berikutnya</a>
        </span>
      {/if}
    </div>
  </div>
</div>

<Dialog.Root bind:open={dialogOpen}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-xl" interactOutsideBehavior={pending ? "ignore" : "close"} escapeKeydownBehavior={pending ? "ignore" : "close"}>
    <form class="grid gap-5" onsubmit={submit} novalidate>
      <Dialog.Header>
        <Dialog.Title>{mode === "create" ? "Tambah pengguna" : `Ubah ${editing?.name}`}</Dialog.Title>
        <Dialog.Description>{mode === "create" ? "Buat akun dan langsung masukkan ke workspace." : "Ubah data login atau atur password baru."}</Dialog.Description>
      </Dialog.Header>
      {#if formError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{formError}</Alert.Description></Alert.Root>{/if}
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="grid gap-2"><Label for="user-name">Nama</Label><Input id="user-name" bind:value={form.name} maxlength={255} required autocomplete="name" aria-invalid={Boolean(fieldErrors.name)} />{@render fieldError("name")}</div>
        <div class="grid gap-2"><Label for="user-username">Username</Label><Input id="user-username" bind:value={form.username} required minlength={3} maxlength={64} autocomplete="username" aria-invalid={Boolean(fieldErrors.username)} />{@render fieldError("username")}</div>
        <div class="grid gap-2 sm:col-span-2"><Label for="user-email">Email</Label><Input id="user-email" type="email" bind:value={form.email} maxlength={255} required autocomplete="email" aria-invalid={Boolean(fieldErrors.email)} />{@render fieldError("email")}</div>
      </div>

      {#if mode === "create"}
        <fieldset class="grid gap-3 border-t pt-4">
          <legend class="mb-1 text-sm font-semibold">Workspace</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="grid gap-2">
              <Label for="user-workspace">Masukkan ke</Label>
              <NativeSelect.Root id="user-workspace" class="w-full" bind:value={form.workspaceId}>
                <NativeSelect.Option value="">Nanti saja</NativeSelect.Option>
                {#each data.workspaces as workspace (workspace.id)}<NativeSelect.Option value={workspace.id}>{workspace.name}</NativeSelect.Option>{/each}
              </NativeSelect.Root>
              {@render fieldError("workspaceId")}
            </div>
            <div class="grid gap-2">
              <Label for="user-workspace-role">Peran di sana</Label>
              <NativeSelect.Root id="user-workspace-role" class="w-full" bind:value={form.workspaceRole} disabled={!form.workspaceId}>
                <NativeSelect.Option value="creator">Creator</NativeSelect.Option>
                <NativeSelect.Option value="admin">Admin workspace</NativeSelect.Option>
              </NativeSelect.Root>
            </div>
          </div>
          {#if !form.workspaceId}<p class="text-muted-foreground text-xs">Tanpa workspace, akun ini belum bisa melakukan apa pun setelah masuk.</p>{/if}
        </fieldset>
      {/if}

      <fieldset class="grid gap-3 border-t pt-4">
        <legend class="mb-1 text-sm font-semibold">{mode === "create" ? "Password" : "Password baru (opsional)"}</legend>
        <p class="text-muted-foreground text-xs">{mode === "create" ? "Kosongkan untuk membuat password sementara otomatis (ditampilkan sekali). Atau isi 12–128 karakter." : "Kosongkan untuk tetap memakai password lama. Password baru membuat pengguna keluar dari semua perangkat."}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="grid gap-2"><Label for="user-password">Password</Label><Input id="user-password" type={showPassword ? "text" : "password"} bind:value={form.password} maxlength={128} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.password)} />{@render fieldError("password")}</div>
          <div class="grid gap-2"><Label for="user-confirm-password">Ulangi password</Label><Input id="user-confirm-password" type={showPassword ? "text" : "password"} bind:value={form.confirmPassword} maxlength={128} autocomplete="new-password" aria-invalid={Boolean(fieldErrors.confirmPassword)} />{@render fieldError("confirmPassword")}</div>
        </div>
        <Button type="button" variant="ghost" size="sm" class="w-fit" aria-pressed={showPassword} onclick={() => (showPassword = !showPassword)}><Icon name={showPassword ? "eye-off" : "eye"} />{showPassword ? "Sembunyikan" : "Tampilkan"} password</Button>
      </fieldset>

      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={pending} onclick={() => (dialogOpen = false)}>Batal</Button>
        <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : mode === "create" ? "Buat akun" : "Simpan perubahan"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={oneTimeOpen} onOpenChange={(open) => { if (!open) oneTime = null; }}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Data login {oneTime?.name}</Dialog.Title>
      <Dialog.Description>Minta pengguna mengganti password setelah masuk pertama kali.</Dialog.Description>
    </Dialog.Header>
    {#if oneTime}<OneTimePassword email={oneTime.email} password={oneTime.password} name={oneTime.name} />{/if}
    <Dialog.Footer><Button onclick={() => { oneTimeOpen = false; oneTime = null; }}>Selesai</Button></Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
