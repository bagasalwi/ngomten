<script lang="ts">
  import { untrack } from "svelte";
  import LayerBuilder from "$lib/components/builder/LayerBuilder.svelte";
  import type { LayerDoc } from "@mokusocial/template-engine";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();
  // The builder keeps its own state after the first load (saving does not reload the page).
  const initialDoc = untrack(() => data.doc);
  let name = $state(untrack(() => data.output.name));
  const back = $derived(`/content/${data.contentId}?output=${data.output.id}`);

  /** Saves this content's own copy: config.editLayerDoc tells the server the design comes from here. */
  async function save(doc: LayerDoc): Promise<string | null> {
    try {
      // The rest of the config as it is stored now (texts may have changed in another tab since this page opened).
      const current = await fetch(`/api/content/${data.contentId}/outputs/${data.output.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const config = current?.output?.config && typeof current.output.config === "object" ? current.output.config : data.output.config;
      const response = await fetch(`/api/outputs/${data.output.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ config: { ...config, layerDoc: doc, editLayerDoc: true }, templateId: data.output.templateId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return body.error || body.message || "Desain gagal disimpan.";
      return null;
    } catch {
      return "Tidak terhubung ke server. Coba simpan lagi.";
    }
  }
</script>

<svelte:head><title>Desain konten ini · {data.output.name}</title></svelte:head>

<LayerBuilder {initialDoc} bind:name onSave={save} backHref={back} backLabel="Kembali ke editor" ownCopy={true}
  initialSample={data.sample} extraContent={data.extras} photoUrls={data.photos.length ? data.photos : undefined} />
