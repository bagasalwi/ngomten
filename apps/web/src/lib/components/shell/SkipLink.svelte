<script lang="ts">
  /**
   * For the keyboard: unseen until Tab reaches it, then a button in the top left corner that jumps
   * past everything before `to` (an element's id, with tabindex="-1").
   */
  let { to, label }: { to: string; label: string } = $props();

  function jump(event: MouseEvent) {
    const target = document.getElementById(to);
    if (!target) return;
    // Focus alone: the address keeps no "#…" that a later reload would scroll to.
    event.preventDefault();
    target.focus();
    target.scrollIntoView();
  }
</script>

<a href="#{to}" onclick={jump} data-testid="skip-{to}"
  class="bg-primary text-primary-foreground sr-only z-[70] rounded-md text-sm font-medium no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-3">{label}</a>
