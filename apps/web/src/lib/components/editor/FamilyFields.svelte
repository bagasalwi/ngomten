<script lang="ts">
  import type { CahayaRows, FamilyFieldLabels, FamilyPageEditor, FamilyRow } from "@ngomten/template-engine";
  import Icon from "$lib/components/Icon.svelte";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";

  /**
   * What a Cahaya or Arcade page takes besides its title, second text and credit: how it is arranged
   * (a carousel's content page), its number or score, one more short line and its rows (a timeline,
   * platforms, pros and cons, poll options). `editor` is the page's own list (familyPageEditor).
   */
  let { editor, content, numberPlaceholder = "", onfield, onrows, onpage }: {
    editor: FamilyPageEditor;
    content: Record<string, any>;
    /** The number the page counts by itself. */
    numberPlaceholder?: string;
    onfield: (key: "nkNumber" | "nkExtra", value: string) => void;
    onrows: (rows: FamilyRow[]) => void;
    onpage: (key: "chPage" | "arPage", value: string) => void;
  } = $props();

  const fields: FamilyFieldLabels = $derived(editor.fields);
  const rows: CahayaRows | null = $derived(editor.rows);
  /** The stored rows, with empty ones up to the fewest the page needs. */
  const shown: FamilyRow[] = $derived.by(() => {
    if (!rows) return [];
    const stored = (Array.isArray(content.stats) ? content.stats : []).slice(0, rows.max).map((row: any) => ({ value: String(row?.value ?? ""), label: String(row?.label ?? "") }));
    return [...stored, ...Array.from({ length: Math.max(0, rows.min - stored.length) }, () => ({ value: rows.sign ? "+" : "", label: "" }))];
  });
  const change = (index: number, patch: Partial<FamilyRow>) => onrows(shown.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  /** The columns: a short value beside the name, or the name alone. */
  const columns = $derived(!rows?.value ? "grid-cols-[minmax(0,1fr)_auto]" : rows.sign ? "grid-cols-[6.5rem_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]");
  const any = $derived(Boolean(editor.pages || fields.number || fields.extra || rows));
</script>

{#if any}
  <section class="ins-section" data-task="teks" data-testid="family-fields">
    <div class="ins-heading"><h3>Isi khusus halaman ini</h3></div>
    {#if editor.pages}
      {@const pages = editor.pages}
      <label for="family-page" class="ins-label">Tata letak halaman
        <select id="family-page" class={ui.select} value={pages.value} onchange={(event) => onpage(pages.key, event.currentTarget.value)}>
          {#each pages.options as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
        </select>
      </label>
    {/if}
    {#if fields.number}
      <label for="family-number" class="ins-label">{fields.number}
        <input id="family-number" type="text" maxlength="12" class={ui.input} value={content.nkNumber || ""} placeholder={numberPlaceholder || fields.numberPlaceholder || ""} oninput={(event) => onfield("nkNumber", event.currentTarget.value)} />
        {#if fields.numberHint}<span class="text-muted-foreground text-xs">{fields.numberHint}</span>{/if}
      </label>
    {/if}
    {#if fields.extra}
      <label for="family-extra" class="ins-label">{fields.extra}
        <input id="family-extra" type="text" maxlength="60" class={ui.input} value={content.nkExtra || ""} placeholder={fields.extraPlaceholder || ""} oninput={(event) => onfield("nkExtra", event.currentTarget.value)} />
      </label>
    {/if}
    {#if rows}
      <div class="ins-label" role="group" aria-label={rows.title}>
        <span class="ins-label-row"><span>{rows.title}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{shown.length}/{rows.max}</span></span>
        {#each shown as row, index (index)}
          <div class="grid items-center gap-2 {columns}">
            {#if rows.sign}
              <select class={ui.select} aria-label={`${rows.value} ${index + 1}`} value={row.value === "-" ? "-" : "+"} onchange={(event) => change(index, { value: event.currentTarget.value })}><option value="+">Plus</option><option value="-">Minus</option></select>
            {:else if rows.value}
              <input type="text" maxlength="16" class={ui.input} aria-label={`${rows.value} ${index + 1}`} value={row.value} placeholder={rows.valuePlaceholder || rows.value} oninput={(event) => change(index, { value: event.currentTarget.value })} />
            {/if}
            <input type="text" maxlength="60" class={ui.input} aria-label={`${rows.label} ${index + 1}`} value={row.label} placeholder={rows.labelPlaceholder || rows.label} oninput={(event) => change(index, { label: event.currentTarget.value })} />
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Hapus ${rows.label.toLowerCase()} ${index + 1}`} disabled={shown.length <= rows.min} onclick={() => onrows(shown.filter((_, i) => i !== index))}><Icon name="close" size={15} /></button>
          </div>
        {/each}
        {#if shown.length < rows.max}
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} onclick={() => onrows([...shown, { value: rows.sign ? "+" : "", label: "" }])}><Icon name="plus" size={14} />{rows.add}</button>
        {/if}
        {#if rows.value && !rows.sign && /nilai|bar/i.test(rows.value)}<span class="text-muted-foreground text-xs">Isi sendiri. AI tidak mengisi nilai.</span>{/if}
      </div>
    {/if}
  </section>
{/if}
