<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  /** Sun in light mode, moon in dark: both rendered and swapped by the .dark class, so the server
   *  render (which cannot know the mode) and the browser agree. */
  let { size = 16 }: { size?: number } = $props();
</script>

<Icon name="sun" {size} class="dark:hidden" />
<Icon name="moon" {size} class="hidden dark:block" />
