<script lang="ts">
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { page } from "$app/stores";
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
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { memberActionError } from "$lib/member-rules";
  import { cn } from "$lib/utils.js";

  type Role = "admin" | "creator";
  type Member = { userId: string; name: string; username: string | null; email: string; role: Role; appAdmin: boolean; otherWorkspaces: number; createdHere: boolean; joinedAt: string | Date };
  /** An existing account that was invited and has not answered yet. */
  type Invite = { userId: string; name: string; email: string; role: Role; invitedAt: string | Date };
  let { data }: { data: { members: Member[]; invites: Invite[]; actor: { userId: string; appAdmin: boolean } } } = $props();

  let members = $state<Member[]>(untrack(() => data.members));
  let invites = $state<Invite[]>(untrack(() => data.invites));
  let search = $state("");
  const workspaceName = $derived($page.data?.workspace?.name || "workspace ini");
  const matches = (text: string) => !search.trim() || text.toLowerCase().includes(search.trim().toLowerCase());
  const visible = $derived(members.filter((member) => matches(`${member.name} ${member.email} ${member.username || ""}`)));
  const visibleInvites = $derived(invites.filter((invite) => matches(`${invite.name} ${invite.email}`)));
  const adminCount = $derived(members.filter((member) => member.role === "admin").length);

  const ROLES: Array<{ id: Role; label: string; body: string; icon: string }> = [
    { id: "creator", label: "Creator", icon: "pen", body: "Membuat, mengedit, merender, dan mengunduh konten." },
    { id: "admin", label: "Admin", icon: "shield", body: "Semua yang Creator bisa, plus template, brand, sumber otomatis, profil caption, akun publikasi, dan anggota." },
  ];
  const refusal = (member: Member, action: "role" | "remove" | "password") => memberActionError(data.actor, member, action);

  // --- Add member ---
  let addOpen = $state(false);
  let email = $state("");
  let name = $state("");
  let role = $state<Role>("creator");
  let adding = $state(false);
  let addError = $state("");
  /** Shown once after a new account (or a reset): { email, password, name }. */
  let oneTime = $state<{ email: string; password: string; name: string } | null>(null);
  let oneTimeOpen = $state(false);

  function openAdd() { email = ""; name = ""; role = "creator"; addError = ""; addOpen = true; }

  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.message || "Permintaan gagal. Coba lagi.");
    return payload;
  }
  async function reload() {
    const result = await request("/api/members", "GET");
    members = result.members;
    invites = result.invites || [];
  }

  async function add(event: SubmitEvent) {
    event.preventDefault();
    adding = true;
    addError = "";
    try {
      const result = await request("/api/members", "POST", { email, name, role });
      await reload();
      addOpen = false;
      if (result.created && result.emailed) {
        toast.success(`Akun ${result.name} dibuat. Link untuk membuat password dikirim ke ${email.trim().toLowerCase()} (berlaku 7 hari).`);
      } else if (result.created) {
        oneTime = { email: email.trim().toLowerCase(), password: result.temporaryPassword, name: result.name };
        oneTimeOpen = true;
        if (result.emailError) toast.warning(`Email undangan gagal terkirim. Bagikan password sementara ini ke ${result.name}.`);
        else toast.success(`Akun ${result.name} dibuat dan masuk ke ${workspaceName}.`);
      } else if (result.invited) {
        toast.success(`Undangan terkirim. ${result.name} masuk ke ${workspaceName} setelah menerimanya.`);
      } else {
        toast.success(`${result.name} sudah punya akun dan sekarang masuk ke ${workspaceName}.`);
      }
    } catch (error) {
      addError = error instanceof Error ? error.message : "Anggota gagal ditambahkan.";
    } finally {
      adding = false;
    }
  }

  async function setRole(member: Member, next: Role) {
    if (member.role === next) return;
    try {
      await request(`/api/members/${member.userId}`, "PATCH", { role: next });
      members = members.map((item) => (item.userId === member.userId ? { ...item, role: next } : item));
      toast.success(`${member.name} sekarang ${next === "admin" ? "Admin" : "Creator"}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Peran gagal diubah.");
    }
  }

  async function remove(member: Member) {
    const ok = await confirmAction({
      title: `Keluarkan ${member.name}?`,
      description: `${member.name} tidak bisa lagi masuk ke ${workspaceName}. Akun dan konten yang pernah dibuatnya tetap ada; Anda bisa menambahkannya lagi kapan saja.`,
      confirmLabel: "Keluarkan", destructive: true,
    });
    if (!ok) return;
    try {
      await request(`/api/members/${member.userId}`, "DELETE");
      members = members.filter((item) => item.userId !== member.userId);
      toast.success(`${member.name} dikeluarkan dari ${workspaceName}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Anggota gagal dikeluarkan.");
    }
  }

  async function cancelInvite(invite: Invite) {
    try {
      await request(`/api/members/invites/${invite.userId}`, "DELETE");
      invites = invites.filter((item) => item.userId !== invite.userId);
      toast.success(`Undangan untuk ${invite.name} dibatalkan.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Undangan gagal dibatalkan.");
    }
  }

  async function resetPassword(member: Member) {
    const ok = await confirmAction({
      title: `Atur ulang password ${member.name}?`,
      description: "Password lama berhenti berlaku dan semua perangkat yang sedang masuk akan keluar. Anda akan mendapat password sementara untuk dikirim ke anggota ini.",
      confirmLabel: "Atur ulang",
    });
    if (!ok) return;
    try {
      const result = await request(`/api/members/${member.userId}/password`, "POST");
      oneTime = { email: member.email, password: result.temporaryPassword, name: member.name };
      oneTimeOpen = true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Password gagal diatur ulang.");
    }
  }

  const initials = (member: { name: string; email: string }) => (member.name || member.email).split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const joined = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone });
</script>

<svelte:head><title>Anggota · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Anggota" description={`Siapa saja yang bisa masuk ke ${workspaceName}, dan apa yang boleh mereka lakukan.`}>
    {#snippet actions()}<Button onclick={openAdd}><Icon name="plus" />Tambah anggota</Button>{/snippet}
  </PageHeader>

  <!-- The two roles, in the user's words. -->
  <section class="grid gap-3 sm:grid-cols-2" aria-label="Peran di workspace">
    {#each ROLES as item (item.id)}
      <div class="bg-card flex gap-3 rounded-xl border p-4">
        <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg"><Icon name={item.icon} size={16} /></span>
        <span class="grid gap-0.5">
          <span class="flex items-center gap-2 font-medium">{item.label}<span class="text-muted-foreground text-xs font-normal tabular-nums">{item.id === "admin" ? adminCount : members.length - adminCount} orang</span></span>
          <span class="text-muted-foreground text-sm">{item.body}</span>
        </span>
      </div>
    {/each}
  </section>

  <section class="flex flex-wrap items-center gap-2" aria-label="Cari anggota">
    <div class="relative min-w-0 basis-full md:basis-80">
      <Label class="sr-only" for="member-search">Cari anggota</Label>
      <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
      <Input id="member-search" type="search" bind:value={search} placeholder="Cari nama atau email…" autocomplete="off" class="bg-background h-9 pl-8" />
    </div>
    <span class="text-muted-foreground text-sm tabular-nums md:ms-auto">{members.length} anggota{invites.length ? ` · ${invites.length} diundang` : ""}</span>
  </section>

  <div class="bg-card overflow-hidden rounded-lg border" role="region" aria-label="Daftar anggota">
    {#if visible.length === 0 && visibleInvites.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="users" /></Empty.Media>
          <Empty.Title>{search ? "Tidak ada yang cocok" : "Belum ada anggota"}</Empty.Title>
          <Empty.Description>{search ? "Coba nama atau email lain." : "Tambahkan tim Anda lewat email."}</Empty.Description>
        </Empty.Header>
        {#if !search}<Empty.Content><Button onclick={openAdd}><Icon name="plus" />Tambah anggota</Button></Empty.Content>{/if}
      </Empty.Root>
    {:else}
      <Table.Root class="table-fixed">
        <Table.Header class="bg-muted/40">
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="ps-4">Anggota</Table.Head>
            <Table.Head class="w-32 max-sm:hidden">Peran</Table.Head>
            <Table.Head class="w-32 max-lg:hidden">Bergabung</Table.Head>
            <Table.Head class="w-14 pe-3"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each visible as member (member.userId)}
            {@const self = member.userId === data.actor.userId}
            <Table.Row>
              <Table.Cell class="ps-4 py-2.5 whitespace-normal">
                <div class="flex min-w-0 items-center gap-3">
                  <Avatar.Root class="size-8"><Avatar.Fallback class="text-xs">{initials(member)}</Avatar.Fallback></Avatar.Root>
                  <span class="grid min-w-0 gap-0.5">
                    <span class="flex min-w-0 items-center gap-1.5 font-medium"><span class="truncate">{member.name}</span>{#if self}<span class="text-muted-foreground shrink-0 text-xs font-normal">(Anda)</span>{/if}</span>
                    <span class="text-muted-foreground truncate text-xs">{member.email}</span>
                    <span class="flex gap-1 sm:hidden"><Badge variant={member.role === "admin" ? "default" : "secondary"}>{member.role === "admin" ? "Admin" : "Creator"}</Badge></span>
                  </span>
                </div>
              </Table.Cell>
              <Table.Cell class="max-sm:hidden">
                <span class="flex flex-wrap items-center gap-1">
                  <Badge variant={member.role === "admin" ? "default" : "secondary"}>{member.role === "admin" ? "Admin" : "Creator"}</Badge>
                  {#if member.appAdmin}<Badge variant="outline" title="App Admin: mengelola seluruh aplikasi">App Admin</Badge>{/if}
                </span>
              </Table.Cell>
              <Table.Cell class="text-muted-foreground max-lg:hidden">{joined(member.joinedAt)}</Table.Cell>
              <Table.Cell class="pe-3 text-end">
                {@const roleBlocked = refusal(member, "role")}
                {@const removeBlocked = refusal(member, "remove")}
                {@const passwordBlocked = refusal(member, "password")}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: "text-muted-foreground size-9" })} aria-label={`Opsi ${member.name}`}><Icon name="more" size={16} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-64">
                    <DropdownMenu.Label>Peran</DropdownMenu.Label>
                    <DropdownMenu.RadioGroup value={member.role} onValueChange={(value) => setRole(member, value as Role)}>
                      <DropdownMenu.RadioItem value="admin" disabled={!!roleBlocked}>Admin</DropdownMenu.RadioItem>
                      <DropdownMenu.RadioItem value="creator" disabled={!!roleBlocked}>Creator</DropdownMenu.RadioItem>
                    </DropdownMenu.RadioGroup>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item disabled={!!passwordBlocked} onSelect={() => resetPassword(member)}><Icon name="lock" />Atur ulang password</DropdownMenu.Item>
                    <DropdownMenu.Item variant="destructive" disabled={!!removeBlocked} onSelect={() => remove(member)}><Icon name="log-out" />Keluarkan dari workspace</DropdownMenu.Item>
                    {#if roleBlocked || passwordBlocked || removeBlocked}
                      <DropdownMenu.Separator />
                      <p class="text-muted-foreground px-2 py-1.5 text-xs">{roleBlocked || passwordBlocked || removeBlocked}</p>
                    {/if}
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </Table.Cell>
            </Table.Row>
          {/each}
          <!-- Invited accounts: they join only after accepting the invite on their dashboard. -->
          {#each visibleInvites as invite (invite.userId)}
            <Table.Row>
              <Table.Cell class="ps-4 py-2.5 whitespace-normal">
                <div class="flex min-w-0 items-center gap-3">
                  <Avatar.Root class="size-8 opacity-60"><Avatar.Fallback class="text-xs">{initials(invite)}</Avatar.Fallback></Avatar.Root>
                  <span class="grid min-w-0 gap-0.5">
                    <span class="truncate font-medium">{invite.name}</span>
                    <span class="text-muted-foreground truncate text-xs">{invite.email}</span>
                    <span class="flex gap-1 sm:hidden"><Badge variant="outline">Menunggu diterima</Badge></span>
                  </span>
                </div>
              </Table.Cell>
              <Table.Cell class="max-sm:hidden">
                <span class="flex flex-wrap items-center gap-1">
                  <Badge variant="secondary">{invite.role === "admin" ? "Admin" : "Creator"}</Badge>
                  <Badge variant="outline" title="Akun ini sudah ada; orangnya masuk setelah menerima undangan">Menunggu diterima</Badge>
                </span>
              </Table.Cell>
              <Table.Cell class="text-muted-foreground max-lg:hidden">Diundang {joined(invite.invitedAt)}</Table.Cell>
              <Table.Cell class="pe-3 text-end">
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: "text-muted-foreground size-9" })} aria-label={`Opsi undangan ${invite.name}`}><Icon name="more" size={16} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-56">
                    <DropdownMenu.Item variant="destructive" onSelect={() => cancelInvite(invite)}><Icon name="x-circle" />Batalkan undangan</DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
  </div>
</div>

<Dialog.Root bind:open={addOpen}>
  <Dialog.Content class="sm:max-w-lg" interactOutsideBehavior={adding ? "ignore" : "close"}>
    <form class="grid gap-5" onsubmit={add} novalidate>
      <Dialog.Header>
        <Dialog.Title>Tambah anggota</Dialog.Title>
        <Dialog.Description>Kalau email ini sudah punya akun, orangnya mendapat undangan dan masuk ke {workspaceName} setelah menerimanya. Kalau belum, akun baru dibuat dengan password sementara.</Dialog.Description>
      </Dialog.Header>
      {#if addError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{addError}</Alert.Description></Alert.Root>{/if}
      <div class="grid gap-2">
        <Label for="member-email">Email</Label>
        <Input id="member-email" type="email" bind:value={email} required maxlength={255} autocomplete="off" placeholder="nama@media.id" />
      </div>
      <div class="grid gap-2">
        <Label for="member-name">Nama <span class="text-muted-foreground font-normal">(untuk akun baru)</span></Label>
        <Input id="member-name" bind:value={name} maxlength={255} autocomplete="off" placeholder="Nama lengkap" />
      </div>
      <fieldset class="grid gap-2">
        <legend class="mb-1 text-sm font-medium">Peran</legend>
        <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Peran">
          {#each ROLES as item (item.id)}
            <button type="button" role="radio" aria-checked={role === item.id} onclick={() => (role = item.id)}
              class={cn("focus-visible:ring-ring/50 grid gap-1 rounded-lg border p-3 text-start outline-none focus-visible:ring-[3px]", role === item.id ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30")}>
              <span class="flex items-center gap-2 text-sm font-medium"><Icon name={item.icon} size={15} />{item.label}</span>
              <span class="text-muted-foreground text-xs">{item.body}</span>
            </button>
          {/each}
        </div>
      </fieldset>
      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={adding} onclick={() => (addOpen = false)}>Batal</Button>
        <Button type="submit" disabled={adding || !email.trim()}>{adding ? "Menambahkan…" : "Tambah anggota"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={oneTimeOpen} onOpenChange={(open) => { if (!open) oneTime = null; }}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Data login {oneTime?.name}</Dialog.Title>
      <Dialog.Description>Minta anggota mengganti password setelah masuk pertama kali.</Dialog.Description>
    </Dialog.Header>
    {#if oneTime}<OneTimePassword email={oneTime.email} password={oneTime.password} name={oneTime.name} />{/if}
    <Dialog.Footer><Button onclick={() => { oneTimeOpen = false; oneTime = null; }}>Selesai</Button></Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
