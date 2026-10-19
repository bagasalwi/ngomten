<script lang="ts">
  import { untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import LayerBuilder from "$lib/components/builder/LayerBuilder.svelte";
  import { LAYER_PRESETS } from "$lib/components/builder/presets";
  import type { LayerDoc } from "@mokusocial/template-engine";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();
  // A new template opens on the first preset, so the canvas shows a working design.
  // The builder keeps its own state after the first load (saving does not reload the page).
  const initialDoc = untrack(() => data.template?.doc ?? LAYER_PRESETS[0].make());
  let name = $state(untrack(() => data.template?.name ?? "Template baru"));
  let id = $state(untrack(() => data.template?.id ?? null));

  async function save(doc: LayerDoc, nextName: string): Promise<string | null> {
    try {
      const response = await fetch(id ? `/api/layer-templates/${id}` : "/api/layer-templates", {
        method: id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: nextName, doc }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return body.error || "Template gagal disimpan.";
      if (!id) {
        id = body.template.id;
        // The address follows the saved design without reloading the builder (its undo history stays).
        replaceState(`/templates/builder/${id}`, {});
      }
      return null;
    } catch {
      return "Tidak terhubung ke server. Coba simpan lagi.";
    }
  }
</script>

<svelte:head><title>{name || "Template baru"} · Template builder</title></svelte:head>

<LayerBuilder {initialDoc} bind:name onSave={save} backHref="/templates" />
