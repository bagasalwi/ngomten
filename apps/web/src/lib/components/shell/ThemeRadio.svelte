<script lang="ts">
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import { resetMode, setMode, userPrefersMode } from "mode-watcher";

  function choose(value: string) {
    if (value === "system") resetMode();
    else setMode(value as "light" | "dark");
  }
</script>

<DropdownMenu.RadioGroup value={userPrefersMode.current ?? "system"} onValueChange={choose}>
  <DropdownMenu.RadioItem value="light"><Icon name="sun" />Terang</DropdownMenu.RadioItem>
  <DropdownMenu.RadioItem value="dark"><Icon name="moon" />Gelap</DropdownMenu.RadioItem>
  <DropdownMenu.RadioItem value="system"><Icon name="monitor" />Sistem</DropdownMenu.RadioItem>
</DropdownMenu.RadioGroup>
