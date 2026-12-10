<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";

  /**
   * A one-time password shown once after an account is created or reset: the login details to copy
   * and a warning that it will not be shown again. Never stored on the page beyond this view.
   */
  let { email, password, name = "" }: { email: string; password: string; name?: string } = $props();

  let copied = $state("");
  const loginUrl = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const message = $derived(`Halo${name ? ` ${name}` : ""}, ini akun Ngomten Anda.\nMasuk: ${loginUrl}\nEmail: ${email}\nPassword sementara: ${password}\nSetelah masuk, Anda langsung diminta membuat password sendiri.`);

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); copied = what; setTimeout(() => (copied = ""), 2000); } catch { copied = ""; }
  }
</script>

<div class="grid gap-3">
  <Alert.Root class="border-amber-500/50">
    <Icon name="lock" />
    <Alert.Title>Password ini hanya ditampilkan sekali</Alert.Title>
    <Alert.Description>Kirim lewat jalur pribadi (DM atau pesan langsung), bukan di grup. Saat masuk pertama kali, pemiliknya diminta membuat password sendiri.</Alert.Description>
  </Alert.Root>
  <div class="bg-muted grid gap-1 rounded-lg border p-3">
    <span class="text-muted-foreground text-xs">Email</span>
    <span class="font-mono text-sm break-all">{email}</span>
    <span class="text-muted-foreground mt-2 text-xs">Password sementara</span>
    <div class="flex items-center gap-2">
      <code class="font-mono text-base tracking-wide select-all">{password}</code>
      <Button variant="ghost" size="icon-sm" class="ms-auto" aria-label="Salin password" onclick={() => copy(password, "password")}><Icon name={copied === "password" ? "check" : "copy"} size={15} /></Button>
    </div>
  </div>
  <Button variant="outline" onclick={() => copy(message, "message")}><Icon name={copied === "message" ? "check" : "copy"} size={15} />{copied === "message" ? "Pesan login tersalin" : "Salin pesan login"}</Button>
</div>
