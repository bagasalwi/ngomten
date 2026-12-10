<script lang="ts">
  /**
   * "Versi latar gelap" under a logo (Brand → Identitas, Siapkan workspace): a version of the logo
   * that designs with a dark page draw instead (brandLogos onDark). Made from the logo in one click
   * (its dark parts turned white, other colours kept) or uploaded. A logo that would disappear on a
   * dark page (transparent background, dark colours) gets the button first and a short note.
   */
  import Icon from "$lib/components/Icon.svelte";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { uploadBrandingImage } from "$lib/brand-kits";
  import { lightLogoFile, logoOnDark } from "$lib/logo-palette";
  import { cn } from "$lib/utils.js";

  let {
    logoUrl,
    darkUrl = $bindable(""),
    label,
    category,
    onError,
  }: { logoUrl: string; darkUrl?: string; label: string; category: string; onError: (message: string) => void } = $props();

  let busy = $state("");
  let tone = $state<"hilang" | "terlihat" | null>(null);
  $effect(() => {
    const url = logoUrl;
    tone = null;
    if (url) void logoOnDark(url).then((result) => { if (url === logoUrl) tone = result; });
  });
  const needsDark = $derived(tone === "hilang" && !darkUrl);

  async function store(file: File, kind: string) {
    busy = kind;
    onError("");
    try {
      darkUrl = await uploadBrandingImage(file, category);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Logo gagal disimpan. Coba lagi.");
    } finally {
      busy = "";
    }
  }
  async function makeLight() {
    busy = "light";
    try {
      await store(await lightLogoFile(logoUrl), "light");
    } catch (error) {
      busy = "";
      onError(error instanceof Error ? error.message : "Versi terang gagal dibuat.");
    }
  }
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) await store(file, "upload");
  }
</script>

<div class={cn("grid gap-2 rounded-md border p-2.5", needsDark ? "border-amber-500/50 bg-amber-500/5" : "border-dashed")} data-testid={`logo-dark-${category}`}>
  <div class="flex min-w-0 items-center gap-2">
    {#if darkUrl}
      <span class="flex h-8 w-16 shrink-0 items-center justify-center rounded border bg-neutral-900 p-1"><img class="max-h-full max-w-full object-contain" src={darkUrl} alt={`${label} untuk latar gelap`} /></span>
    {/if}
    <span class="grid min-w-0 gap-0.5">
      <span class="text-sm font-medium">Versi latar gelap</span>
      <span class="text-muted-foreground text-xs">
        {#if needsDark}<Icon name="alert-triangle" size={12} class="me-1 inline text-amber-600 dark:text-amber-400" />Logo ini sulit terlihat di latar gelap. Buat versi terangnya.
        {:else if darkUrl}Dipakai di desain berlatar gelap.
        {:else}Opsional. Dipakai di desain berlatar gelap, misalnya Cinema dan Kutipan.{/if}
      </span>
    </span>
  </div>
  <div class="flex flex-wrap gap-2">
    <Button size="sm" variant={needsDark ? "default" : "outline"} onclick={makeLight} disabled={!!busy} title="Bagian logo yang gelap dijadikan putih; warna lain tetap.">
      <Icon name="sparkles" size={15} />{busy === "light" ? "Membuat…" : darkUrl ? "Buat ulang versi terang" : "Buat versi terang"}
    </Button>
    <label class={buttonVariants({ variant: "outline", size: "sm" })}>
      <Icon name="upload" size={15} />{busy === "upload" ? "Mengunggah…" : "Unggah"}
      <input class="sr-only" type="file" accept="image/png,image/webp,image/svg+xml" aria-label={`Unggah ${label.toLowerCase()} untuk latar gelap`} disabled={!!busy} onchange={upload} />
    </label>
    {#if darkUrl}<Button variant="ghost" size="sm" onclick={() => (darkUrl = "")}>Hapus</Button>{/if}
  </div>
</div>
