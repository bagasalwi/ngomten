<script lang="ts">
  import { page } from "$app/stores";
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { formatPublicationTime } from "$lib/publication-summary";

  type Scope = { id: string; label: string; default: boolean };
  type Token = { id: string; name: string; prefix: string; scopes: string[]; ownerName: string | null; createdAt: string | Date; lastUsedAt: string | Date | null; revokedAt: string | Date | null };
  let { data }: { data: { tokens: Token[]; scopes: Scope[]; apiBase: string } } = $props();

  const workspaceName = $derived($page.data?.workspace?.name || "workspace ini");
  /** What each permission lets an agent do, in words. */
  const SCOPE_HINT: Record<string, string> = {
    "content:read": "Melihat daftar konten, detail, unduhan, dan status render.",
    "content:write": "Membuat konten dari link, mengubah judul, kategori, sumber, caption, dan mencatat unduhan.",
    render: "Menjalankan render video dan gambar.",
    delete: "Memindahkan konten ke Tempat sampah.",
    publish: "Mempublikasikan atau menandai post sudah diposting.",
  };
  const labelOf = (scope: string) => data.scopes.find((item) => item.id === scope)?.label || scope;

  let createOpen = $state(false);
  let name = $state("");
  let chosen = $state<Record<string, boolean>>({});
  let creating = $state(false);
  /** The new token, shown once. */
  let created = $state<{ name: string; token: string } | null>(null);
  let copied = $state(false);

  function openCreate() {
    name = "";
    chosen = Object.fromEntries(data.scopes.map((scope) => [scope.id, scope.default]));
    created = null;
    copied = false;
    createOpen = true;
  }

  async function create(event: SubmitEvent) {
    event.preventDefault();
    creating = true;
    try {
      const scopes = data.scopes.filter((scope) => chosen[scope.id]).map((scope) => scope.id);
      const response = await fetch("/api/api-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, scopes }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Token belum bisa dibuat. Coba lagi.");
      created = { name: result.apiToken.name, token: result.token };
      await invalidateAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Token belum bisa dibuat. Coba lagi.");
    } finally {
      creating = false;
    }
  }

  async function copyToken() {
    if (!created) return;
    try { await navigator.clipboard.writeText(created.token); copied = true; } catch { toast.error("Salin manual dari kotak token."); }
  }

  async function revoke(token: Token) {
    const ok = await confirmAction({
      title: `Cabut token "${token.name}"?`,
      description: "Agen yang memakai token ini langsung berhenti bisa mengakses API. Tidak bisa diaktifkan lagi; buat token baru bila perlu.",
      confirmLabel: "Cabut token",
      destructive: true,
    });
    if (!ok) return;
    const response = await fetch(`/api/api-tokens/${token.id}`, { method: "DELETE" });
    if (!response.ok) { toast.error("Token belum bisa dicabut. Coba lagi."); return; }
    toast.success(`Token "${token.name}" dicabut.`);
    await invalidateAll();
  }
</script>

<svelte:head><title>Token API · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Token API" description={`Untuk agen otomatis (misalnya OpenBot) yang bekerja di ${workspaceName} lewat API, tanpa login di browser. Setiap aksi tercatat dengan nama tokennya.`}>
    <!-- An empty page has this button in the middle; one is enough. -->
    {#snippet actions()}{#if data.tokens.length}<Button onclick={openCreate} data-testid="create-token"><Icon name="plus" size={16} />Buat token</Button>{/if}{/snippet}
  </PageHeader>

  <Alert.Root>
    <Icon name="info" />
    <Alert.Title>Cara memakai</Alert.Title>
    <Alert.Description>
      <p>Kirim header <code class="font-mono text-xs">Authorization: Bearer &lt;token&gt;</code> ke <code class="font-mono text-xs break-all">{data.apiBase}</code>. Token hanya berlaku di workspace ini dan bertindak sebagai admin yang membuatnya, dibatasi izinnya.</p>
      <p class="mt-1">Izin Hapus dan Publikasikan mati kecuali dipilih saat membuat token.</p>
    </Alert.Description>
  </Alert.Root>

  {#if data.tokens.length === 0}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="lock" /></Empty.Media>
        <Empty.Title>Belum ada token</Empty.Title>
        <Empty.Description>Buat satu token per agen supaya aksinya mudah dilacak dan bisa dicabut sendiri-sendiri.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button onclick={openCreate} data-testid="create-token"><Icon name="plus" size={16} />Buat token</Button></Empty.Content>
    </Empty.Root>
  {:else}
    <section class="grid gap-3" aria-label="Token">
      {#each data.tokens as token (token.id)}
        <Card.Root class={token.revokedAt ? "opacity-70" : ""} data-testid="token-card">
          <Card.Header>
            <Card.Title class="flex flex-wrap items-center gap-2">
              {token.name}
              <StatusBadge tone={token.revokedAt ? "neutral" : "success"} label={token.revokedAt ? "Dicabut" : "Aktif"} />
            </Card.Title>
            <Card.Description class="font-mono text-xs">{token.prefix}…</Card.Description>
            {#if !token.revokedAt}
              <Card.Action><Button variant="outline" size="sm" class="hover:text-destructive" onclick={() => void revoke(token)}>Cabut</Button></Card.Action>
            {/if}
          </Card.Header>
          <Card.Content class="grid gap-2">
            <div class="flex flex-wrap gap-1.5">
              {#each token.scopes as scope (scope)}<Badge variant={scope === "delete" || scope === "publish" ? "destructive" : "secondary"} class="font-normal">{labelOf(scope)}</Badge>{/each}
            </div>
            <p class="text-muted-foreground text-xs">
              Dibuat {formatPublicationTime(token.createdAt)}{token.ownerName ? ` oleh ${token.ownerName}` : ""}
              · {token.lastUsedAt ? `terakhir dipakai ${formatPublicationTime(token.lastUsedAt)}` : "belum pernah dipakai"}
              {#if token.revokedAt} · dicabut {formatPublicationTime(token.revokedAt)}{/if}
            </p>
          </Card.Content>
        </Card.Root>
      {/each}
    </section>
  {/if}
</div>

<Dialog.Root bind:open={createOpen}>
  <Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="token-dialog">
    {#if created}
      <Dialog.Header>
        <Dialog.Title>Token "{created.name}" dibuat</Dialog.Title>
        <Dialog.Description>Salin sekarang. Token tidak ditampilkan lagi setelah dialog ini ditutup.</Dialog.Description>
      </Dialog.Header>
      <div class="flex gap-2">
        <Input readonly value={created.token} class="font-mono text-xs" aria-label="Token API" data-testid="new-token" onfocus={(event) => event.currentTarget.select()} />
        <Button variant="outline" onclick={copyToken}><Icon name={copied ? "check" : "copy"} size={16} />{copied ? "Tersalin" : "Salin"}</Button>
      </div>
      <Dialog.Footer><Button onclick={() => (createOpen = false)}>Selesai</Button></Dialog.Footer>
    {:else}
      <Dialog.Header>
        <Dialog.Title>Buat token</Dialog.Title>
        <Dialog.Description>Satu token per agen. Pilih hanya izin yang dibutuhkan.</Dialog.Description>
      </Dialog.Header>
      <form class="grid gap-5" onsubmit={create}>
        <div class="grid gap-2">
          <Label for="token-name">Nama</Label>
          <Input id="token-name" bind:value={name} placeholder="OpenBot" maxlength={120} required />
        </div>
        <fieldset class="grid gap-3">
          <legend class="mb-2 text-sm font-medium">Izin</legend>
          {#each data.scopes as scope (scope.id)}
            <div class="flex items-start gap-3">
              <Checkbox id={`scope-${scope.id}`} bind:checked={chosen[scope.id]} class="mt-0.5" />
              <Label for={`scope-${scope.id}`} class="grid gap-0.5 font-normal">
                <span class="font-medium">{scope.label}</span>
                <span class="text-muted-foreground text-xs">{SCOPE_HINT[scope.id]}</span>
              </Label>
            </div>
          {/each}
          {#if chosen.delete || chosen.publish}
            <p class="text-xs text-amber-700 dark:text-amber-400">Agen dengan izin {[chosen.delete ? "Hapus" : "", chosen.publish ? "Publikasikan" : ""].filter(Boolean).join(" dan ")} bisa melakukan aksi yang terlihat orang lain atau sulit dibatalkan.</p>
          {/if}
        </fieldset>
        <Dialog.Footer>
          <Button type="button" variant="ghost" onclick={() => (createOpen = false)}>Batal</Button>
          <Button type="submit" disabled={creating || !name.trim() || !Object.values(chosen).some(Boolean)}>{creating ? "Membuat…" : "Buat token"}</Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
