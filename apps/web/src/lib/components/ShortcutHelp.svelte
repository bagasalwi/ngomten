<script lang="ts">
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { page } from "$app/stores";
  import { GLOBAL_SHORTCUTS, QUICK_ACTIONS } from "$lib/shortcuts";
  import { EDITOR_SHORTCUTS } from "$lib/editor-keys";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  // Antrian proses (J) is the App Admin's page.
  const sections = $derived([
    { title: "Di mana saja", rows: GLOBAL_SHORTCUTS },
    { title: "Di editor Reels", rows: EDITOR_SHORTCUTS },
    { title: "Di Dashboard dan Konten", rows: QUICK_ACTIONS.filter((action) => action.id !== "queue" || $page.data?.isAppAdmin).map((action) => ({ label: action.label, keys: [action.key.toUpperCase()] })) },
  ]);
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Pintasan keyboard</Dialog.Title>
      <Dialog.Description>Pintasan tidak aktif saat sedang mengetik di kolom isian.</Dialog.Description>
    </Dialog.Header>
    <div class="grid max-h-[60vh] gap-4 overflow-y-auto">
      {#each sections as section (section.title)}
        <section class="grid gap-2">
          <h3 class="text-muted-foreground text-xs font-medium">{section.title}</h3>
          <ul class="divide-y rounded-lg border text-sm">
            {#each section.rows as row (row.label)}
              <li class="flex items-center justify-between gap-4 px-3 py-2">
                <span>{row.label}</span>
                <span class="flex items-center gap-1">
                  {#each row.keys as key, index (index)}
                    {#if index > 0}<span class="text-muted-foreground text-xs">lalu</span>{/if}<Kbd>{key}</Kbd>
                  {/each}
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  </Dialog.Content>
</Dialog.Root>
