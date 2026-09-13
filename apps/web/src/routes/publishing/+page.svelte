<script lang="ts">
  export let data;
  const { publications } = data;
</script>

<div class="space-y-6">
  <div>
    <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Publishing Hub</h1>
    <p class="text-xs text-slate-400 mt-1">Multi-destination dispatch status for Instagram, Facebook, and TikTok.</p>
  </div>

  <div class="bg-[#12151C] border border-white/10 rounded-xl p-6">
    {#if publications.length === 0}
      <div class="py-12 text-center text-slate-500 text-xs">
        No publications scheduled or posted yet. Create an output in a Content Content to publish.
      </div>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead>
            <tr class="text-slate-400 uppercase font-semibold border-b border-white/10 pb-2">
              <th class="py-2.5">Platform</th>
              <th class="py-2.5">Content / Output</th>
              <th class="py-2.5">Status</th>
              <th class="py-2.5">Post ID</th>
              <th class="py-2.5 text-right">Date</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/5">
            {#each publications as pub}
              <tr>
                <td class="py-3 font-bold text-neutral-900 dark:text-white uppercase">{pub.platform}</td>
                <td class="py-3 font-mono text-slate-300">
                  <a href="/content/{pub.contentId}" class="hover:underline text-blue-400">
                    {pub.contentId}
                  </a>
                </td>
                <td class="py-3">
                  <span class="inline-flex px-2 py-0.5 rounded uppercase font-bold text-[10px] {
                    pub.status === 'published' ? 'bg-emerald-500/15 text-emerald-400' :
                    pub.status === 'failed' ? 'bg-red-500/15 text-red-400' :
                    'bg-amber-500/15 text-amber-400'
                  }">
                    {pub.status}
                  </span>
                </td>
                <td class="py-3 font-mono text-slate-400">{pub.externalPostId || "—"}</td>
                <td class="py-3 text-right text-slate-500">{new Date(pub.createdAt).toLocaleDateString()}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
