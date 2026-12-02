<script lang="ts">
  import { page } from "$app/stores";

  /**
   * Font sendiri: the workspace's uploaded fonts as a group of <option>s, for any font <select>
   * (after the built-in choices). Renders nothing when the workspace has none.
   */
  const fonts = $derived(($page.data?.workspaceFonts || []) as Array<{ id: string; name: string }>);
</script>

{#if fonts.length}<optgroup label="Font sendiri">{#each fonts as font (font.id)}<option value={font.id}>{font.name}</option>{/each}</optgroup>{/if}
