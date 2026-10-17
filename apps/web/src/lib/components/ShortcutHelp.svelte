<script lang="ts">
  import { GLOBAL_SHORTCUTS, QUICK_ACTIONS } from "$lib/shortcuts";

  let dialog: HTMLDialogElement;
  export function open() { if (!dialog?.open) dialog?.showModal(); }
  export function close() { dialog?.close(); }
</script>

<!-- Native dialog: focus is trapped and Escape closes it. Tabler paints the modal. -->
<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} class="app-dialog" aria-labelledby="shortcut-help-title" on:click={(event) => { if (event.target === dialog) close(); }}>
  <div class="modal-content">
    <div class="modal-header">
      <h2 class="modal-title" id="shortcut-help-title">Pintasan keyboard</h2>
      <button type="button" class="btn-close" on:click={close} aria-label="Tutup"></button>
    </div>
    <div class="modal-body p-0">
      <h3 class="subheader px-4 pt-4 mb-1">Di mana saja</h3>
      <div class="list-group list-group-flush">
        {#each GLOBAL_SHORTCUTS as item}
          <div class="list-group-item d-flex align-items-center justify-content-between gap-4 py-2">
            <span>{item.label}</span>
            <span class="d-flex align-items-center gap-1">{#each item.keys as key, index}{#if index > 0}<span class="text-muted-foreground small">lalu</span>{/if}<kbd>{key}</kbd>{/each}</span>
          </div>
        {/each}
      </div>
      <h3 class="subheader px-4 pt-4 mb-1">Di Dashboard dan Konten</h3>
      <div class="list-group list-group-flush">
        {#each QUICK_ACTIONS as action}
          <div class="list-group-item d-flex align-items-center justify-content-between gap-4 py-2"><span>{action.label}</span><kbd>{action.key.toUpperCase()}</kbd></div>
        {/each}
      </div>
      <p class="text-muted-foreground small px-4 py-4 mb-0">Pintasan tidak aktif saat sedang mengetik di kolom isian.</p>
    </div>
  </div>
</dialog>
