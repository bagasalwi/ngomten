<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";

  /** Recovery codes, shown once: copy or download them before leaving. */
  let { codes, username }: { codes: string[]; username: string } = $props();

  const text = $derived(`Kode pemulihan Ngomten untuk ${username}\nTiap kode hanya bisa dipakai sekali.\n\n${codes.join("\n")}\n`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Kode pemulihan disalin.");
    } catch {
      toast.error("Tidak bisa menyalin. Download sebagai file saja.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `ngomten-kode-pemulihan-${username}.txt` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<div class="grid gap-4" data-testid="recovery-codes">
  <Alert.Root class="border-amber-500/40">
    <Icon name="alert-triangle" class="text-amber-600 dark:text-amber-400" />
    <Alert.Title>Simpan kode ini sekarang</Alert.Title>
    <Alert.Description>Kalau HP Anda hilang, satu kode ini menggantikan kode dari aplikasi. Kode tidak ditampilkan lagi setelah halaman ini ditutup.</Alert.Description>
  </Alert.Root>
  <ol class="bg-muted grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg p-4 font-mono text-sm">
    {#each codes as code (code)}
      <li>{code}</li>
    {/each}
  </ol>
  <div class="flex flex-wrap gap-2">
    <Button variant="outline" onclick={copy}><Icon name="copy" />Salin</Button>
    <Button variant="outline" onclick={download}><Icon name="download" />Download .txt</Button>
  </div>
</div>
