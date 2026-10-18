<script lang="ts">
  /** The MokuSocial wordmark: "Moku" in the serif italic, "Social" in the UI sans. Text only, so it follows the text color. */
  let { class: className = "" }: { class?: string } = $props();
</script>

<span class="inline-flex items-baseline leading-none tracking-tight {className}"><span class="font-serif font-semibold italic">Moku</span><span class="font-sans font-normal">Social</span></span>
