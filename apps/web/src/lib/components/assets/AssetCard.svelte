<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { cn } from "$lib/utils.js";
  import { downloadHref, formatBytes, formatDay, formatSeconds, isRenderFile, roleLabel, typeLabel, type AssetFile } from "$lib/asset-files";

  /**
   * One file of the Aset page: the picture opens Detail, the checkbox joins the bulk bar, and
   * the row under the name holds Download plus a "⋯" menu (DESIGN.md → Aset). On a phone it is the
   * picture alone, as in a phone's own gallery: what it is and how long stand on it, the rest is in
   * Detail. While `picking` a tap ticks it.
   */
  let { file, selected = false, picking = false, busy = false, onselect, onopen, onrename, onmove, onsave, ondelete }: {
    file: AssetFile;
    selected?: boolean;
    /** Phones, "Pilih beberapa": the tick boxes show. */
    picking?: boolean;
    busy?: boolean;
    onselect: (checked: boolean) => void;
    onopen: () => void;
    onrename: () => void;
    onmove?: () => void;
    onsave?: () => void;
    ondelete: () => void;
  } = $props();

  let broken = $state(false);
  const length = $derived(file.type === "video" || file.type === "audio" ? formatSeconds(file.duration) : "");
  const facts = $derived([file.isStored ? formatBytes(file.sizeBytes) : "", length, formatDay(file.createdAt)].filter(Boolean).join(" · "));
  /** On the picture of a phone's tile; a Pustaka file has its name under it instead. */
  const caption = $derived(!file.isStored ? "File hilang" : file.source === "library" ? "" : roleLabel(file.role));
</script>

<article class={cn("box-flush group/asset relative flex flex-col max-md:rounded-lg", selected && "border-foreground ring-foreground ring-1", !file.isStored && "opacity-60")} data-asset={file.id}>
  <button type="button" onclick={() => (picking ? onselect(!selected) : onopen())} class="bg-muted text-muted-foreground focus-visible:ring-ring/50 relative grid aspect-square place-items-center overflow-hidden outline-none focus-visible:ring-[3px] focus-visible:ring-inset md:aspect-[4/3] md:border-b" aria-label={`${picking ? "Pilih" : "Lihat detail"} ${file.name}`}>
    {#if file.thumbnailUrl && !broken}
      <img src={file.thumbnailUrl} alt="" loading="lazy" decoding="async" class="size-full object-cover" onerror={() => (broken = true)} />
      {#if file.type === "video"}<span class={cn("bg-background/85 text-foreground absolute right-2 bottom-2 grid size-7 place-items-center rounded-full backdrop-blur", length && "max-md:hidden")}><Icon name="play" size={13} /></span>{/if}
    {:else}
      <span class="grid justify-items-center gap-1 px-1.5 max-md:pb-4">
        <Icon name={file.type === "video" ? "film" : file.type === "image" ? "image" : file.type === "audio" ? "music" : "assets"} size={28} />
        {#if file.isStored && file.source === "content"}<span class="line-clamp-2 text-xs break-all md:hidden">{file.name}</span>{/if}
      </span>
    {/if}
    {#if !file.isStored}<Badge variant="outline" class="bg-background/90 text-destructive border-destructive/40 absolute right-2 bottom-2 backdrop-blur max-md:hidden">File hilang</Badge>{/if}
    {#if caption || length}<span class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-1.5 pt-6 pb-1 text-xs leading-tight text-white tabular-nums md:hidden"><span class="truncate">{caption}</span>{#if length}<span class="shrink-0">{length}</span>{/if}</span>{/if}
  </button>
  <!-- Over the picture, outside the button: a checkbox inside a button is not valid. -->
  <span class={cn("bg-background/90 absolute top-2 left-2 grid size-7 place-items-center rounded-md border backdrop-blur transition-opacity max-md:top-1.5 max-md:left-1.5", !picking && "max-md:hidden", !selected && "md:opacity-0 md:group-hover/asset:opacity-100 md:group-focus-within/asset:opacity-100")}>
    <Checkbox bind:checked={() => selected, (value) => onselect(value === true)} aria-label={`Pilih ${file.name}`} class="after:-inset-2" />
  </span>

  {#if file.source === "library"}<span class="truncate px-1.5 py-1 text-xs md:hidden" title={file.name}>{file.name}</span>{/if}

  <div class="flex flex-1 flex-col gap-1 p-3 max-md:hidden">
    <div class="text-muted-foreground flex justify-between gap-2 text-xs">
      <span class={cn("truncate", isRenderFile(file) && "text-emerald-700 dark:text-emerald-400")}>{file.source === "library" ? file.folder || "Tanpa koleksi" : roleLabel(file.role)}</span>
      <span class="shrink-0">{typeLabel(file.type)}</span>
    </div>
    <strong class="truncate text-sm font-medium" title={file.name}>{file.name}</strong>
    <span class="text-muted-foreground truncate text-xs tabular-nums">{facts}</span>
    {#if file.contentId}
      <a href="/content/{file.contentId}" class="text-muted-foreground hover:text-foreground truncate text-xs underline-offset-2 hover:underline" title={file.contentTitle || ""}>{file.contentTitle}</a>
    {/if}
    <div class="mt-auto flex items-center gap-1 pt-2">
      {#if file.isStored}
        <a href={downloadHref(file)} download={file.name} class={buttonVariants({ variant: "outline", size: "sm", class: "flex-1" })} aria-label={`Download ${file.name}`}><Icon name="download" />Download</a>
      {:else}
        <span class="text-muted-foreground flex-1 text-xs">Datanya ada, filenya tidak.</span>
      {/if}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon-sm", class: "text-muted-foreground" })} aria-label={`Opsi ${file.name}`} disabled={busy}>
          <Icon name={busy ? "loader" : "more"} class={busy ? "animate-spin" : ""} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" class="w-52">
          <DropdownMenu.Item onSelect={onopen}><Icon name="eye" />Lihat detail</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={onrename}><Icon name="edit" />Ganti nama</DropdownMenu.Item>
          {#if onmove}<DropdownMenu.Item onSelect={onmove}><Icon name="folder" />Pindahkan ke koleksi</DropdownMenu.Item>{/if}
          {#if onsave}<DropdownMenu.Item onSelect={onsave}><Icon name="assets" />Simpan ke Pustaka</DropdownMenu.Item>{/if}
          {#if file.contentId}<DropdownMenu.Item onSelect={() => (location.href = `/content/${file.contentId}`)}><Icon name="external-link" />Buka kontennya</DropdownMenu.Item>{/if}
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" onSelect={ondelete}><Icon name="trash" />Hapus</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  </div>
</article>
