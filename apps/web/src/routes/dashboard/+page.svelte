<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  const { stats, contents, recentPublications, recentJobs } = data;

  function getStatusBadge(status: string) {
    switch (status) {
      case "draft": return "badge-draft";
      case "ingested": return "badge-ingested";
      case "rendered": return "badge-rendered";
      case "approved": return "badge-approved";
      case "published": return "badge-published";
      case "failed": return "badge-failed";
      default: return "badge-draft";
    }
  }
</script>

<div class="space-y-8">
  <!-- Header with welcome & action -->
  <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
    <div>
      <h1 class="text-3xl font-extrabold text-neutral-900 dark:text-white tracking-tight">Production Dashboard</h1>
      <p class="text-sm text-slate-400 mt-1">Instant multi-format editorial pipeline for Instagram, TikTok, and Facebook with MiniMax AI.</p>
    </div>
    <div class="flex items-center gap-3">
      <a href="/content/new" class="btn-primary flex items-center gap-2">
        <Icon name="plus" size={16} />
        <span>Create Content</span>
      </a>
    </div>
  </div>

  <!-- Metric Overview Cards -->
  <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
    <div class="bg-[#12151C] border border-white/10 rounded-xl p-5 relative overflow-hidden">
      <div class="text-xs font-semibold uppercase tracking-wider text-slate-400">Content</div>
      <div class="text-3xl font-black text-neutral-900 dark:text-white mt-2">{stats.totalContents}</div>
      <div class="text-xs text-slate-500 mt-1">Active editorial items</div>
      <Icon name="content" size={32} class="absolute top-4 right-4 text-black dark:text-white opacity-10" />
    </div>

    <div class="bg-[#12151C] border border-white/10 rounded-xl p-5 relative overflow-hidden">
      <div class="text-xs font-semibold uppercase tracking-wider text-slate-400">Rendered Outputs</div>
      <div class="text-3xl font-black text-neutral-900 dark:text-white mt-2">{stats.renderedOutputs}</div>
      <div class="text-xs text-slate-500 mt-1">Mokultur Reels & Carousels</div>
      <Icon name="templates" size={32} class="absolute top-4 right-4 text-black dark:text-white opacity-20" />
    </div>

    <div class="bg-[#12151C] border border-white/10 rounded-xl p-5 relative overflow-hidden">
      <div class="text-xs font-semibold uppercase tracking-wider text-slate-400">Published Posts</div>
      <div class="text-3xl font-black text-neutral-900 dark:text-white mt-2">{stats.publishedPosts}</div>
      <div class="text-xs text-slate-500 mt-1">Live on Social Media</div>
      <Icon name="publishing" size={32} class="absolute top-4 right-4 text-black dark:text-white opacity-10" />
    </div>

    <div class="bg-[#12151C] border border-white/10 rounded-xl p-5 relative overflow-hidden">
      <div class="text-xs font-semibold uppercase tracking-wider text-slate-400">Queue Jobs</div>
      <div class="text-3xl font-black text-neutral-900 dark:text-slate-300 mt-2">{stats.pendingJobs}</div>
      <div class="text-xs text-slate-500 mt-1">Active worker queue</div>
      <Icon name="jobs" size={32} class="absolute top-4 right-4 text-slate-400 opacity-10" />
    </div>
  </div>

  <!-- Main Grid: Recent Contents & Sidebar -->
  <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
    <!-- Recent Contents Table -->
    <div class="lg:col-span-2 bg-[#12151C] border border-white/10 rounded-xl p-6">
      <div class="flex items-center justify-between mb-4">
        <div>
          <h2 class="text-lg font-bold text-neutral-900 dark:text-white">Recent Content</h2>
          <p class="text-xs text-slate-400">One source per content, with automatic AI captions</p>
        </div>
        <a href="/content" class="text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors">View all &rarr;</a>
      </div>

      {#if contents.length === 0}
        <div class="text-center py-12 border border-dashed border-white/10 rounded-lg">
          <p class="text-slate-400 text-sm">No content created yet.</p>
          <a href="/content/new" class="btn-primary mt-4 inline-block text-xs">Start your first content</a>
        </div>
      {:else}
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead>
              <tr class="text-xs uppercase text-slate-400 border-b border-white/10 pb-2">
                <th class="py-2.5 font-semibold">Title</th>
                <th class="py-2.5 font-semibold">Source</th>
                <th class="py-2.5 font-semibold">Status</th>
                <th class="py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5">
              {#each contents as p}
                <tr class="hover:bg-white/[0.02] transition-colors group">
                  <td class="py-3 font-semibold text-neutral-900 dark:text-white">
                    <a href="/content/{p.id}" class="hover:underline transition-colors flex flex-col">
                      <span>{p.title}</span>
                      <span class="text-[11px] text-slate-500 font-normal font-mono">ID: {p.id}</span>
                    </a>
                  </td>
                  <td class="py-3">
                    <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-neutral-100 dark:bg-white/5 text-neutral-800 dark:text-slate-300 uppercase">
                      {p.sourceType}
                    </span>
                  </td>
                  <td class="py-3">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium uppercase tracking-wider {getStatusBadge(p.contentStatus)}">
                      {p.contentStatus}
                    </span>
                  </td>
                  <td class="py-3 text-right">
                    <a href="/content/{p.id}" class="text-xs font-semibold text-neutral-700 dark:text-slate-300 hover:text-black dark:hover:text-white bg-neutral-100 dark:bg-white/5 px-2.5 py-1 rounded hover:bg-neutral-200 dark:hover:bg-white/10 transition-colors">
                      Open Studio &rarr;
                    </a>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <!-- Right Column: Quick Status & Worker Health -->
    <div class="space-y-6">
      <!-- Quick Workflow Reference -->
      <div class="bg-[#12151C] border border-white/10 rounded-xl p-6">
        <h3 class="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider mb-3">Automated Pipeline</h3>
        <div class="space-y-2.5 text-xs text-slate-400 font-mono">
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-black/10 text-black dark:bg-white/20 dark:text-white flex items-center justify-center font-bold text-[10px]">1</span>
            <span>Add X, Upload, or Text Source</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-black/10 text-black dark:bg-white/20 dark:text-white flex items-center justify-center font-bold text-[10px]">2</span>
            <span>Ingest Source & Detect Video</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-black/10 text-black dark:bg-white/20 dark:text-white flex items-center justify-center font-bold text-[10px]">3</span>
            <span>MiniMax AI Generates Caption</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-black/10 text-black dark:bg-white/20 dark:text-white flex items-center justify-center font-bold text-[10px]">4</span>
            <span>Prepare Studio & Reel Draft</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold text-[10px]">5</span>
            <span>Render Manually, Then Publish</span>
          </div>
        </div>
      </div>

      <!-- Recent Jobs -->
      <div class="bg-[#12151C] border border-white/10 rounded-xl p-6">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Queue Worker</h3>
          <a href="/jobs" class="text-xs text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors">View queue &rarr;</a>
        </div>
        {#if recentJobs.length === 0}
          <p class="text-xs text-slate-500">No background jobs executed yet.</p>
        {:else}
          <div class="space-y-2.5">
            {#each recentJobs as job}
              <div class="flex items-center justify-between text-xs p-2 rounded bg-white/[0.02] border border-white/5">
                <div class="flex flex-col">
                  <span class="font-mono text-slate-200">{job.type}</span>
                  <span class="text-[10px] text-slate-500">{new Date(job.createdAt).toLocaleTimeString()}</span>
                </div>
                <span class="font-semibold text-[10px] uppercase px-2 py-0.5 rounded {job.status === 'completed' ? 'text-emerald-400 bg-emerald-500/10' : job.status === 'failed' ? 'text-white bg-black/80' : 'text-amber-400 bg-amber-500/10'}">
                  {job.status}
                </span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>
