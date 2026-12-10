<script lang="ts">
  import PasswordInput from "$lib/components/account/PasswordInput.svelte";
  import { Label } from "$lib/components/ui/label/index.js";

  /** "Password baru" + "Ulangi password baru" (or "Password" + "Ulangi password"), with the rule and the server's field errors. */
  let {
    password = $bindable(""),
    confirmPassword = $bindable(""),
    errors = {},
    idPrefix = "new",
    label = "Password baru",
  }: {
    password?: string;
    confirmPassword?: string;
    errors?: { password?: string; confirmPassword?: string };
    idPrefix?: string;
    label?: string;
  } = $props();

  const length = $derived(password.length);
  const confirmLabel = $derived(`Ulangi ${label.charAt(0).toLowerCase()}${label.slice(1)}`);
</script>

<div class="grid gap-2">
  <Label for="{idPrefix}-password">{label}</Label>
  <PasswordInput id="{idPrefix}-password" bind:value={password} autocomplete="new-password" invalid={Boolean(errors.password)} describedby="{idPrefix}-password-hint" />
  {#if errors.password}
    <p id="{idPrefix}-password-hint" class="text-destructive text-xs" role="alert">{errors.password}</p>
  {:else}
    <p id="{idPrefix}-password-hint" class="text-muted-foreground text-xs">Minimal 12 karakter. Kalimat pendek yang mudah Anda ingat lebih kuat dari kata acak yang pendek.{length ? ` (${length})` : ""}</p>
  {/if}
</div>
<div class="grid gap-2">
  <Label for="{idPrefix}-confirm">{confirmLabel}</Label>
  <PasswordInput id="{idPrefix}-confirm" bind:value={confirmPassword} autocomplete="new-password" invalid={Boolean(errors.confirmPassword)} describedby={errors.confirmPassword ? `${idPrefix}-confirm-error` : undefined} />
  {#if errors.confirmPassword}
    <p id="{idPrefix}-confirm-error" class="text-destructive text-xs" role="alert">{errors.confirmPassword}</p>
  {/if}
</div>
