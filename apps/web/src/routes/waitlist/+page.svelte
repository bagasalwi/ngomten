<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";

  let { data } = $props();

  const signups = $derived(data.signups || []);
  const formatDate = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

  async function copyAll() {
    const text = signups.map((row) => row.email).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${signups.length} email tersalin`);
    } catch {
      toast.error("Browser menolak menyalin. Pilih emailnya dari tabel.");
    }
  }
</script>

<svelte:head><title>Waitlist · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Waitlist">
    {#snippet description()}Email yang ditinggalkan pengunjung di halaman depan lewat "Want to try it?".{/snippet}
    {#snippet actions()}<Button variant="outline" onclick={copyAll} disabled={!signups.length}><Icon name="copy" />Salin semua email</Button>{/snippet}
  </PageHeader>

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="waitlist-heading">
    <Card.Header class="border-b py-4">
      <Card.Title id="waitlist-heading" class="text-base">Pendaftar</Card.Title>
      <Card.Description>{data.total} email</Card.Description>
    </Card.Header>
    {#if !signups.length}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="inbox" /></Empty.Media>
          <Empty.Title>Belum ada pendaftar</Empty.Title>
          <Empty.Description>Email dari halaman depan muncul di sini.</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <Table.Root>
        <Table.Header>
          <Table.Row><Table.Head class="pl-6">Email</Table.Head><Table.Head class="pr-6 text-right">Mendaftar</Table.Head></Table.Row>
        </Table.Header>
        <Table.Body>
          {#each signups as row (row.id)}
            <Table.Row>
              <Table.Cell class="pl-6 font-medium"><span class="select-all">{row.email}</span>{#if row.isNew}<Badge class="ms-2">Baru</Badge>{/if}</Table.Cell>
              <Table.Cell class="text-muted-foreground pr-6 text-right tabular-nums">{formatDate(row.createdAt)}</Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
  </Card.Root>
</div>
