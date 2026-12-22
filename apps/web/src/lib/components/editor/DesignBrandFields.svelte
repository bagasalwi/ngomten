<script lang="ts">
  import { designPart, footerIsText } from "$lib/brand-parts";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import type { DesignFieldSpec } from "$lib/components/DesignField.svelte";
  import FooterField from "./FooterField.svelte";
  import LogoField from "./LogoField.svelte";

  /**
   * The logo and footer blocks of a reel design that lists its fields (Highlight, Musik, Kutipan,
   * Fakta, Perbandingan): the shared blocks, filled from the design's own choices and ranges. The
   * finer settings (distances, opacity) stay in the design's groups under "Opsi lanjutan".
   */
  let { fields, config, side = false, onpatch, onpart = undefined }: {
    /** Every field of the design, also the ones its panel hides at the moment. */
    fields: Array<DesignFieldSpec & { default?: unknown }>;
    config: Record<string, any>;
    /** The design reads `logoPosition` (left, centre, right) besides `logoX`. */
    side?: boolean;
    onpatch: (patch: Record<string, unknown>) => void;
    /** Focus went into a block: the preview selects that element. */
    onpart?: (group: "Logo" | "Footer") => void;
  } = $props();
  const workspaceBrand = useWorkspaceBrand();
  const logo = $derived(designPart("logo", fields, config));
  const footer = $derived(designPart("footer", fields, config, footerIsText(config.footerType, $workspaceBrand)));
</script>

{#if logo}
  <div data-task="logo" onfocusin={() => onpart?.("Logo")}>
    <LogoField choices={logo.choices} choice={config[logo.choiceKey]} onchoice={(value) => onpatch({ [logo.choiceKey]: value })}
      size={logo.size} onsize={logo.sizeKey ? (next) => onpatch({ [logo.sizeKey!]: next }) : undefined}
      position={side ? (config.logoX ? "" : config.logoPosition) : undefined} onposition={side ? (value) => onpatch({ logoPosition: value, logoX: 0 }) : undefined} />
  </div>
{/if}
{#if footer}
  <div data-task="footer" onfocusin={() => onpart?.("Footer")}>
    <FooterField choices={footer.choices} choice={config[footer.choiceKey]} onchoice={(value) => onpatch({ [footer.choiceKey]: value })}
      size={footer.size} onsize={footer.sizeKey ? (next) => onpatch({ [footer.sizeKey!]: next }) : undefined}
      position={footer.alignKey ? config[footer.alignKey] : undefined} onposition={footer.alignKey ? (value) => onpatch({ [footer.alignKey!]: value }) : undefined} />
  </div>
{/if}
