<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  /** Public transcription config (no API key) from the settings load. */
  export let config: Record<string, any> | null = null;
  /** Local ggml model names found on the server, e.g. ["base", "small"]. */
  export let localModels: string[] = [];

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

  let form = {
    provider: config?.provider || "whisper-local",
    apiBaseUrl: config?.apiBaseUrl || "https://api.groq.com/openai/v1",
    apiKey: "",
    model: config?.model || "whisper-large-v3-turbo",
    localModel: config?.localModel || "",
    language: config?.language || "",
  };
  let hasApiKey = Boolean(config?.hasApiKey);
  let showKey = false;
  let testing = false;
  let saving = false;
  let status: { type: "success" | "error"; text: string } | null = null;

  $: isApi = form.provider === "openai-compatible";
  $: languageKnown = LANGUAGES.some(option => option.value === form.language);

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
</script>

<section class="card" aria-labelledby="transcription-settings-title">
  <div class="card-header flex-wrap gap-2">
    <div>
      <h2 id="transcription-settings-title" class="card-title mb-0 d-flex align-items-center gap-2"><Icon name="audio" size={18} />Transkripsi audio</h2>
      <div class="text-muted-foreground small">Mesin yang mengubah ucapan di video menjadi subtitle otomatis dan lirik berwaktu.</div>
    </div>
    <div class="card-actions ms-auto">
      <span class="status status-secondary"><span class="status-dot"></span>{isApi ? "API" : "whisper.cpp lokal"}</span>
    </div>
  </div>
  <div class="card-body vstack gap-4">
    {#if status}
      <div class="alert alert-dismissible mb-0 {status.type === 'success' ? 'alert-success' : 'alert-danger'}" role={status.type === "success" ? "status" : "alert"}>
        <div class="d-flex align-items-center gap-2"><Icon name={status.type === "success" ? "check-circle" : "warning"} size={16} />{status.text}</div>
        <button type="button" class="btn-close" on:click={() => (status = null)} aria-label="Tutup"></button>
      </div>
    {/if}

    <div class="row g-3">
      <div class="col-md-6">
        <label for="transcription-provider" class="form-label">Provider</label>
        <select id="transcription-provider" class="form-select" bind:value={form.provider}>
          <option value="whisper-local">whisper.cpp lokal (gratis, di server ini)</option>
          <option value="openai-compatible">API OpenAI-compatible (Groq, OpenAI)</option>
        </select>
      </div>
      <div class="col-md-6">
        <label for="transcription-language" class="form-label">Bahasa default</label>
        <select id="transcription-language" class="form-select" bind:value={form.language}>
          {#each LANGUAGES as option}<option value={option.value}>{option.label}</option>{/each}
          {#if !languageKnown}<option value={form.language}>{form.language}</option>{/if}
        </select>
        <div class="form-hint">Bisa diganti per video di editor.</div>
      </div>

      {#if isApi}
        <div class="col-12">
          <span class="form-label d-block">Preset</span>
          <div class="btn-list">
            {#each PRESETS as preset}
              {@const selected = form.apiBaseUrl === preset.apiBaseUrl}
              <button type="button" class="btn btn-outline-secondary" class:active={selected} aria-pressed={selected} on:click={() => usePreset(preset)}>{preset.label}</button>
            {/each}
          </div>
        </div>
        <div class="col-md-6">
          <label for="transcription-base-url" class="form-label">API Base URL</label>
          <input id="transcription-base-url" type="text" class="form-control font-monospace" bind:value={form.apiBaseUrl} placeholder="https://api.groq.com/openai/v1" />
          <div class="form-hint">Dipanggil sebagai <code>/audio/transcriptions</code> dengan timestamp per kata.</div>
        </div>
        <div class="col-md-6">
          <label for="transcription-model" class="form-label">Model</label>
          <input id="transcription-model" type="text" class="form-control font-monospace" bind:value={form.model} placeholder="whisper-large-v3-turbo" />
          <div class="form-hint">Contoh: <code>whisper-large-v3-turbo</code> (Groq), <code>whisper-1</code> (OpenAI).</div>
        </div>
        <div class="col-12">
          <label for="transcription-key" class="form-label">API key</label>
          <div class="input-group">
            <input id="transcription-key" type={showKey ? "text" : "password"} class="form-control font-monospace" bind:value={form.apiKey} placeholder={hasApiKey ? "Tersimpan. Kosongkan jika tidak diubah" : "gsk_… / sk-…"} autocomplete="off" />
            <button type="button" class="btn btn-outline-secondary" on:click={() => (showKey = !showKey)} aria-pressed={showKey}>{showKey ? "Sembunyikan" : "Tampilkan"}</button>
          </div>
          <div class="form-hint">Kunci disimpan di server dan tidak pernah dikirim kembali ke browser. Mengganti domain endpoint menghapus kunci lama.</div>
        </div>
      {:else}
        <div class="col-md-6">
          <label for="transcription-local-model" class="form-label">Model lokal</label>
          <select id="transcription-local-model" class="form-select" bind:value={form.localModel}>
            <option value="">Otomatis (small, lalu base)</option>
            {#each localModels as name}<option value={name}>{name}</option>{/each}
            {#if form.localModel && !localModels.includes(form.localModel)}<option value={form.localModel}>{form.localModel} (tidak ditemukan)</option>{/if}
          </select>
          <div class="form-hint"><code>small</code> paling akurat untuk server 2 vCPU (±1–1,5× durasi video); <code>base</code> ±3× lebih cepat.</div>
        </div>
        <div class="col-md-6">
          <span class="form-label d-block">Lokasi</span>
          <div class="text-muted-foreground small">Binary dan model diatur lewat <code>WHISPER_CPP_BIN</code>, <code>WHISPER_MODEL_PATH</code> dan <code>WHISPER_THREADS</code> di <code>.env</code>.</div>
        </div>
      {/if}
    </div>
  </div>
  <div class="card-footer d-flex flex-column flex-sm-row justify-content-between gap-2">
    <button type="button" class="btn btn-outline-secondary" on:click={test} disabled={testing || saving}>
      {#if testing}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menguji…{:else}<Icon name="activity" size={14} class="me-1" />Tes transkripsi{/if}
    </button>
    <button type="button" class="btn btn-primary" on:click={save} disabled={testing || saving}>
      {#if saving}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyimpan…{:else}Simpan pengaturan transkripsi{/if}
    </button>
  </div>
</section>
