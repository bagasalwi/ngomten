<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import Icon from "$lib/components/Icon.svelte";

  let { data } = $props();
  const jobs = $derived(data.jobs);
  const statusLabel: Record<string, string> = { completed: "Selesai", failed: "Gagal", running: "Berjalan", locked: "Dikunci", pending: "Menunggu" };
  const statusTone: Record<string, StatusTone> = { completed: "success", failed: "danger", running: "info", locked: "warning", pending: "warning" };
  let retrying = $state("");

  async function handleRetry(jobId: string) {
    retrying = jobId;
    try {
      const res = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
      if (res.ok) await invalidateAll();
    } finally {
      retrying = "";
    }
  }
</script>

<svelte:head><title>Antrian proses · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Antrian proses" description="Pantau proses latar: ambil sumber, olah media, render, dan publikasi." />

  <Card.Root class="py-0">
    {#if jobs.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="jobs" /></Empty.Media>
          <Empty.Title>Tidak ada proses dalam antrian.</Empty.Title>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head class="pl-6">ID</Table.Head>
            <Table.Head>Jenis</Table.Head>
            <Table.Head>Status</Table.Head>
            <Table.Head>Percobaan</Table.Head>
            <Table.Head>Error</Table.Head>
            <Table.Head class="pr-6 text-right">Aksi</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each jobs as job (job.id)}
            <Table.Row>
              <Table.Cell class="text-muted-foreground pl-6 font-mono text-xs">{job.id}</Table.Cell>
              <Table.Cell class="font-mono text-xs font-medium">{job.type}</Table.Cell>
              <Table.Cell><StatusBadge tone={statusTone[job.status] || "neutral"} label={statusLabel[job.status] || job.status} /></Table.Cell>
              <Table.Cell class="text-muted-foreground font-mono text-xs tabular-nums">{job.attempt} / {job.maxAttempt}</Table.Cell>
              <Table.Cell class="text-destructive max-w-80 truncate font-mono text-xs" title={job.error || undefined}>{job.error || "—"}</Table.Cell>
              <Table.Cell class="pr-6 text-right">
                {#if job.status === "failed"}
                  <Button variant="outline" size="sm" disabled={retrying === job.id} onclick={() => handleRetry(job.id)}>Coba lagi</Button>
                {/if}
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
  </Card.Root>
</div>
