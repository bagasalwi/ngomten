<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  /**
   * The footer choices shared by the image designs (socials, single logo, text, an uploaded image,
   * none) with size and position. Emits `change` with a patch of the editorial footer keys.
   */
  import { createEventDispatcher } from "svelte";
  import { FOOTER_CHOICE_LABELS } from "@mokusocial/template-engine";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  // A text footer without its own text shows the workspace brand's Instagram handle.
  const workspaceBrand = useWorkspaceBrand();

  /** The page style (or overrides) holding footerType, footerText, customFooterUrl, footerScale, footerAlign. */
  export let value: Record<string, any> = {};
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  const set = (key: string, next: unknown) => dispatch("change", { [key]: next });

  let footerUploading = false;
  let footerUploadError = "";
  async function uploadFooter(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    footerUploading = true;
    footerUploadError = "";
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "footer");
      const response = await fetch("/api/branding/upload", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gagal mengunggah gambar footer.");
      dispatch("change", { footerType: "custom", customFooterUrl: `/api/storage/${body.storageKey}` });
    } catch (error) {
      footerUploadError = error instanceof Error ? error.message : "Gagal mengunggah gambar footer.";
    } finally {
      footerUploading = false;
      input.value = "";
    }
  }
</script>

    <!-- data-slot-control: the editor reveals and outlines this group when the preview's footer slot is selected. -->
    <div class="grid grid-cols-12 gap-x-4 gap-y-4 esc-group" data-slot-control="footer">
      <div class="col-span-12" data-task="footer">
        <label class="ins-label">Footer
          <select aria-label="Isi footer" class="{ui.select}" value={value.footerType || ""} on:change={(event) => set("footerType", event.currentTarget.value || undefined)}>
            <option value="">Bawaan template</option>
            <option value="official-socials">{FOOTER_CHOICE_LABELS["official-socials"]}</option>
            <option value="logo-single">{FOOTER_CHOICE_LABELS["logo-single"]}</option>
            <option value="text">Teks</option>
            <option value="custom">Unggah gambar sendiri</option>
            <option value="none">Tanpa footer</option>
          </select>
        </label>
      </div>
      {#if value.footerType === "text"}
        <div class="col-span-12" data-task="footer">
          <label class="ins-label">Teks footer
            <input type="text" class="{ui.input}" maxlength="60" value={value.footerText ?? $workspaceBrand.instagram} on:input={(event) => set("footerText", event.currentTarget.value)} placeholder={$workspaceBrand.instagram || "@akun"} />
          </label>
        </div>
      {/if}
      {#if value.footerType === "custom"}
        <div class="col-span-12 upload-box" data-task="footer">
          {#if value.customFooterUrl}<img src={value.customFooterUrl} alt="Footer terpasang" class="footer-thumb" />{/if}
          <label class={buttonVariants({ variant: "outline", size: "sm", class: "mb-0" })}>{footerUploading ? "Mengunggah…" : value.customFooterUrl ? "Ganti gambar" : "Pilih gambar footer"}
            <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" class="sr-only" on:change={uploadFooter} disabled={footerUploading} />
          </label>
          <span class="text-muted-foreground text-xs">PNG transparan disarankan.</span>
          {#if footerUploadError}<p class="w-full text-destructive text-sm mb-0" role="alert">{footerUploadError}</p>{/if}
        </div>
      {/if}
      {#if value.footerType !== "none"}
        <div class="col-span-12 sm:col-span-6" data-task="footer" data-task-adv>
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran footer</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(Number(value.footerScale ?? 1) * 100)}%</span></span>
            <input type="range" class="{ui.range}" min="0.4" max="1.8" step="0.05" value={value.footerScale ?? 1} aria-label="Ukuran footer" on:input={(event) => set("footerScale", Number(event.currentTarget.value))} />
          </label>
        </div>
        <div class="col-span-12 sm:col-span-6" data-task="footer" data-task-adv>
          <label class="ins-label">Posisi footer
            <select aria-label="Posisi footer" class="{ui.select}" value={value.footerAlign || "center"} on:change={(event) => set("footerAlign", event.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
          </label>
        </div>
      {/if}
    </div>

<style>
  .footer-thumb { height: 1.5rem; max-width: 10rem; object-fit: contain; }
</style>
