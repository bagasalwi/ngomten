<script lang="ts">
  import { invalidateAll } from "$app/navigation";

  export let data;
  const { jobs } = data;
  const statusLabel: Record<string, string> = { completed: "Selesai", failed: "Gagal", running: "Berjalan", locked: "Dikunci", pending: "Menunggu" };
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

<svelte:head><title>Antrian proses · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <h1 class="page-title">Antrian proses</h1>
  <p class="text-muted-foreground mb-0">Pantau proses latar: ambil sumber, olah media, render, dan publikasi.</p>
</div>

<div class="card">
  {#if jobs.length === 0}
    <div class="empty">
      <p class="empty-title">Tidak ada proses dalam antrian.</p>
    </div>
  {:else}
    <div class="table-responsive">
      <table class="table table-vcenter card-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Jenis</th>
            <th>Status</th>
            <th>Percobaan</th>
            <th>Error</th>
            <th class="text-end">Aksi</th>
          </tr>
        </thead>
        <tbody>
          {#each jobs as job}
            <tr>
              <td class="font-monospace text-muted-foreground">{job.id}</td>
              <td class="font-monospace fw-bold">{job.type}</td>
              <td><span class="badge bg-{statusColor[job.status] || 'secondary'}-lt ">{statusLabel[job.status] || job.status}</span></td>
              <td class="font-monospace text-muted-foreground">{job.attempt} / {job.maxAttempt}</td>
              <td class="text-danger font-monospace small text-truncate" style="max-width: 20rem">{job.error || "—"}</td>
              <td class="text-end">
                {#if job.status === 'failed'}
                  <button type="button" on:click={() => handleRetry(job.id)} class="btn btn-sm btn-outline-secondary">Coba lagi</button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
