<script lang="ts">
  import { page } from "$app/stores";
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { jobLabel, jobStatus } from "$lib/job-labels";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  let { data } = $props();
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string | Date) => new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  let retrying = $state("");

  async function retry(jobId: string) {
    retrying = jobId;
    try {
      const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
      if (response.ok) await invalidateAll();
      else toast.error("Proses belum bisa diulang. Coba lagi.");
    } catch {
      toast.error("Proses belum bisa diulang. Coba lagi.");
    } finally {
      retrying = "";
    }
  }
</script>

<svelte:head><title>Antrean proses · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Antrean proses" description="50 proses terakhir di semua workspace: ambil sumber, olah media, render, dan publikasi." />

  {#if data.jobs.length === 0}
    <EmptyState card icon="jobs" text="Tidak ada proses dalam antrean." />
  {:else}
    <ul class="box-flush divide-y" aria-label="Proses">
      {#each data.jobs as job (job.id)}
        {@const state = jobStatus(job.status)}
        <!-- What matters first: which content, and how it went. A row opens for its ID and the server's words. -->
        <li class="flex items-start" data-testid="job-row">
          <details class="group min-w-0 flex-1">
            <summary class="hover:bg-muted/40 flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 md:px-4 [&::-webkit-details-marker]:hidden">
              <span class="grid min-w-0 flex-1 gap-0.5">
                <strong class="truncate text-sm font-medium" title={job.title ?? undefined}>{job.title ?? jobLabel(job.type)}</strong>
                <span class="text-muted-foreground text-xs">{[job.title ? jobLabel(job.type) : null, job.workspace, when(job.createdAt), job.attempt > 1 ? `percobaan ${job.attempt} dari ${job.maxAttempt}` : null].filter(Boolean).join(" · ")}</span>
              </span>
              <StatusBadge tone={state.tone} label={state.label} />
              <Icon name="chevron-down" size={16} class="text-muted-foreground shrink-0 transition-transform group-open:rotate-180 max-sm:hidden" />
            </summary>
            <dl class="box-note mx-3 mb-3 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs md:mx-4 [&_dd]:font-mono [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-muted-foreground">
              <dt>ID</dt><dd>{job.id}</dd>
              <dt>Jenis</dt><dd>{job.type}</dd>
              <dt>Percobaan</dt><dd>{job.attempt} dari {job.maxAttempt}</dd>
              {#if job.completedAt}<dt>Selesai</dt><dd>{when(job.completedAt)}</dd>{/if}
              {#if job.error}<dt>Kesalahan</dt><dd class="text-destructive">{job.error}</dd>{/if}
            </dl>
          </details>
          {#if job.status === "failed"}<Button variant="outline" size="sm" class="me-3 mt-3" disabled={retrying === job.id} onclick={() => retry(job.id)}>{retrying === job.id ? "Mengulang…" : "Coba lagi"}</Button>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
