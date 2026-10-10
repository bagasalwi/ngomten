<script lang="ts">
  import { invalidateAll } from "$app/navigation";

  export let data;
  const { jobs } = data;
  const statusColor: Record<string, string> = { completed: "green", failed: "red", running: "blue", locked: "yellow", pending: "yellow" };

  async function handleRetry(jobId: string) {
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    if (res.ok) {
      await invalidateAll();
    }
  }
</script>

<svelte:head><title>Jobs · Mokusocial</title></svelte:head>

<div class="page-header mb-3">
  <h1 class="page-title">Background Jobs</h1>
  <p class="text-secondary mb-0">Queue monitoring for ingest, media processing, rendering, and publishing.</p>
</div>

<div class="card">
  {#if jobs.length === 0}
    <div class="empty">
      <p class="empty-title">No background jobs in queue.</p>
    </div>
  {:else}
    <div class="table-responsive">
      <table class="table table-vcenter card-table">
        <thead>
          <tr>
            <th>Job ID</th>
            <th>Type</th>
            <th>Status</th>
            <th>Attempts</th>
            <th>Error</th>
            <th class="text-end">Action</th>
          </tr>
        </thead>
        <tbody>
          {#each jobs as job}
            <tr>
              <td class="font-monospace text-secondary">{job.id}</td>
              <td class="font-monospace fw-bold">{job.type}</td>
              <td><span class="badge bg-{statusColor[job.status] || 'secondary'}-lt text-uppercase">{job.status}</span></td>
              <td class="font-monospace text-secondary">{job.attempt} / {job.maxAttempt}</td>
              <td class="text-danger font-monospace small text-truncate" style="max-width: 20rem">{job.error || "—"}</td>
              <td class="text-end">
                {#if job.status === 'failed'}
                  <button type="button" on:click={() => handleRetry(job.id)} class="btn btn-sm btn-outline-secondary">Retry Job</button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
