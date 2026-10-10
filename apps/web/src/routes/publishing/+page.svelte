<script lang="ts">
  export let data;
  const { publications } = data;
  const statusColor: Record<string, string> = { published: "green", failed: "red" };
</script>

<svelte:head><title>Publishing · Mokusocial</title></svelte:head>

<div class="page-header mb-3">
  <h1 class="page-title">Publishing Hub</h1>
  <p class="text-secondary mb-0">Multi-destination dispatch status for Instagram, Facebook, and TikTok.</p>
</div>

<div class="card">
  {#if publications.length === 0}
    <div class="empty">
      <p class="empty-title">No publications yet</p>
      <p class="empty-subtitle text-secondary">Create an output in a content item to publish.</p>
    </div>
  {:else}
    <div class="table-responsive">
      <table class="table table-vcenter card-table">
        <thead>
          <tr>
            <th>Platform</th>
            <th>Content / Output</th>
            <th>Status</th>
            <th>Post ID</th>
            <th class="text-end">Date</th>
          </tr>
        </thead>
        <tbody>
          {#each publications as pub}
            <tr>
              <td class="fw-bold text-uppercase">{pub.platform}</td>
              <td class="font-monospace"><a href="/content/{pub.contentId}">{pub.contentId}</a></td>
              <td><span class="badge bg-{statusColor[pub.status] || 'yellow'}-lt text-uppercase">{pub.status}</span></td>
              <td class="font-monospace text-secondary">{pub.externalPostId || "—"}</td>
              <td class="text-end text-secondary">{new Date(pub.createdAt).toLocaleDateString()}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
