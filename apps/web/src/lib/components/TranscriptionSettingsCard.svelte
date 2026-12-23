<script lang="ts">
  import { untrack } from "svelte";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import type { StatusTone } from "$lib/components/StatusBadge.svelte";

  let {
    config = null,
    localModels = [],
  }: {
    /** Public transcription config (no API key) from the settings load. */
    config?: Record<string, any> | null;
    /** Local ggml model names found on the server, e.g. ["base", "small"]. */
    localModels?: string[];
  } = $props();

  const PRESETS = [
    { id: "groq", label: "Groq", apiBaseUrl: "https://api.groq.com/openai/v1", model: "whisper-large-v3-turbo" },
    { id: "openai", label: "OpenAI", apiBaseUrl: "https://api.openai.com/v1", model: "whisper-1" },
  ];
  const LANGUAGES = [
    { value: "", label: "Deteksi otomatis" },
    { value: "id", label: "Indonesia" },
    { value: "en", label: "Inggris" },
    { value: "ja", label: "Jepang" },
    { value: "ko", label: "Korea" },
    { value: "zh", label: "Mandarin" },
  ];

  const initial = untrack(() => config);
  let form = $state({
    provider: initial?.provider || "whisper-local",
    apiBaseUrl: initial?.apiBaseUrl || "https://api.groq.com/openai/v1",
    apiKey: "",
    model: initial?.model || "whisper-large-v3-turbo",
    localModel: initial?.localModel || "",
    language: initial?.language || "",
  });
  let hasApiKey = $state(Boolean(initial?.hasApiKey));
  /** What the server holds: the card's line says this, not what is being chosen. */
  let saved = $state(initial);
  let showKey = $state(false);
  let testing = $state(false);
  let saving = $state(false);
  let status = $state<{ type: "success" | "error"; text: string } | null>(null);

  const isApi = $derived(form.provider === "openai-compatible");
  const languageKnown = $derived(LANGUAGES.some((option) => option.value === form.language));
  const standing = $derived.by((): { tone?: StatusTone; label: string } => {
    if (saved?.provider !== "openai-compatible") return { label: "whisper.cpp lokal" };
    if (!hasApiKey) return { tone: "warning", label: "API key belum diisi" };
    return { label: `API ${PRESETS.find((preset) => preset.apiBaseUrl === saved?.apiBaseUrl)?.label ?? ""}`.trim() };
  });

  function usePreset(preset: (typeof PRESETS)[number]) {
    form = { ...form, apiBaseUrl: preset.apiBaseUrl, model: preset.model };
    status = null;
  }

  async function post(url: string) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok && json.success, json };
  }

  async function test() {
    testing = true;
    status = null;
    try {
      const { ok, json } = await post("/api/settings/transcription/test");
      status = ok ? { type: "success", text: json.message } : { type: "error", text: json.error || "Tes transkripsi gagal." };
    } catch (err: any) {
      status = { type: "error", text: err.message || "Gagal menghubungi server." };
    } finally {
      testing = false;
    }
  }

  async function save() {
    saving = true;
    status = null;
    try {
      const { ok, json } = await post("/api/settings/transcription");
      if (ok) {
        hasApiKey = Boolean(json.config?.hasApiKey);
        saved = json.config;
        form = { ...form, ...json.config, apiKey: "" };
        status = { type: "success", text: json.message || "Pengaturan transkripsi disimpan." };
      } else {
        status = { type: "error", text: json.error || "Gagal menyimpan pengaturan transkripsi." };
      }
    } catch (err: any) {
      status = { type: "error", text: err.message || "Terjadi kesalahan saat menyimpan." };
    } finally {
      saving = false;
    }
  }
  const code = "bg-muted text-foreground/70 rounded px-1 font-mono text-[0.8em]";
</script>

<FoldCard title="Transkripsi audio" titleId="transcription-settings-title" status={standing} description="Mesin yang mengubah ucapan di video menjadi subtitle otomatis dan lirik berwaktu.">
  <div class="grid min-w-0 gap-5">
    {#if status}
      <Alert.Root variant={status.type === "success" ? "default" : "destructive"} role={status.type === "success" ? "status" : "alert"}>
        <Icon name={status.type === "success" ? "check-circle" : "warning"} />
        <Alert.Description>{status.text}</Alert.Description>
      </Alert.Root>
    {/if}

    <div class="grid gap-4 md:grid-cols-2">
      <div class="grid content-start gap-2">
        <Label for="transcription-provider">Provider</Label>
        <NativeSelect.Root id="transcription-provider" class="w-full" bind:value={form.provider}>
          <NativeSelect.Option value="whisper-local">whisper.cpp lokal (gratis, di server ini)</NativeSelect.Option>
          <NativeSelect.Option value="openai-compatible">API OpenAI-compatible (Groq, OpenAI)</NativeSelect.Option>
        </NativeSelect.Root>
      </div>
      <div class="grid content-start gap-2">
        <Label for="transcription-language">Bahasa default</Label>
        <NativeSelect.Root id="transcription-language" class="w-full" bind:value={form.language}>
          {#each LANGUAGES as option (option.value)}<NativeSelect.Option value={option.value}>{option.label}</NativeSelect.Option>{/each}
          {#if !languageKnown}<NativeSelect.Option value={form.language}>{form.language}</NativeSelect.Option>{/if}
        </NativeSelect.Root>
        <p class="text-muted-foreground text-xs">Bisa diganti per video di editor.</p>
      </div>

      {#if isApi}
        <div class="grid content-start gap-2 md:col-span-2">
          <span class="text-sm font-medium">Preset</span>
          <div class="flex flex-wrap gap-2">
            {#each PRESETS as preset (preset.id)}
              {@const selected = form.apiBaseUrl === preset.apiBaseUrl}
              <Button variant={selected ? "secondary" : "outline"} aria-pressed={selected} onclick={() => usePreset(preset)}>{#if selected}<Icon name="check" />{/if}{preset.label}</Button>
            {/each}
          </div>
        </div>
        <div class="grid content-start gap-2">
          <Label for="transcription-base-url">API Base URL</Label>
          <Input id="transcription-base-url" class="font-mono" bind:value={form.apiBaseUrl} placeholder="https://api.groq.com/openai/v1" />
          <p class="text-muted-foreground text-xs">Dipanggil sebagai <code class={code}>/audio/transcriptions</code> dengan timestamp per kata.</p>
        </div>
        <div class="grid content-start gap-2">
          <Label for="transcription-model">Model</Label>
          <Input id="transcription-model" class="font-mono" bind:value={form.model} placeholder="whisper-large-v3-turbo" />
          <p class="text-muted-foreground text-xs">Contoh: <code class={code}>whisper-large-v3-turbo</code> (Groq), <code class={code}>whisper-1</code> (OpenAI).</p>
        </div>
        <div class="grid content-start gap-2 md:col-span-2">
          <Label for="transcription-key">API key</Label>
          <div class="flex gap-2">
            <Input id="transcription-key" type={showKey ? "text" : "password"} class="font-mono" bind:value={form.apiKey} placeholder={hasApiKey ? "Tersimpan. Kosongkan jika tidak diubah" : "gsk_… / sk-…"} autocomplete="off" />
            <Button variant="outline" onclick={() => (showKey = !showKey)} aria-pressed={showKey}>{showKey ? "Sembunyikan" : "Tampilkan"}</Button>
          </div>
          <p class="text-muted-foreground text-xs">Kunci disimpan di server dan tidak pernah dikirim kembali ke browser. Mengganti domain endpoint menghapus kunci lama.</p>
        </div>
      {:else}
        <div class="grid content-start gap-2">
          <Label for="transcription-local-model">Model lokal</Label>
          <NativeSelect.Root id="transcription-local-model" class="w-full" bind:value={form.localModel}>
            <NativeSelect.Option value="">Otomatis (small, lalu base)</NativeSelect.Option>
            {#each localModels as name (name)}<NativeSelect.Option value={name}>{name}</NativeSelect.Option>{/each}
            {#if form.localModel && !localModels.includes(form.localModel)}<NativeSelect.Option value={form.localModel}>{form.localModel} (tidak ditemukan)</NativeSelect.Option>{/if}
          </NativeSelect.Root>
          <p class="text-muted-foreground text-xs"><code class={code}>small</code> paling akurat untuk server 2 vCPU (±1–1,5× durasi video); <code class={code}>base</code> ±3× lebih cepat.</p>
        </div>
        <div class="grid content-start gap-2">
          <span class="text-sm font-medium">Lokasi</span>
          <p class="text-muted-foreground text-xs">Binary dan model diatur lewat <code class={code}>WHISPER_CPP_BIN</code>, <code class={code}>WHISPER_MODEL_PATH</code> dan <code class={code}>WHISPER_THREADS</code> di <code class={code}>.env</code>.</p>
        </div>
      {/if}
    </div>
  </div>
  {#snippet footer()}
    <Card.Footer class="flex flex-col justify-between gap-2 border-t max-sm:items-stretch sm:flex-row">
      <Button variant="outline" onclick={test} disabled={testing || saving}>
        {#if testing}<Icon name="loader" class="animate-spin" />Menguji…{:else}<Icon name="activity" />Tes transkripsi{/if}
      </Button>
      <Button onclick={save} disabled={testing || saving}>
        {#if saving}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}Simpan pengaturan transkripsi{/if}
      </Button>
    </Card.Footer>
  {/snippet}
</FoldCard>
