<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";
  import TranscriptionSettingsCard from "$lib/components/TranscriptionSettingsCard.svelte";
  export let data;
  import { page } from "$app/stores";
  let { envConfig, aiConfig } = data;

  // AI Configuration state
  let aiFormData = {
    provider: aiConfig?.provider || "sumopod",
    apiBaseUrl: aiConfig?.apiBaseUrl || "https://ai.sumopod.com/v1",
    apiKey: "",
    model: aiConfig?.model || "MiniMax-M2.7-highspeed",
    temperature: typeof aiConfig?.temperature === "number" ? aiConfig.temperature : 0.7,
    maxTokens: typeof aiConfig?.maxTokens === "number" ? aiConfig.maxTokens : 4096,
    webSearch: aiConfig?.webSearch !== false,
    searchApiKey: "",
  };
  let hasSearchApiKey = Boolean(aiConfig?.hasSearchApiKey);

  let showApiKey = false;
  let isTestingAi = false;
  let isSavingAi = false;
  let aiStatusMessage: { type: "success" | "error"; text: string; latency?: number; preview?: string } | null = null;

  const aiPresets = [
    {
      id: "gemini-sumopod",
      provider: "sumopod",
      name: "Gemini via Sumopod",
      desc: "Gemini Flash dengan Google Search untuk riset studio, rilis, dan hak cipta. Disarankan untuk caption dengan metadata anime/film.",
      apiBaseUrl: "https://ai.sumopod.com/v1",
      model: "gemini/gemini-3.8-flash",
    },
    {
      id: "sumopod",
      provider: "sumopod",
      name: "Sumopod",
      desc: "Provider OpenAI-compatible untuk model AI yang tersedia di akun Sumopod.",
      apiBaseUrl: "https://ai.sumopod.com/v1",
      model: "MiniMax-M2.7-highspeed",
    },
    {
      id: "openai",
      provider: "openai",
      name: "OpenAI GPT",
      desc: "Model resmi OpenAI GPT-4o-mini / GPT-4o untuk penalaran mendalam.",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
    },
    {
      id: "groq",
      provider: "groq",
      name: "Groq (Ultra-Fast)",
      desc: "Inference ultra-cepat dengan arsitektur LPU (Llama 3.3 70B Versatile).",
      apiBaseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
    },
    {
      id: "custom",
      provider: "custom",
      name: "Custom / Local LLM",
      desc: "Endpoint mandiri OpenAI-compatible (Ollama, DeepSeek, vLLM, proxy internal).",
      apiBaseUrl: "http://localhost:11434/v1",
      model: "deepseek-chat",
    },
  ];

  function selectAiPreset(preset: (typeof aiPresets)[0]) {
    aiFormData.provider = preset.provider;
    aiFormData.apiBaseUrl = preset.apiBaseUrl;
    aiFormData.model = preset.model;
    aiStatusMessage = null;
  }

  async function testAiConnection() {
    isTestingAi = true;
    aiStatusMessage = null;
    try {
      const res = await fetch("/api/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiBaseUrl: aiFormData.apiBaseUrl,
          apiKey: aiFormData.apiKey,
          model: aiFormData.model,
          temperature: aiFormData.temperature,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        aiStatusMessage = {
          type: "success",
          text: `Koneksi berhasil! Model "${json.model}" merespons dalam ${json.latencyMs}ms.`,
          latency: json.latencyMs,
          preview: json.responseText,
        };
      } else {
        aiStatusMessage = {
          type: "error",
          text: json.error || "Uji koneksi AI gagal.",
          latency: json.latencyMs,
        };
      }
    } catch (err: any) {
      aiStatusMessage = {
        type: "error",
        text: err.message || "Gagal menghubungi server pengujian AI",
      };
    } finally {
      isTestingAi = false;
    }
  }

  async function clearSearchApiKey() {
    const res = await fetch("/api/settings/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clearSearchApiKey: true }) });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      hasSearchApiKey = false;
      aiStatusMessage = { type: "success", text: "Kunci Tavily dihapus. Pencarian web kembali lewat endpoint /v1/search proxy AI." };
    } else {
      aiStatusMessage = { type: "error", text: json.error || "Gagal menghapus kunci Tavily" };
    }
  }

  async function saveAiSettings() {
    isSavingAi = true;
    aiStatusMessage = null;
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aiFormData),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        aiStatusMessage = {
          type: "success",
          text: "Konfigurasi AI berhasil disimpan dan aktif digunakan!",
        };
        if (json.config) {
          aiFormData = { ...aiFormData, ...json.config, searchApiKey: "" };
          hasSearchApiKey = Boolean(json.config.hasSearchApiKey);
        }
      } else {
        aiStatusMessage = {
          type: "error",
          text: json.error || "Gagal menyimpan konfigurasi AI",
        };
      }
    } catch (err: any) {
      aiStatusMessage = {
        type: "error",
        text: err.message || "Terjadi kesalahan saat menyimpan",
      };
    } finally {
      isSavingAi = false;
    }
  }

  let showDeleteAllModal = false;
  let isDeletingAll = false;
  let deleteSuccessMessage = "";

  async function handleDeleteAllContent() {
    isDeletingAll = true;
    deleteSuccessMessage = "";
    try {
      const res = await fetch("/api/content", { method: "DELETE" });
      const resJson = await res.json();
      if (res.ok && resJson.success) {
        deleteSuccessMessage = resJson.message || "Seluruh data konten berhasil dibersihkan.";
        showDeleteAllModal = false;
        setTimeout(() => (deleteSuccessMessage = ""), 6000);
      } else {
        alert(resJson.error || "Gagal menghapus semua konten.");
      }
    } catch (err: any) {
      alert("Terjadi kesalahan: " + (err.message || "Gagal menghapus konten"));
    } finally {
      isDeletingAll = false;
    }
  }
</script>

<svelte:head><title>Pengaturan · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <h1 class="page-title">Pengaturan sistem</h1>
  <p class="text-muted-foreground mb-0">Configure AI generation and local storage.</p>
</div>


<div class="row g-3 align-items-start settings-workspace">
  <div class="col-12 col-xxl-8">
    <!-- AI Model & Generation Settings -->
    <section class="card" aria-labelledby="ai-settings-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="ai-settings-title" class="card-title mb-0 d-flex align-items-center gap-2"><Icon name="sparkles" size={18} />AI Generation &amp; Model Configuration</h2>
          <div class="text-muted-foreground small">Konfigurasi provider LLM, endpoint API, API key, model, dan parameter untuk pembuatan AI Caption otomatis.</div>
        </div>
        <div class="card-actions d-flex align-items-center gap-2 ms-auto">
          <span class="status status-secondary"><span class="status-dot"></span>{aiFormData.provider.toUpperCase()} Active</span>
          {#if aiConfig?.hasApiKey}<span class="text-success small">API key tersimpan</span>{/if}
        </div>
      </div>
      <div class="card-body vstack gap-6">
        {#if aiStatusMessage}
          <div class="alert alert-dismissible mb-0 {aiStatusMessage.type === 'success' ? 'alert-success' : 'alert-danger'}" role={aiStatusMessage.type === "success" ? "status" : "alert"}>
            <div class="d-flex align-items-center gap-2 fw-semibold"><Icon name={aiStatusMessage.type === 'success' ? 'check-circle' : 'warning'} size={16} />{aiStatusMessage.text}</div>
            {#if aiStatusMessage.preview}
              <div class="mt-2 p-2 rounded bg-surface-secondary font-monospace small">
                <span class="d-block subheader">Contoh Respon LLM:</span>"{aiStatusMessage.preview}"
              </div>
            {/if}
            <button type="button" class="btn-close" on:click={() => (aiStatusMessage = null)} aria-label="Tutup"></button>
          </div>
        {/if}

        <fieldset>
          <legend class="form-label">Pilih Preset Provider LLM</legend>
          <div class="row g-2">
            {#each aiPresets as preset}
              {@const isSelected = aiFormData.provider === preset.provider && (preset.id === "gemini-sumopod") === /gemini/i.test(aiFormData.model)}
              <div class="col-12 col-sm-6 col-lg-4 col-xl-3">
                <button type="button" on:click={() => selectAiPreset(preset)} aria-pressed={isSelected} class="btn btn-outline-secondary w-full h-full text-start d-flex flex-column align-items-stretch preset-button" class:active={isSelected}>
                  <span class="d-flex align-items-center justify-content-between fw-bold">{preset.name}{#if isSelected}<Icon name="check" size={14} />{/if}</span>
                  <span class="small opacity-75 mt-1 preset-desc">{preset.desc}</span>
                  <span class="font-monospace small opacity-75 mt-2 text-truncate">{preset.model}</span>
                </button>
              </div>
            {/each}
          </div>
        </fieldset>

        <div class="row g-3">
          <div class="col-md-6">
            <label for="ai-base-url" class="form-label">API Base URL (OpenAI-Compatible)</label>
            <input id="ai-base-url" type="text" bind:value={aiFormData.apiBaseUrl} placeholder="https://ai.sumopod.com/v1" class="form-control font-monospace" />
            <div class="form-hint">Mendukung endpoint v1 apa pun (<code>/chat/completions</code>).</div>
          </div>
          <div class="col-md-6">
            <label for="ai-model" class="form-label">Model AI</label>
            <input id="ai-model" type="text" bind:value={aiFormData.model} placeholder="MiniMax-M2.7-highspeed" class="form-control font-monospace" />
            <div class="form-hint">Contoh: <code>MiniMax-M2.7-highspeed</code>, <code>gpt-4o-mini</code>, <code>llama-3.3-70b-versatile</code></div>
          </div>
          <div class="col-12">
            <label for="ai-key" class="form-label">API Key / Secret Token</label>
            <div class="input-group">
              <input id="ai-key" type={showApiKey ? "text" : "password"} bind:value={aiFormData.apiKey} placeholder="sk-..." class="form-control font-monospace" />
              <button type="button" class="btn btn-outline-secondary" on:click={() => (showApiKey = !showApiKey)} aria-pressed={showApiKey}>{showApiKey ? "Hide" : "Show"}</button>
            </div>
          </div>
          <div class="col-md-6">
            <div class="d-flex align-items-center justify-content-between">
              <label for="ai-temperature" class="form-label mb-0">Temperature (Kreativitas)</label>
              <span class="badge bg-secondary-lt font-monospace">{aiFormData.temperature}</span>
            </div>
            <input id="ai-temperature" type="range" min="0.0" max="1.0" step="0.05" bind:value={aiFormData.temperature} class="form-range mt-2" />
            <div class="d-flex justify-content-between flex-wrap gap-1 form-hint mt-0"><span>0.0 (Presisi/Kaku)</span><span>0.7 (Rekomendasi)</span><span>1.0 (Kreatif)</span></div>
          </div>
          <div class="col-md-6">
            <label for="ai-max-tokens" class="form-label">Max Tokens</label>
            <input id="ai-max-tokens" type="number" min="200" max="16000" step="50" bind:value={aiFormData.maxTokens} class="form-control font-monospace" />
            <div class="form-hint">Batas panjang respon maksimum token (default: 4096). Model Gemini memakai minimal 4096 karena sebagian token dipakai untuk berpikir.</div>
          </div>
        </div>

        <div class="card card-sm"><div class="card-body">
          <label class="form-check form-switch mb-0">
          <input type="checkbox" bind:checked={aiFormData.webSearch} class="form-check-input" />
          <span class="form-check-label"><strong class="d-block">Riset dengan pencarian web</strong><span class="text-muted-foreground">AI mencari studio, tanggal rilis, dan pemegang hak cipta di internet sebelum menulis. Fakta yang punya sumber dipakai di caption, dan sumbernya tampil di tab Caption.</span></span>
        </label>
          {#if aiFormData.webSearch}
            <div class="mt-4">
              <label for="ai-search-key" class="form-label">Tavily API Key</label>
              <input id="ai-search-key" type="password" autocomplete="off" bind:value={aiFormData.searchApiKey} placeholder={hasSearchApiKey ? "Tersimpan — isi untuk mengganti" : "tvly-..."} class="form-control font-monospace" />
              <div class="form-hint">
                {#if hasSearchApiKey}Pencarian web langsung ke Tavily. <button type="button" class="btn btn-link btn-sm p-0 align-baseline" on:click={clearSearchApiKey}>Hapus kunci</button>
                {:else}Kosong: pencarian lewat endpoint <code>/v1/search</code> proxy AI (OmniRoute). Isi jika proxy AI tidak punya pencarian, misalnya kiro.rs.{/if}
              </div>
            </div>
          {/if}
        </div></div>

        <p class="form-hint mb-0">Gaya caption (prompt, format, penutup) diatur per workspace oleh admin workspace di halaman Caption Profiles. Pengaturan di sini hanya provider AI yang dipakai semua workspace.</p>
      </div>
      <div class="card-footer d-flex flex-column flex-sm-row justify-content-between gap-2">
        <button type="button" on:click={testAiConnection} disabled={isTestingAi || isSavingAi} class="btn btn-outline-secondary">
          {#if isTestingAi}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menguji Koneksi...{:else}<Icon name="activity" size={14} class="me-1" />Test Koneksi AI{/if}
        </button>
        <button type="button" on:click={saveAiSettings} disabled={isTestingAi || isSavingAi} class="btn btn-primary">
          {#if isSavingAi}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyimpan...{:else}<Icon name="sparkles" size={14} class="me-1" />Simpan Konfigurasi AI{/if}
        </button>
      </div>
    </section>

    <div class="mt-4"><TranscriptionSettingsCard config={data.transcriptionConfig} localModels={data.whisperModels} /></div>
  </div>

  <div class="col-12 col-xxl-4 vstack gap-4">
    <!-- Infrastructure & Storage -->
    <section class="card" aria-labelledby="infra-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="infra-title" class="card-title mb-0">Infrastructure &amp; Public Media Access</h2>
          <div class="text-muted-foreground small">Penyimpanan aset video dan URL publik untuk crawler jejaring sosial.</div>
        </div>
        <span class="status status-green ms-auto"><span class="status-dot"></span>Local Storage Active</span>
      </div>
      <div class="list-group list-group-flush">
        <div class="list-group-item">
          <div class="subheader">Storage Directory</div>
          <div class="font-monospace">storage/uploads/ (Local Disk)</div>
          <div class="form-hint">Bebas dari dependensi MinIO / Cloud S3 pihak ketiga.</div>
        </div>
        <div class="list-group-item">
          <div class="subheader">Public Base URL (Media Crawler)</div>
          <div class="font-monospace fw-bold text-break">{envConfig.publicAppUrl}</div>
          <div class="form-hint">Base URL used to serve downloadable media files.</div>
        </div>
      </div>
    </section>

    <!-- Data Management / Reset Content -->
    <section class="card border-danger" aria-labelledby="danger-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="danger-title" class="card-title mb-0">Data Management &amp; Storage</h2>
          <div class="text-muted-foreground small">Kelola penghapusan massal konten editorial dan pembersihan media storage.</div>
        </div>
        <span class="badge bg-red-lt ms-auto flex-shrink-0">Danger Zone</span>
      </div>
      <div class="card-body vstack gap-4">
        {#if deleteSuccessMessage}
          <div class="alert alert-success alert-dismissible mb-0" role="status">
            <div class="d-flex align-items-center gap-2"><Icon name="check-circle" size={16} />{deleteSuccessMessage}</div>
            <button type="button" class="btn-close" on:click={() => (deleteSuccessMessage = "")} aria-label="Tutup"></button>
          </div>
        {/if}
        <div class="d-flex flex-column align-items-start gap-4">
          <div>
            <h3 class="h4 mb-1">Hapus Semua Konten {$page.data.workspace?.name || ""}</h3>
            <p class="text-muted-foreground small mb-0">Menghapus seluruh konten workspace aktif ({$page.data.workspace?.name || "-"}): output video &amp; carousel, AI caption, riwayat publikasi, dan file medianya. Workspace lain tidak tersentuh.</p>
          </div>
          <button type="button" on:click={() => (showDeleteAllModal = true)} disabled={!$page.data.workspace} class="btn btn-outline-danger flex-shrink-0"><Icon name="trash" size={14} class="me-1" />Hapus Semua Konten</button>
        </div>
      </div>
    </section>
  </div>
</div>

<dialog class="app-dialog" use:modal={showDeleteAllModal} on:close={() => { if (!isDeletingAll) showDeleteAllModal = false; }} aria-labelledby="delete-all-title">
  <div class="modal-content">
    <div class="modal-status bg-danger"></div>
    <div class="modal-body text-center py-6">
      <Icon name="trash" size={48} class="text-danger mb-2" />
      <h3 id="delete-all-title" class="modal-title">Hapus semua konten {$page.data.workspace?.name || ""}?</h3>
      <p class="text-muted-foreground">Tindakan ini akan menghapus seluruh konten editorial workspace {$page.data.workspace?.name || "aktif"}: render video MP4, carousel gambar, AI caption, publikasi, dan file medianya di penyimpanan lokal. Workspace lain tidak tersentuh.</p>
      <p class="fw-bold mb-0">Tindakan ini bersifat permanen dan tidak dapat dibatalkan.</p>
    </div>
    <div class="modal-footer">
      <div class="row g-2 w-full">
        <div class="col"><button type="button" disabled={isDeletingAll} on:click={() => (showDeleteAllModal = false)} class="btn btn-outline-secondary w-full">Batal</button></div>
        <div class="col"><button type="button" disabled={isDeletingAll} on:click={handleDeleteAllContent} class="btn btn-danger w-full">
          {#if isDeletingAll}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menghapus Semua...{:else}<Icon name="trash" size={14} class="me-1" />Ya, Hapus Semua Konten{/if}
        </button></div>
      </div>
    </div>
  </div>
</dialog>

<style>
  .preset-button { white-space: normal; }
  .preset-desc { line-height: 1.4; }
  .settings-workspace > * { min-width: 0; }
</style>
