<script lang="ts" module>
  /** An image the picker can offer: a content asset (upload or video frame). */
  export interface PickerImage { id: string; url: string; label: string }
  export interface PickerCrop { x: number; y: number; zoom?: number }
  /** "Cari gambar": pictures from the web for the page being edited (the editor passes the two calls). */
  export interface ImagePickerSearch {
    /** Pictures for the words; null asks the AI to write them from the page. */
    find: (query: string | null) => Promise<{ query: string; byAI: boolean; images: import("@mokusocial/shared").FoundImage[]; message?: string }>;
    /** The picked picture joins the content's images and fills the slot. */
    use: (image: import("@mokusocial/shared").FoundImage) => Promise<void>;
  }
  /** "Pustaka": the workspace's reusable pictures (Aset → Pustaka); the editor passes the call that takes one. */
  export interface ImagePickerLibrary {
    /** The picked picture is copied into the content's images and fills the slot. */
    use: (image: import("$lib/asset-library").LibraryImage) => Promise<void>;
  }
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import FocusPad from "./FocusPad.svelte";
  import ImageSearch from "./ImageSearch.svelte";
  import { transferImages } from "$lib/image-slots";
  import { listLibraryImages, type LibraryImage } from "$lib/asset-library";
  import { cn } from "$lib/utils.js";

  /**
   * The one image picker of every editor: a dialog on desktop, a bottom sheet on phones.
   * Upload (camera on phones, files, paste or drop on desktop), pick an image of the content,
   * then place it (drag + zoom) when the template keeps a focus point for it.
   * With `search` it also finds pictures on the web ("Cari gambar dengan AI"): the AI writes the
   * search words from the page, the results show their size and site, and a click takes one.
   * With `library` the grid has a second view, "Pustaka": the workspace's reusable pictures.
   * With `libraryOnly` (the template builder, which has no content) Pustaka is the only grid.
   */
  let {
    open = $bindable(false),
    title,
    description = "",
    images,
    selectedId = "",
    onPick,
    onUpload,
    onRemove = undefined,
    removeLabel = "Tanpa gambar",
    crop = null,
    onCrop = undefined,
    cropAspect = 4 / 5,
    accept = "image/png,image/jpeg,image/webp",
    uploadLabel = "Unggah gambar",
    emptyText = "Belum ada gambar di konten ini.",
    search = null,
    library = null,
    libraryOnly = false,
  }: {
    open?: boolean;
    title: string;
    description?: string;
    images: PickerImage[];
    selectedId?: string;
    onPick: (id: string) => void | Promise<void>;
    onUpload: (file: File) => Promise<void>;
    onRemove?: () => void | Promise<void>;
    removeLabel?: string;
    crop?: PickerCrop | null;
    onCrop?: (value: PickerCrop) => void;
    cropAspect?: number;
    accept?: string;
    uploadLabel?: string;
    emptyText?: string;
    search?: ImagePickerSearch | null;
    library?: ImagePickerLibrary | null;
    libraryOnly?: boolean;
  } = $props();

  let busy = $state(false);
  let error = $state("");
  let dragging = $state(false);
  let mod = $state("Ctrl");
  let fileInput: HTMLInputElement | undefined = $state();
  let cameraInput: HTMLInputElement | undefined = $state();

  const selected = $derived(images.find((image) => image.id === selectedId));
  // With a focus point the picker stays open after a choice, so the image can be placed.
  const placeable = $derived(Boolean(crop && onCrop && selected));

  onMount(() => { if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) mod = "⌘"; });
  $effect(() => { if (open) error = ""; });

  // "Cari gambar dengan AI" (ImageSearch.svelte): open in place of the upload box and the content's images.
  let searching = $state(false);

  // "Pustaka": loaded when first opened, searched by file name.
  let source = $state<"content" | "library">("content");
  let libraryImages = $state<LibraryImage[] | null>(null);
  let libraryQuery = $state("");
  let libraryError = $state("");
  let takingId = $state("");
  let libraryTimer: ReturnType<typeof setTimeout>;
  let libraryRequest = 0;
  async function loadLibrary() {
    const request = ++libraryRequest;
    libraryError = "";
    try {
      const found = await listLibraryImages(libraryQuery);
      if (request === libraryRequest) libraryImages = found;
    } catch (e) {
      if (request === libraryRequest) { libraryImages = []; libraryError = e instanceof Error && e.message ? e.message : "Pustaka belum bisa dibuka. Coba lagi."; }
    }
  }
  function showSource(next: "content" | "library") {
    source = next;
    if (next === "library" && libraryImages === null) void loadLibrary();
  }
  function onLibrarySearch() {
    clearTimeout(libraryTimer);
    libraryTimer = setTimeout(() => void loadLibrary(), 300);
  }
  async function takeFromLibrary(image: LibraryImage) {
    if (!library || takingId) return;
    takingId = image.id;
    error = "";
    try {
      await library.use(image);
      if (!libraryOnly) source = "content";
      if (!crop || !onCrop) open = false;
    } catch (e) {
      error = e instanceof Error && e.message ? e.message : "Gambar belum bisa dipakai. Coba lagi.";
    } finally {
      takingId = "";
    }
  }
  // Each opening starts on the content's own images, with a fresh Pustaka list.
  $effect(() => {
    if (!open) return;
    source = libraryOnly ? "library" : "content";
    libraryImages = null;
    libraryQuery = "";
    if (libraryOnly) untrack(() => void loadLibrary());
  });

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    busy = true;
    error = "";
    try {
      await onUpload(file);
      searching = false;
      if (!crop || !onCrop) open = false;
    } catch (e) {
      error = e instanceof Error && e.message ? e.message : "Gambar gagal diunggah. Coba lagi.";
    } finally {
      busy = false;
    }
  }

  async function pick(id: string) {
    error = "";
    try {
      await onPick(id);
      if (!crop || !onCrop) open = false;
    } catch (e) {
      error = e instanceof Error && e.message ? e.message : "Gambar belum bisa dipakai. Coba lagi.";
    }
  }

  function fromInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    void upload(file);
  }

  // Paste while the picker is open uploads into it (and nowhere else).
  $effect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && (target as HTMLInputElement).type === "text"))) return;
      const files = transferImages(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void upload(files[0]);
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  });
</script>

<Dialog.Root bind:open onOpenChange={(value) => { if (!value) searching = false; }}>
  <Dialog.Content
    data-image-slot-keep
    class="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-3xl max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:p-5"
    ondragover={(event) => { event.preventDefault(); dragging = true; }}
    ondragleave={() => (dragging = false)}
    ondrop={(event) => { event.preventDefault(); dragging = false; void upload(transferImages(event.dataTransfer)[0]); }}
  >
    <Dialog.Header>
      <Dialog.Title>{title}</Dialog.Title>
      {#if description}<Dialog.Description>{description}</Dialog.Description>{/if}
    </Dialog.Header>

    {#if searching && search}
    <ImageSearch {search} onBack={() => (searching = false)} onTaken={() => { searching = false; if (!crop || !onCrop) open = false; }} />
    {:else}
    <div class={cn("grid gap-2 rounded-xl border border-dashed p-3 transition-colors", dragging ? "border-foreground bg-muted" : "border-input")}>
      <div class={cn("grid grid-cols-2 gap-2", search ? "pointer-fine:grid-cols-2" : "pointer-fine:grid-cols-1")}>
        <button type="button" class={buttonVariants({ class: "h-12 pointer-fine:hidden" })} disabled={busy} onclick={() => cameraInput?.click()}><Icon name="camera" />Ambil foto</button>
        <button type="button" class={buttonVariants({ variant: "outline", class: "h-12" })} disabled={busy} onclick={() => fileInput?.click()}>
          {#if busy}<Icon name="loader" class="is-spinning" />Mengunggah…{:else}<Icon name="upload" />{uploadLabel}{/if}
        </button>
        {#if search}
          <button type="button" class={buttonVariants({ variant: "outline", class: "col-span-2 h-12 pointer-fine:col-span-1" })} disabled={busy} onclick={() => { error = ""; searching = true; }} data-testid="image-search-open"><Icon name="sparkles" />Cari gambar dengan AI</button>
        {/if}
      </div>
      <p class="text-muted-foreground hidden text-center text-xs pointer-fine:block">atau seret file ke sini · tempel dengan {mod}+V</p>
      <input bind:this={fileInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" {accept} onchange={fromInput} />
      <input bind:this={cameraInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="image/*" capture="environment" onchange={fromInput} />
    </div>
    {#if error}<p class="text-destructive -mt-2 text-sm" role="alert">{error}</p>{/if}

    <div class={cn("grid gap-5", placeable && "sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-start")}>
    <section class="grid gap-2" aria-label={source === "library" ? "Pustaka" : "Gambar di konten ini"}>
      <div class="flex min-h-8 items-center gap-2">
        {#if library && !libraryOnly}
          <div class="bg-muted inline-flex h-8 items-center rounded-lg p-[3px]" role="group" aria-label="Sumber gambar">
            {#each [["content", "Di konten ini"], ["library", "Pustaka"]] as const as [key, label] (key)}
              <button type="button" aria-pressed={source === key} onclick={() => showSource(key)} data-testid={`picker-source-${key}`}
                class="text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground focus-visible:ring-ring/50 inline-flex h-full items-center rounded-md px-2.5 text-sm font-medium outline-none focus-visible:ring-[3px] aria-pressed:shadow-sm">{label}</button>
            {/each}
          </div>
          <span class="flex-1"></span>
        {:else}
          <h3 class="flex-1 text-sm font-medium">{libraryOnly ? "Pustaka" : "Gambar di konten ini"}</h3>
        {/if}
        {#if onRemove && selectedId && source === "content"}
          <Button variant="ghost" size="sm" onclick={async () => { await onRemove?.(); open = false; }}>{removeLabel}</Button>
        {/if}
      </div>
      {#if source === "library"}
        <div class="relative">
          <Icon name="search" size={15} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
          <input type="text" bind:value={libraryQuery} oninput={onLibrarySearch} placeholder="Cari nama file di Pustaka…" aria-label="Cari di Pustaka" autocomplete="off"
            class="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border pr-3 pl-8 text-sm outline-none focus-visible:ring-[3px]" />
        </div>
        {#if libraryError}
          <p class="text-destructive py-2 text-sm" role="alert">{libraryError}</p>
        {:else if libraryImages === null}
          <p class="text-muted-foreground flex items-center justify-center gap-2 py-4 text-sm"><Icon name="loader" size={14} class="is-spinning" />Membuka Pustaka…</p>
        {:else if libraryImages.length}
          <div class={cn("grid grid-cols-3 gap-2", !placeable && "sm:grid-cols-4")} data-testid="picker-library">
            {#each libraryImages as image (image.id)}
              <button type="button" disabled={Boolean(takingId)} aria-label={`Pakai ${image.name} dari Pustaka`} onclick={() => takeFromLibrary(image)}
                class="group bg-muted relative aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
                <img src={image.thumbnailUrl} alt="" loading="lazy" class="size-full object-cover" />
                <span class="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] font-medium text-white">{image.name}</span>
                {#if takingId === image.id}<span class="bg-background/80 absolute inset-0 grid place-items-center"><Icon name="loader" class="is-spinning" /></span>{/if}
              </button>
            {/each}
          </div>
        {:else}
          <p class="text-muted-foreground py-4 text-center text-sm">{libraryQuery.trim() ? "Tidak ada gambar dengan nama itu di Pustaka." : libraryOnly ? "Pustaka belum punya gambar. Unggah gambar pertama di atas." : "Pustaka belum punya gambar. Unggah dari halaman Aset → Pustaka."}</p>
        {/if}
      {:else if images.length}
        <div class={cn("grid grid-cols-3 gap-2", !placeable && "sm:grid-cols-4")}>
          {#each images as image (image.id)}
            <button
              type="button"
              class={cn("group bg-muted relative aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50", image.id === selectedId && "ring-foreground ring-2")}
              aria-pressed={image.id === selectedId}
              aria-label={`Pakai ${image.label}`}
              onclick={() => pick(image.id)}
            >
              <img src={image.url} alt="" loading="lazy" class="size-full object-cover" />
              <span class="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] font-medium text-white">{image.label}</span>
              {#if image.id === selectedId}<span class="bg-foreground text-background absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full"><Icon name="check" size={12} /></span>{/if}
            </button>
          {/each}
        </div>
      {:else}
        <p class="text-muted-foreground py-4 text-center text-sm">{emptyText}</p>
      {/if}
    </section>

    {#if placeable && selected && crop && onCrop}
      <FocusPad src={selected.url} x={crop.x} y={crop.y} zoom={crop.zoom} aspect={cropAspect} label={title} onChange={onCrop} />
    {/if}
    </div>
    {/if}

    <Dialog.Footer class="max-sm:sticky max-sm:-bottom-5 max-sm:-mx-5 max-sm:border-t max-sm:bg-popover max-sm:px-5 max-sm:py-3">
      <Button class="max-sm:h-11 max-sm:w-full" onclick={() => (open = false)}>Selesai</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
