<script lang="ts">
  import { page } from "$app/stores";
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { groupJobs } from "$lib/job-groups";
  import { jobLabel, jobStatus } from "$lib/job-labels";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  let { data } = $props();
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string | Date) => new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  const clock = (value: string | Date) => new Date(value).toLocaleString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone });
  const groups = $derived(groupJobs(data.jobs));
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
  <PageHeader title="Antrean proses" description="50 proses terakhir di semua workspace, per konten: ambil sumber, olah media, render, dan publikasi." />

  {#if groups.length === 0}
    <EmptyState card icon="jobs" text="Tidak ada proses dalam antrean." />
  {:else}
    <ul class="box-flush divide-y" aria-label="Proses per konten">
      {#each groups as group (group.key)}
        <!-- What matters first: which content, and how it stands. A row opens for its steps; one that failed is open. -->
        <li data-testid="job-row">
          <details class="group" open={group.failed.length > 0}>
            <summary class="hover:bg-muted/40 flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 md:px-4 [&::-webkit-details-marker]:hidden">
              <span class="grid min-w-0 flex-1 gap-0.5">
                <strong class="truncate text-sm font-medium" title={group.title}>{group.title}</strong>
                <span class="text-muted-foreground truncate text-xs">{[when(group.latest.createdAt), group.steps.length > 1 ? `${group.steps.length} proses` : group.latest.contentId ? jobLabel(group.latest.type) : null, group.workspace].filter(Boolean).join(" · ")}</span>
              </span>
              <StatusBadge tone={group.state.tone} label={group.state.label} />
              <Icon name="chevron-down" size={16} class="text-muted-foreground shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <ol class="bg-muted/30 divide-y border-t" aria-label={`Proses ${group.title}`}>
              {#each group.steps as job (job.id)}
                {@const state = jobStatus(job.status)}
                <li class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 md:px-4" data-testid="job-step">
                  <span class="grid min-w-0 gap-0.5">
                    <span class="text-sm">{jobLabel(job.type)}</span>
                    <span class="text-muted-foreground text-xs [overflow-wrap:anywhere]">{[when(job.createdAt), job.completedAt ? `selesai ${clock(job.completedAt)}` : null, job.attempt > 1 ? `percobaan ${job.attempt} dari ${job.maxAttempt}` : null].filter(Boolean).join(" · ")} · <span class="font-mono">{job.id}</span></span>
                  </span>
                  <StatusBadge tone={state.tone} label={state.label} />
                  {#if job.error}<p class="text-destructive col-span-full font-mono text-xs [overflow-wrap:anywhere]">{job.error}</p>{/if}
                  {#if job.status === "failed"}<Button variant="outline" size="sm" class="col-span-full w-fit" disabled={retrying === job.id} onclick={() => retry(job.id)}>{retrying === job.id ? "Mengulang…" : "Coba lagi"}</Button>{/if}
                </li>
              {/each}
            </ol>
          </details>
        </li>
      {/each}
    </ul>
  {/if}
</div>
