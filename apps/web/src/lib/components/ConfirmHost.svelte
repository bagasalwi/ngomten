<script lang="ts">
  import * as AlertDialog from "$lib/components/ui/alert-dialog/index.js";
  import { confirmState, settleConfirm, type ConfirmOptions } from "$lib/confirm.svelte";

  // Keep the last request while the dialog animates out.
  let shown = $state<ConfirmOptions>({ title: "" });
  $effect(() => { if (confirmState.current) shown = confirmState.current; });
</script>

<AlertDialog.Root open={Boolean(confirmState.current)} onOpenChange={(open) => { if (!open) settleConfirm(false); }}>
  <AlertDialog.Content data-testid="confirm-dialog">
    <AlertDialog.Header>
      <AlertDialog.Title>{shown.title}</AlertDialog.Title>
      {#if shown.description}<AlertDialog.Description>{shown.description}</AlertDialog.Description>{/if}
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel data-testid="confirm-cancel" onclick={() => settleConfirm(false)}>{shown.cancelLabel || "Batal"}</AlertDialog.Cancel>
      <AlertDialog.Action data-testid="confirm-action" variant={shown.destructive ? "destructive" : "default"} onclick={() => settleConfirm(true)}>{shown.confirmLabel || "Lanjutkan"}</AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
