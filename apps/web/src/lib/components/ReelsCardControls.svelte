<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import TimeWindowFields from "./TimeWindowFields.svelte";
  import DesignField from "./DesignField.svelte";
  import FooterField from "./editor/FooterField.svelte";
  import LogoField from "./editor/LogoField.svelte";
  import { FOOTER_CHOICES_ALL, LOGO_CHOICES_ALL, designPart, footerIsText, isBrandField } from "$lib/brand-parts";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import CategoryThemePicker from "./CategoryThemePicker.svelte";
  import { CATEGORY_THEMES, type CategoryTheme } from "$lib/category-themes";
  import { createEventDispatcher } from "svelte";
  import { REELS_CAPTION_ZONE, REELS_CARD_FIELDS, REELS_SAFE_CARD_BOTTOM, resolveReelsCard } from "@ngomten/template-engine";
  import { reelsCardPartForGroup, reelsCardSelection } from "$lib/card-reels-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  export let value: Record<string, any>;
  export let section: "style" | "media" | "timing" | "logo-timing" = "style";
  const dispatch = createEventDispatcher();
  const workspaceBrand = useWorkspaceBrand();
  $: config = resolveReelsCard(value);
  // Horizontal media offset lives with size and position in the editor's "Bingkai video" section.
  // The logo and the footer have the shared blocks; their finer settings stay in the groups below.
  // The Tweet card draws no footer.
  $: footerAsText = footerIsText(config.footerType, $workspaceBrand);
  $: fields = REELS_CARD_FIELDS.filter(f => f.key !== "mediaOffsetX" && !isBrandField(f, footerAsText) && !(f.group === "Footer" && config.cardStyle === "tweet") && (section === "media" ? f.group === "Media" : f.group !== "Media"));
  $: logo = designPart("logo", REELS_CARD_FIELDS, config)!;
  $: footer = designPart("footer", REELS_CARD_FIELDS, config, footerAsText)!;
  // A text footer without a text draws nothing on the card: it starts as the brand's own handle.
  const footerPatch = (footerType: string) => ({ footerType, ...(footerType === "text" && !String(config.watermark || "").trim() ? { watermark: $workspaceBrand.instagram } : {}) });
  $: groups = [...new Set(fields.map(f => f.group))];
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  function patch(next: Record<string, unknown>) { dispatch("change", { ...value, ...next }); }
  // Tema kategori: the card's badge always has a background and its corner stops at 50 px.
  const badgeThemes = CATEGORY_THEMES.filter((theme) => theme.backgroundEnabled);
  const badgeRadius = (theme: CategoryTheme) => Math.min(theme.backgroundRadius, 50);
  // The card's own starting badge (black on the brand yellow) is the Classic theme's look.
  const badgeDefault = (key: string) => REELS_CARD_FIELDS.find((field) => field.key === key)?.default;
  $: badgeIsDefault = ["categoryColor", "categoryBg", "badgeRadius"].every((key) => String(config[key]).toUpperCase() === String(badgeDefault(key)).toUpperCase());
  $: activeBadgeTheme = badgeIsDefault ? "classic" : badgeThemes.find((theme) => String(config.categoryColor).toUpperCase() === theme.color && String(config.categoryBg).toUpperCase() === theme.backgroundColor && Number(config.badgeRadius) === badgeRadius(theme))?.id;
  function applyBadgeTheme(theme: CategoryTheme) { dispatch("change", { ...value, categoryColor: theme.color, categoryBg: theme.backgroundColor, badgeRadius: badgeRadius(theme) }); }
</script>

<!-- Focusing a field selects the element it sizes in the preview (the card for timing and text groups). -->
<div class="ins-section" data-task={section === "timing" ? "kartu" : section === "logo-timing" ? "logo" : undefined} on:focusin={() => { if (section === "timing") reelsCardSelection.set("card"); if (section === "logo-timing") reelsCardSelection.set("logo"); }}>
  {#if section === "logo-timing"}
    {@const whole = config.logoStartSeconds === 0 && config.logoDurationSeconds === null}
    <LogoField choices={LOGO_CHOICES_ALL} choice={config.logoType} onchoice={(logoType) => patch({ logoType })} url={config.customLogoUrl || ""} onurl={(customLogoUrl) => patch({ customLogoUrl })}
      size={logo.size} onsize={(logoWidth) => patch({ logoWidth })} position={config.logoX ? "" : config.logoPosition} onposition={(logoPosition) => patch({ logoPosition, logoX: 0 })} />
    <div class="ins-heading"><h3>Waktu logo</h3></div>
    <label class="ins-check"><input type="checkbox" checked={whole} data-testid="logo-whole" disabled={config.logoType === "none"} on:change={e => dispatch("change", { ...value, logoStartSeconds: 0, logoDurationSeconds: e.currentTarget.checked ? null : 3 })} />Logo tampil sepanjang video</label>
    {#if !whole}
      <TimeWindowFields start={config.logoStartSeconds} duration={config.logoDurationSeconds} fallback={3} startTestId="logo-start"
        onchange={(next) => dispatch("change", { ...value, logoStartSeconds: next.start, logoDurationSeconds: next.duration })} />
      <label class="ins-check"><input type="checkbox" checked={config.logoFade} on:change={e => update('logoFade', e.currentTarget.checked)} />Muncul dan hilang memudar</label>
    {/if}
    <p class="text-muted-foreground text-xs">{config.logoType === "none" ? "Pilih logo dulu di atas." : "Waktunya juga bisa digeser di timeline, baris Logo."}</p>
  {:else if section === "timing"}
    <div class="ins-heading"><h3>Waktu kartu</h3></div>
    <label class="ins-check"><input type="checkbox" checked={config.cardVisible} on:change={e => update('cardVisible', e.currentTarget.checked)} />Tampilkan kartu</label>
    <TimeWindowFields start={config.cardStartSeconds} duration={config.cardDurationSeconds} fallback={5}
      onchange={(next) => dispatch("change", { ...value, cardStartSeconds: next.start, cardDurationSeconds: next.duration })} />
    <p class="text-muted-foreground text-xs">Logo tetap terlihat setelah kartu selesai. Badge, judul, kredit, dan footer mengikuti waktu kartu.</p>
    {#if config.cardVisible && config.cardBottom < REELS_CAPTION_ZONE}
      <!-- The apps cover the bottom 420 px with the caption, account and buttons. -->
      <div class="box-note grid gap-2 border-amber-500/50 bg-amber-500/10 text-xs" role="note">
        <p><strong>Bagian bawah kartu tertutup di Instagram/TikTok.</strong> Kartu turun {REELS_CAPTION_ZONE - config.cardBottom} px ke area caption (420 px terbawah layar), jadi baris bawah kartu tidak terlihat di aplikasi. Nyalakan "Ruler caption" untuk melihatnya.</p>
        <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} on:click={() => update("cardBottom", REELS_SAFE_CARD_BOTTOM)}>Naikkan ke area aman</button>
      </div>
    {/if}
  {:else}
    {#if section === "style" && config.cardStyle !== "tweet"}
      <div data-task="footer" on:focusin={() => reelsCardSelection.set("card")}>
        <FooterField choices={FOOTER_CHOICES_ALL} choice={config.footerType} onchoice={(footerType) => patch(footerPatch(footerType))} text={config.watermark || ""} placeholder={$workspaceBrand.instagram} ontext={(watermark) => patch({ watermark })}
          url={config.customFooterUrl || ""} onurl={(customFooterUrl) => patch({ customFooterUrl })} size={footer.size} onsize={(next) => patch({ [footer.sizeKey!]: next })}
          position={config.footerAlign} onposition={(footerAlign) => patch({ footerAlign })} />
      </div>
    {/if}
    {#each groups as group}
      <details class="ins-details" open={group === 'Kartu' || group === 'Media'} data-task={taskForGroup(group)} data-task-adv on:focusin={() => reelsCardSelection.set(reelsCardPartForGroup(group))}>
        <summary>{group}</summary>
        <div class="grid grid-cols-12 gap-x-2 gap-y-2">
          {#if group === "Badge"}<div class="col-span-12"><CategoryThemePicker themes={badgeThemes} active={activeBadgeTheme} onpick={applyBadgeTheme} /></div>{/if}
          {#each fields.filter(f => f.group === group) as field}
            <DesignField {field} value={config[field.key]} onchange={(next) => update(field.key, next)} />
          {/each}
        </div>
      </details>
    {/each}
  {/if}
</div>
