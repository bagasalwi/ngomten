<script lang="ts">
  /**
   * The footer of the image designs (editorial style keys footerType, footerText, customFooterUrl,
   * footerScale, footerAlign): the shared footer block (editor/FooterField) with "Bawaan template"
   * as the first choice. Emits `change` with a patch of those keys.
   */
  import { createEventDispatcher } from "svelte";
  import { FOOTER_CHOICES_ALL } from "$lib/brand-parts";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import FooterField from "./editor/FooterField.svelte";
  // A text footer without its own text shows the workspace brand's Instagram handle.
  const workspaceBrand = useWorkspaceBrand();

  /** The page style (or overrides) that holds the footer keys. */
  export let value: Record<string, any> = {};
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  const set = (key: string, next: unknown) => dispatch("change", { [key]: next });
  const choices = [{ value: "", label: "Bawaan template" }, ...FOOTER_CHOICES_ALL];
</script>

<!-- data-slot-control: the editor reveals and outlines this group when the preview's footer slot is selected. -->
<div class="esc-group" data-slot-control="footer" data-task="footer">
  <FooterField {choices} choice={value.footerType || ""} onchoice={(next) => set("footerType", next || undefined)}
    text={value.footerText ?? $workspaceBrand.instagram} placeholder={$workspaceBrand.instagram} ontext={(next) => set("footerText", next)}
    url={value.customFooterUrl || ""} onurl={(url) => dispatch("change", { footerType: "custom", customFooterUrl: url })}
    size={{ value: Number(value.footerScale ?? 1), min: 0.4, max: 1.8, step: 0.05, factor: 100 }} onsize={(next) => set("footerScale", next)}
    position={value.footerAlign || "center"} onposition={(next) => set("footerAlign", next)} />
</div>
