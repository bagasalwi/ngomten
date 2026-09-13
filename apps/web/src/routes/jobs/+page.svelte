<script lang="ts">
  import { invalidateAll } from "$app/navigation";

  export let data;
  const { jobs } = data;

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

<div class="space-y-6">
  <div>
    <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Background Jobs</h1>
    <p class="text-xs text-slate-400 mt-1">
      Section 42-45: PostgreSQL queue monitoring for ingest, media processing, rendering, and publishing.
    </p>
  </div>

  <div class="bg-[#12151C] border border-white/10 rounded-xl p-6">
    {#if jobs.length === 0}
      <p class="text-xs text-slate-500 py-12 text-center">No background jobs in queue.</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead>
            <tr class="text-slate-400 uppercase font-semibold border-b border-white/10 pb-2">
              <th class="py-2.5">Job ID</th>
              <th class="py-2.5">Type</th>
              <th class="py-2.5">Status</th>
              <th class="py-2.5">Attempts</th>
              <th class="py-2.5">Error</th>
              <th class="py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/5">
            {#each jobs as job}
              <tr>
                <td class="py-3 font-mono text-slate-400">{job.id}</td>
                <td class="py-3 font-mono text-neutral-900 dark:text-white font-bold">{job.type}</td>
                <td class="py-3">
                  <span class="inline-flex px-2 py-0.5 rounded uppercase font-bold text-[10px] {
                    job.status === 'completed' ? 'bg-emerald-500/15 text-emerald-400' :
                    job.status === 'failed' ? 'bg-red-500/15 text-red-400' :
                    job.status === 'running' ? 'bg-blue-500/15 text-blue-400' :
                    'bg-amber-500/15 text-amber-400'
                  }">
                    {job.status}
                  </span>
                </td>
                <td class="py-3 font-mono text-slate-400">{job.attempt} / {job.maxAttempt}</td>
                <td class="py-3 text-red-400 font-mono text-[11px] max-w-xs truncate">{job.error || "—"}</td>
                <td class="py-3 text-right">
                  {#if job.status === 'failed'}
                    <button
                      on:click={() => handleRetry(job.id)}
                      class="btn-secondary text-[10px] py-1 px-2.5 hover:border-white/30"
                    >
                      Retry Job
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
