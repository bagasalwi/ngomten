<script lang="ts">
  import { SIDES, type PartChoice, type PartSize } from "$lib/brand-parts";
  import { ui } from "$lib/ui-classes";
  import BrandUpload from "./BrandUpload.svelte";
  import SizeField from "./SizeField.svelte";

  /**
   * The footer of a design, the same block in every editor: what it shows (the socials, the logo,
   * an own text or picture, or nothing), its size in percent of the design's own size, and its
   * side. A part the design does not read is not passed, so it is not shown.
   */
  let { choices, choice, onchoice, text = "", placeholder = "", maxlength = 60, ontext = undefined, url = "", onurl = undefined, size = undefined, onsize = undefined, position = undefined, onposition = undefined }: {
    choices: PartChoice[];
    choice: string;
    onchoice: (value: string) => void;
    text?: string;
    placeholder?: string;
    maxlength?: number;
    ontext?: (text: string) => void;
    url?: string;
    onurl?: (url: string) => void;
    size?: PartSize;
    onsize?: (next: number) => void;
    position?: string;
    onposition?: (side: string) => void;
  } = $props();
  const uid = $props.id();
</script>

<div class="grid gap-3" data-footer-field>
  <label class="ins-label">Isi footer
    <select class={ui.select} value={choice} onchange={(event) => onchoice(event.currentTarget.value)}>
      {#each choices as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
    </select>
  </label>
  {#if choice === "text" && ontext}
    <label class="ins-label">Teks footer
      <input type="text" class={ui.input} {maxlength} value={text} placeholder={placeholder || "@akun"} oninput={(event) => ontext(event.currentTarget.value)} />
    </label>
  {/if}
  {#if choice === "custom" && onurl}<BrandUpload kind="footer" {url} onchange={onurl} />{/if}
  {#if choice !== "none"}
    {#if size && onsize}<SizeField label="Ukuran footer" value={size.value} min={size.min} max={size.max} step={size.step} factor={size.factor} unit="%" onchange={onsize} />{/if}
    {#if position !== undefined && onposition}
      <div class="ins-label">
        <span id="{uid}-side">Posisi footer</span>
        <div class="seg" role="group" aria-labelledby="{uid}-side">
          {#each SIDES as side (side.value)}<button type="button" aria-pressed={position === side.value} onclick={() => onposition(side.value)}>{side.label}</button>{/each}
        </div>
      </div>
    {/if}
  {/if}
</div>
