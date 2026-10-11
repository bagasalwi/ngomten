<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";
  import TranscriptionSettingsCard from "$lib/components/TranscriptionSettingsCard.svelte";
  export let data;
  let { socialAccounts, envConfig, aiConfig } = data;
  const defaultMetaGraphApiVersion = envConfig?.metaGraphApiVersion || "v26.0";

  // AI Configuration state
  let aiFormData = {
    provider: aiConfig?.provider || "sumopod",
    apiBaseUrl: aiConfig?.apiBaseUrl || "https://ai.sumopod.com/v1",
    apiKey: "",
    model: aiConfig?.model || "MiniMax-M2.7-highspeed",
    temperature: typeof aiConfig?.temperature === "number" ? aiConfig.temperature : 0.7,
    maxTokens: typeof aiConfig?.maxTokens === "number" ? aiConfig.maxTokens : 4096,
    systemPrompt: aiConfig?.systemPrompt || "",
    webSearch: aiConfig?.webSearch !== false,
  };

  let showApiKey = false;
  let showSystemPrompt = false;
  let isTestingAi = false;
  let isSavingAi = false;
  let aiStatusMessage: { type: "success" | "error"; text: string; latency?: number; preview?: string } | null = null;

  const aiPresets = [
    {
      id: "gemini-sumopod",
      provider: "sumopod",
      name: "Gemini via Sumopod",
      desc: "Gemini Flash dengan Google Search untuk riset studio, rilis, dan hak cipta. Disarankan untuk MOKULTUR CAPTION.",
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
          aiFormData = { ...aiFormData, ...json.config };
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

  // Edit states for each account
  let editingId: string | null = null;
  let formData: Record<string, any> = {};
  let isSaving = false;
  let isTesting = false;
  let statusMessage: { type: "success" | "error"; text: string } | null = null;

  function startEdit(acc: any) {
    editingId = acc.id;
    let meta = (acc.metadata || {}) as Record<string, any>;
    formData = {
      displayName: acc.displayName,
      externalAccountId: acc.externalAccountId,
      apiBaseUrl: meta.apiBaseUrl || (acc.platform === "instagram" ? `https://graph.instagram.com/${defaultMetaGraphApiVersion}` : `https://graph.facebook.com/${defaultMetaGraphApiVersion}`),
      defaultCollaborators: (meta.defaultCollaborators || []).join(", "),
      token: "", // left blank unless changing
      isActive: acc.isActive,
    };
    statusMessage = null;
  }

  function cancelEdit() {
    editingId = null;
    formData = {};
    statusMessage = null;
  }

  async function saveAccount(id: string) {
    isSaving = true;
    statusMessage = null;
    try {
      const res = await fetch(`/api/social-accounts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const resJson = await res.json();
      if (!res.ok || !resJson.success) {
        throw new Error(resJson.error || "Gagal menyimpan konfigurasi akun");
      }

      // Update local state
      socialAccounts = socialAccounts.map((a) => (a.id === id ? resJson.account : a));
      statusMessage = { type: "success", text: "Konfigurasi akun berhasil disimpan!" };
      editingId = null;
    } catch (err: any) {
      statusMessage = { type: "error", text: err.message || "Gagal menyimpan konfigurasi" };
    } finally {
      isSaving = false;
    }
  }

  async function testConnection(id: string) {
    isTesting = true;
    statusMessage = null;
    try {
      const res = await fetch(`/api/social-accounts/${id}/test`, {
        method: "POST",
      });
      const resJson = await res.json();
      if (!res.ok || !resJson.success) {
        throw new Error(resJson.error || "Uji koneksi gagal.");
      }
      statusMessage = { type: "success", text: resJson.message || "Koneksi berhasil diverifikasi!" };
    } catch (err: any) {
      statusMessage = { type: "error", text: err.message || "Gagal menghubungi server API platform" };
    } finally {
      isTesting = false;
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

<svelte:head><title>Settings · Mokusocial</title></svelte:head>

<div class="page-header mb-3">
  <h1 class="page-title">System settings</h1>
  <p class="text-secondary mb-0">Configure AI generation and local storage.</p>
</div>

{#if statusMessage}
  <div class="alert alert-dismissible {statusMessage.type === 'success' ? 'alert-success' : 'alert-danger'}" role={statusMessage.type === "success" ? "status" : "alert"}>
    {statusMessage.text}
    <button type="button" class="btn-close" on:click={() => (statusMessage = null)} aria-label="Tutup"></button>
  </div>
{/if}

<div class="row g-3 align-items-start settings-workspace">
  <div class="col-12 col-xxl-8">
    <!-- AI Model & Generation Settings -->
    <section class="card" aria-labelledby="ai-settings-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="ai-settings-title" class="card-title mb-0 d-flex align-items-center gap-2"><Icon name="sparkles" size={18} />AI Generation &amp; Model Configuration</h2>
          <div class="text-secondary small">Konfigurasi provider LLM, endpoint API, API key, model, dan parameter untuk pembuatan AI Caption otomatis.</div>
        </div>
        <div class="card-actions d-flex align-items-center gap-2 ms-auto">
          <span class="status status-secondary"><span class="status-dot"></span>{aiFormData.provider.toUpperCase()} Active</span>
          {#if aiConfig?.hasApiKey}<span class="text-success small">API key tersimpan</span>{/if}
        </div>
      </div>
      <div class="card-body vstack gap-4">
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
                <button type="button" on:click={() => selectAiPreset(preset)} aria-pressed={isSelected} class="btn btn-outline-secondary w-100 h-100 text-start d-flex flex-column align-items-stretch preset-button" class:active={isSelected}>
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
          <span class="form-check-label"><strong class="d-block">Riset dengan pencarian web</strong><span class="text-secondary">AI mencari studio, tanggal rilis, dan pemegang hak cipta di internet sebelum menulis. Fakta yang punya sumber dipakai di caption, dan sumbernya tampil di tab Caption.</span></span>
        </label>
        </div></div>

        <div class="border-top pt-3">
          <button type="button" on:click={() => (showSystemPrompt = !showSystemPrompt)} aria-expanded={showSystemPrompt} class="btn btn-ghost-secondary w-100 justify-content-between text-start text-wrap">
            <span class="d-flex align-items-center gap-2"><Icon name="captions" size={14} />Kustomisasi Master System Prompt (Editorial Tone)</span>
            <Icon name={showSystemPrompt ? "chevron-up" : "chevron-down"} size={16} />
          </button>
          {#if showSystemPrompt}
            <div class="mt-3">
              <textarea bind:value={aiFormData.systemPrompt} rows="8" placeholder="Kosongkan untuk menggunakan Default Mokultur System Prompt (Headline, Hook, Body, Metadata, Engagement, Disclaimer, 5 Hashtag)..." class="form-control font-monospace" aria-label="Master system prompt"></textarea>
              <div class="d-flex align-items-center justify-content-between form-hint">
                <span>Biarkan kosong untuk mempertahankan format standar 8 bagian Mokultur Caption.</span>
                {#if aiFormData.systemPrompt}<button type="button" class="btn btn-link btn-sm p-0" on:click={() => (aiFormData.systemPrompt = "")}>Reset ke Default</button>{/if}
              </div>
            </div>
          {/if}
        </div>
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

    <div class="mt-3"><TranscriptionSettingsCard config={data.transcriptionConfig} localModels={data.whisperModels} /></div>
  </div>

  <div class="col-12 col-xxl-4 vstack gap-3">
    <!-- Infrastructure & Storage -->
    <section class="card" aria-labelledby="infra-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="infra-title" class="card-title mb-0">Infrastructure &amp; Public Media Access</h2>
          <div class="text-secondary small">Penyimpanan aset video dan URL publik untuk crawler jejaring sosial.</div>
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

    {#if false}
    <!-- Legacy social connections are intentionally hidden while publishing is disabled. -->
    <section class="card" aria-labelledby="accounts-title">
      <div class="card-header">
        <div>
          <h2 id="accounts-title" class="card-title mb-0">Connected Publishing Accounts &amp; APIs</h2>
          <div class="text-secondary small">Kelola kredensial resmi, endpoint API, dan kolaborasi untuk Instagram, Facebook, dan TikTok.</div>
        </div>
      </div>
      <div class="list-group list-group-flush">
        {#each socialAccounts as acc}
          {@const isEditing = editingId === acc.id}
          {@const meta = (acc.metadata || {}) as Record<string, any>}
          <div class="list-group-item vstack gap-3">
            <div class="d-flex align-items-start justify-content-between gap-3">
              <div class="d-flex align-items-center gap-3">
                <span class="avatar bg-{acc.platform === 'instagram' ? 'pink' : acc.platform === 'tiktok' ? 'cyan' : 'blue'}-lt"><Icon name={acc.platform} size={22} /></span>
                <div>
                  <div class="d-flex align-items-center gap-2"><h3 class="h4 mb-0">{acc.displayName}</h3><span class="badge {acc.isActive ? 'bg-green-lt' : 'bg-secondary-lt'}">{acc.isActive ? 'Active' : 'Inactive'}</span></div>
                  <span class="text-secondary small font-monospace">ID: {acc.externalAccountId}</span>
                </div>
              </div>
              {#if !isEditing}
                <div class="btn-list flex-nowrap">
                  <button type="button" on:click={() => testConnection(acc.id)} disabled={isTesting} class="btn btn-sm btn-outline-secondary"><Icon name="activity" size={14} class="me-1" />Test Koneksi</button>
                  <button type="button" on:click={() => startEdit(acc)} class="btn btn-sm btn-primary">Edit Konfigurasi</button>
                </div>
              {/if}
            </div>
            {#if !isEditing}
              <div class="row g-3 font-monospace small">
                {#if acc.platform === 'instagram'}
                  <div class="col-md-4"><div class="subheader">API Endpoint</div><div class="text-truncate">{meta.apiBaseUrl || `https://graph.instagram.com/${defaultMetaGraphApiVersion}`}</div></div>
                  <div class="col-md-4"><div class="subheader">Default Collab Account</div><div class="fw-bold">{meta.defaultCollaborators?.length ? `@${meta.defaultCollaborators.join(', @')}` : '@ngobrolinkultur (Default)'}</div></div>
                  <div class="col-md-4"><div class="subheader">Reels Auto-Invite</div><div class="text-success fw-bold">Enabled</div></div>
                {:else if acc.platform === 'facebook'}
                  <div class="col-md-6"><div class="subheader">Page ID</div><div>{acc.externalAccountId}</div></div>
                  <div class="col-md-6"><div class="subheader">Publish Type</div><div>Page Video &amp; Reels</div></div>
                {:else if acc.platform === 'tiktok'}
                  <div class="col-md-6"><div class="subheader">Posting API</div><div>Direct Post v2 (PULL_FROM_URL)</div></div>
                  <div class="col-md-6"><div class="subheader">Video Privacy</div><div>Public</div></div>
                {/if}
              </div>
            {:else}
              <div class="row g-3 border-top pt-3">
                <div class="col-md-6"><label class="form-label">Display Name<input type="text" bind:value={formData.displayName} class="form-control" /></label></div>
                <div class="col-md-6"><label class="form-label">{acc.platform === 'instagram' ? 'Instagram User / Account ID' : acc.platform === 'facebook' ? 'Facebook Page ID' : 'TikTok Open ID'}<input type="text" bind:value={formData.externalAccountId} placeholder="e.g. 17841400000000" class="form-control font-monospace" /></label></div>
                {#if acc.platform === 'instagram'}
                  <div class="col-md-6">
                    <label class="form-label">API Endpoint (Pilih salah satu)
                      <select bind:value={formData.apiBaseUrl} class="form-select font-monospace">
                        <option value={`https://graph.instagram.com/${defaultMetaGraphApiVersion}`}>https://graph.instagram.com/{defaultMetaGraphApiVersion} (Instagram Platform API)</option>
                        <option value={`https://graph.facebook.com/${defaultMetaGraphApiVersion}`}>https://graph.facebook.com/{defaultMetaGraphApiVersion} (Meta Graph API)</option>
                      </select>
                    </label>
                    <div class="form-hint">Mendukung token Instagram Login for Business maupun Facebook Page Token.</div>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Default Instagram Collaborator<input type="text" bind:value={formData.defaultCollaborators} placeholder="e.g. ngobrolinkultur" class="form-control font-monospace" /></label>
                    <div class="form-hint">Akun yang otomatis di-invite collab saat posting Reels (misal: <strong>ngobrolinkultur</strong>).</div>
                  </div>
                {/if}
                <div class="col-12"><label class="form-label">Access Token (Long-Lived Token)<input type="password" bind:value={formData.token} placeholder="Masukkan token baru untuk memperbarui (kosongkan jika tidak diubah)" class="form-control font-monospace" /></label></div>
                <div class="col-12 d-flex justify-content-end gap-2">
                  <button type="button" on:click={cancelEdit} disabled={isSaving} class="btn btn-link link-secondary">Batal</button>
                  <button type="button" on:click={() => saveAccount(acc.id)} disabled={isSaving} class="btn btn-primary">{isSaving ? "Menyimpan..." : "Simpan Perubahan"}</button>
                </div>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </section>
    {/if}

    <!-- Data Management / Reset Content -->
    <section class="card border-danger" aria-labelledby="danger-title">
      <div class="card-header flex-wrap gap-2">
        <div>
          <h2 id="danger-title" class="card-title mb-0">Data Management &amp; Storage</h2>
          <div class="text-secondary small">Kelola penghapusan massal konten editorial dan pembersihan media storage.</div>
        </div>
        <span class="badge bg-red-lt ms-auto flex-shrink-0">Danger Zone</span>
      </div>
      <div class="card-body vstack gap-3">
        {#if deleteSuccessMessage}
          <div class="alert alert-success alert-dismissible mb-0" role="status">
            <div class="d-flex align-items-center gap-2"><Icon name="check-circle" size={16} />{deleteSuccessMessage}</div>
            <button type="button" class="btn-close" on:click={() => (deleteSuccessMessage = "")} aria-label="Tutup"></button>
          </div>
        {/if}
        <div class="d-flex flex-column align-items-start gap-3">
          <div>
            <h3 class="h4 mb-1">Hapus Semua Konten (Reset Content Library)</h3>
            <p class="text-secondary small mb-0">Menghapus seluruh rekaman konten, output video &amp; carousel, AI caption, riwayat publikasi, dan file media lokal.</p>
          </div>
          <button type="button" on:click={() => (showDeleteAllModal = true)} class="btn btn-outline-danger flex-shrink-0"><Icon name="trash" size={14} class="me-1" />Hapus Semua Konten</button>
        </div>
      </div>
    </section>
  </div>
</div>

<dialog class="app-dialog" use:modal={showDeleteAllModal} on:close={() => { if (!isDeletingAll) showDeleteAllModal = false; }} aria-labelledby="delete-all-title">
  <div class="modal-content">
    <div class="modal-status bg-danger"></div>
    <div class="modal-body text-center py-4">
      <Icon name="trash" size={48} class="text-danger mb-2" />
      <h3 id="delete-all-title" class="modal-title">Hapus Semua Konten?</h3>
      <p class="text-secondary">Tindakan ini akan menghapus seluruh data konten editorial, riwayat render video MP4, carousel gambar, AI caption, publikasi, dan file media di penyimpanan lokal.</p>
      <p class="fw-bold mb-0">Tindakan ini bersifat permanen dan tidak dapat dibatalkan.</p>
    </div>
    <div class="modal-footer">
      <div class="row g-2 w-100">
        <div class="col"><button type="button" disabled={isDeletingAll} on:click={() => (showDeleteAllModal = false)} class="btn btn-outline-secondary w-100">Batal</button></div>
        <div class="col"><button type="button" disabled={isDeletingAll} on:click={handleDeleteAllContent} class="btn btn-danger w-100">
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
