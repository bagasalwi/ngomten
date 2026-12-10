<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";

  /** A password field with a show/hide button (sign-in, account and password-link forms). */
  let {
    id,
    value = $bindable(""),
    name = undefined,
    autocomplete = "current-password",
    invalid = false,
    describedby = undefined,
    required = true,
    class: className = "h-11",
  }: {
    id: string;
    value?: string;
    name?: string;
    autocomplete?: "current-password" | "new-password";
    invalid?: boolean;
    describedby?: string;
    required?: boolean;
    class?: string;
  } = $props();

  let shown = $state(false);
</script>

<div class="relative">
  <Input {id} {name} type={shown ? "text" : "password"} {required} bind:value {autocomplete} aria-invalid={invalid || undefined} aria-describedby={describedby} class="{className} pr-11" />
  <Button type="button" variant="ghost" size="icon" class="text-muted-foreground absolute top-1/2 right-1 size-9 -translate-y-1/2" onclick={() => (shown = !shown)} aria-label={shown ? "Sembunyikan password" : "Tampilkan password"} aria-pressed={shown} title={shown ? "Sembunyikan password" : "Tampilkan password"}>
    <Icon name={shown ? "eye-off" : "eye"} />
  </Button>
</div>
