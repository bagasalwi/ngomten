<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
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

<div class="space-y-8 max-w-4xl pb-16">
  <!-- Header -->
  <div>
    <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">System settings</h1>
    <p class="text-xs text-neutral-600 dark:text-slate-400 mt-1">
      Configure AI generation and local storage.
    </p>
  </div>

  {#if statusMessage}
    <div
      class="p-4 rounded-xl text-xs font-semibold flex items-center justify-between {statusMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40' : 'bg-red-50 text-red-800 border border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/40'}"
    >
      <span>{statusMessage.text}</span>
      <button on:click={() => (statusMessage = null)} class="opacity-70 hover:opacity-100 text-base leading-none">&times;</button>
    </div>
  {/if}

  <!-- AI Model & Generation Settings Card -->
  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-200/70 dark:border-white/5 pb-4 gap-2">
      <div>
        <div class="flex items-center gap-2">
          <Icon name="sparkles" size={18} class="text-neutral-900 dark:text-white" />
          <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">AI Generation & Model Configuration</h3>
        </div>
        <p class="text-[11px] text-neutral-500 dark:text-slate-400 mt-1">
          Konfigurasi provider LLM, endpoint API, API key, model, dan parameter untuk pembuatan AI Caption otomatis.
        </p>
      </div>
      <div class="flex items-center gap-2 self-start sm:self-auto">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white">
          ● {aiFormData.provider.toUpperCase()} Active
        </span>
        {#if aiConfig?.hasApiKey}
          <span class="text-[10px] text-emerald-600 dark:text-emerald-400">API key tersimpan</span>
        {/if}
      </div>
    </div>

    {#if aiStatusMessage}
      <div
        class="p-4 rounded-xl text-xs space-y-2 {aiStatusMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40' : 'bg-red-50 text-red-800 border border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/40'}"
      >
        <div class="flex items-center justify-between font-semibold">
          <div class="flex items-center gap-2">
            <Icon name={aiStatusMessage.type === 'success' ? 'check-circle' : 'warning'} size={15} />
            <span>{aiStatusMessage.text}</span>
          </div>
          <button on:click={() => (aiStatusMessage = null)} class="opacity-70 hover:opacity-100 text-base leading-none">&times;</button>
        </div>
        {#if aiStatusMessage.preview}
          <div class="p-2.5 rounded-lg bg-black/5 dark:bg-black/30 border border-black/10 dark:border-white/10 font-mono text-[11px] leading-relaxed text-neutral-800 dark:text-neutral-200">
            <span class="text-[9px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block mb-0.5">Contoh Respon LLM:</span>
            "{aiStatusMessage.preview}"
          </div>
        {/if}
      </div>
    {/if}

    <!-- Provider Preset Pills -->
    <div class="space-y-2">
      <label class="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-slate-400">
        Pilih Preset Provider LLM
      </label>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {#each aiPresets as preset}
          {@const isSelected = aiFormData.provider === preset.provider && (preset.id === "gemini-sumopod") === /gemini/i.test(aiFormData.model)}
          <button
            type="button"
            on:click={() => selectAiPreset(preset)}
            class="p-3 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer {isSelected
              ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white shadow-xs font-bold'
              : 'bg-neutral-50 dark:bg-[#0B0D11] text-neutral-800 dark:text-slate-200 border-neutral-200 dark:border-white/10 hover:border-neutral-400 dark:hover:border-white/30'}"
          >
            <div>
              <div class="flex items-center justify-between mb-1">
                <span class="text-xs font-bold">{preset.name}</span>
                {#if isSelected}
                  <span class="w-1.5 h-1.5 rounded-full bg-[#F1FF32] dark:bg-black"></span>
                {/if}
              </div>
              <p class="text-[10px] leading-relaxed opacity-70 {isSelected ? 'text-neutral-200 dark:text-neutral-800' : 'text-neutral-500 dark:text-slate-400'}">
                {preset.desc}
              </p>
            </div>
            <span class="text-[9px] font-mono mt-2 opacity-60 truncate block">{preset.model}</span>
          </button>
        {/each}
      </div>
    </div>

    <!-- Inputs Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
      <div>
        <label for="ai-base-url" class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
          API Base URL (OpenAI-Compatible)
        </label>
        <input
          id="ai-base-url"
          type="text"
          bind:value={aiFormData.apiBaseUrl}
          placeholder="https://ai.sumopod.com/v1"
          class="w-full px-3 py-2 rounded-lg text-xs bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
        />
        <p class="text-[10px] text-neutral-500 dark:text-slate-500 mt-1">
          Mendukung endpoint v1 apa pun (`/chat/completions`).
        </p>
      </div>

      <div>
        <label for="ai-model" class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
          Model AI
        </label>
        <input
          id="ai-model"
          type="text"
          bind:value={aiFormData.model}
          placeholder="MiniMax-M2.7-highspeed"
          class="w-full px-3 py-2 rounded-lg text-xs bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
        />
        <p class="text-[10px] text-neutral-500 dark:text-slate-500 mt-1">
          Contoh: `MiniMax-M2.7-highspeed`, `gpt-4o-mini`, `llama-3.3-70b-versatile`
        </p>
      </div>

      <div class="md:col-span-2">
        <label for="ai-key" class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
          API Key / Secret Token
        </label>
        <div class="relative">
          <input
            id="ai-key"
            type={showApiKey ? "text" : "password"}
            bind:value={aiFormData.apiKey}
            placeholder="sk-..."
            class="w-full pl-3 pr-20 py-2 rounded-lg text-xs bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
          />
          <button
            type="button"
            on:click={() => (showApiKey = !showApiKey)}
            class="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded text-[10px] font-bold text-neutral-600 dark:text-neutral-300 hover:text-black dark:hover:text-white bg-neutral-200/70 dark:bg-white/10 transition-colors cursor-pointer"
          >
            {showApiKey ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-1">
          <label for="ai-temperature" class="text-xs font-semibold text-neutral-700 dark:text-slate-300">
            Temperature (Kreativitas)
          </label>
          <span class="text-xs font-mono font-bold text-neutral-900 dark:text-white">{aiFormData.temperature}</span>
        </div>
        <input
          id="ai-temperature"
          type="range"
          min="0.0"
          max="1.0"
          step="0.05"
          bind:value={aiFormData.temperature}
          class="w-full accent-black dark:accent-white cursor-pointer"
        />
        <div class="flex justify-between text-[10px] text-neutral-400 dark:text-slate-500 mt-0.5">
          <span>0.0 (Presisi/Kaku)</span>
          <span>0.7 (Rekomendasi)</span>
          <span>1.0 (Kreatif)</span>
        </div>
      </div>

      <div>
        <label for="ai-max-tokens" class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
          Max Tokens
        </label>
        <input
          id="ai-max-tokens"
          type="number"
          min="200"
          max="16000"
          step="50"
          bind:value={aiFormData.maxTokens}
          class="w-full px-3 py-2 rounded-lg text-xs bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
        />
        <p class="text-[10px] text-neutral-500 dark:text-slate-500 mt-1">
          Batas panjang respon maksimum token (default: 4096). Model Gemini memakai minimal 4096 karena sebagian token dipakai untuk berpikir.
        </p>
      </div>
    </div>

    <label class="flex items-start gap-3 rounded-xl border border-neutral-200 dark:border-white/10 p-3 cursor-pointer">
      <input type="checkbox" bind:checked={aiFormData.webSearch} class="mt-0.5 h-5 w-5 accent-black dark:accent-white" />
      <span class="text-xs leading-relaxed text-neutral-700 dark:text-slate-300">
        <strong class="block text-sm text-neutral-900 dark:text-white">Riset dengan Google Search</strong>
        Untuk model Gemini, AI mencari studio, tanggal rilis, dan pemegang hak cipta di internet. Fakta yang punya sumber dipakai di caption, dan sumbernya tampil di tab Caption.
      </span>
    </label>

    <!-- Collapsible System Prompt / Editorial Guidelines -->
    <div class="border-t border-neutral-200/70 dark:border-white/5 pt-4">
      <button
        type="button"
        on:click={() => (showSystemPrompt = !showSystemPrompt)}
        class="flex items-center justify-between w-full text-left text-xs font-bold text-neutral-700 hover:text-black dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
      >
        <span class="flex items-center gap-1.5">
          <Icon name="captions" size={14} />
          <span>Kustomisasi Master System Prompt (Editorial Tone)</span>
        </span>
        <span class="font-mono text-[11px] text-neutral-400">{showSystemPrompt ? "▲ Tutup" : "▼ Buka Editor"}</span>
      </button>

      {#if showSystemPrompt}
        <div class="mt-3 space-y-2">
          <textarea
            bind:value={aiFormData.systemPrompt}
            rows="8"
            placeholder="Kosongkan untuk menggunakan Default Mokultur System Prompt (Headline, Hook, Body, Metadata, Engagement, Disclaimer, 5 Hashtag)..."
            class="w-full p-3 rounded-xl text-xs bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono leading-relaxed focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
          ></textarea>
          <div class="flex items-center justify-between text-[10px] text-neutral-500 dark:text-slate-500">
            <span>Biarkan kosong untuk mempertahankan format standar 8 bagian Mokultur Caption.</span>
            {#if aiFormData.systemPrompt}
              <button
                type="button"
                on:click={() => (aiFormData.systemPrompt = "")}
                class="text-neutral-700 dark:text-neutral-300 hover:underline cursor-pointer"
              >
                Reset ke Default
              </button>
            {/if}
          </div>
        </div>
      {/if}
    </div>

    <!-- Action Bar -->
    <div class="border-t border-neutral-200/70 dark:border-white/5 pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
      <button
        type="button"
        on:click={testAiConnection}
        disabled={isTestingAi || isSavingAi}
        class="px-4 py-2 rounded-xl text-xs font-semibold border border-neutral-300 dark:border-white/20 hover:bg-neutral-100 dark:hover:bg-white/5 transition-colors text-neutral-800 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {#if isTestingAi}
          <Icon name="refresh" size={13} class="animate-spin" />
          <span>Menguji Koneksi...</span>
        {:else}
          <Icon name="activity" size={14} />
          <span>Test Koneksi AI</span>
        {/if}
      </button>

      <button
        type="button"
        on:click={saveAiSettings}
        disabled={isTestingAi || isSavingAi}
        class="px-5 py-2 rounded-xl text-xs font-bold bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
      >
        {#if isSavingAi}
          <Icon name="refresh" size={13} class="animate-spin" />
          <span>Menyimpan...</span>
        {:else}
          <Icon name="sparkles" size={14} />
          <span>Simpan Konfigurasi AI</span>
        {/if}
      </button>
    </div>
  </div>

  <!-- Infrastructure & Storage Card -->
  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-4">
    <div class="flex items-center justify-between border-b border-neutral-200/70 dark:border-white/5 pb-3">
      <div>
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Infrastructure & Public Media Access</h3>
        <p class="text-[11px] text-neutral-500 dark:text-slate-400">Penyimpanan aset video dan URL publik untuk crawler jejaring sosial.</p>
      </div>
      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white">
        ● Local Storage Active
      </span>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
      <div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/5 space-y-1">
        <span class="text-neutral-500 dark:text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Storage Directory</span>
        <span class="font-mono text-neutral-900 dark:text-white font-medium">storage/uploads/ (Local Disk)</span>
        <p class="text-[10px] text-neutral-500 dark:text-slate-500 pt-1">Bebas dari dependensi MinIO / Cloud S3 pihak ketiga.</p>
      </div>

      <div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/5 space-y-1">
        <span class="text-neutral-500 dark:text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Public Base URL (Media Crawler)</span>
        <span class="font-mono text-neutral-900 dark:text-white font-bold">{envConfig.publicAppUrl}</span>
        <p class="text-[10px] text-neutral-500 dark:text-slate-500 pt-1">Base URL used to serve downloadable media files.</p>
      </div>
    </div>
  </div>

  {#if false}
  <!-- Legacy social connections are intentionally hidden while publishing is disabled. -->
  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-6">
    <div class="border-b border-neutral-200/70 dark:border-white/5 pb-3 flex items-center justify-between">
      <div>
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Connected Publishing Accounts & APIs</h3>
        <p class="text-[11px] text-neutral-500 dark:text-slate-400">Kelola kredensial resmi, endpoint API, dan kolaborasi untuk Instagram, Facebook, dan TikTok.</p>
      </div>
    </div>

    <div class="space-y-4">
      {#each socialAccounts as acc}
        {@const isEditing = editingId === acc.id}
        {@const meta = (acc.metadata || {}) as Record<string, any>}

        <div class="p-5 rounded-2xl bg-neutral-50/70 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 space-y-4 transition-all">
          <div class="flex items-start justify-between">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl flex items-center justify-center {acc.platform === 'instagram' ? 'bg-pink-500/10 text-pink-500' : acc.platform === 'tiktok' ? 'bg-cyan-500/10 text-cyan-500' : 'bg-blue-500/10 text-blue-500'}">
                <Icon name={acc.platform} size={22} />
              </div>
              <div>
                <div class="flex items-center gap-2">
                  <h4 class="font-bold text-sm text-neutral-900 dark:text-white">{acc.displayName}</h4>
                  <span class="inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold uppercase {acc.isActive ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-neutral-200 text-neutral-600'}">
                    {acc.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <span class="text-[11px] text-neutral-500 dark:text-slate-400 font-mono">ID: {acc.externalAccountId}</span>
              </div>
            </div>

            {#if !isEditing}
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  on:click={() => testConnection(acc.id)}
                  disabled={isTesting}
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-neutral-300 dark:border-white/20 hover:bg-neutral-100 dark:hover:bg-white/5 transition-colors text-neutral-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Icon name="activity" size={14} />
                  <span>Test Koneksi</span>
                </button>
                <button
                  type="button"
                  on:click={() => startEdit(acc)}
                  class="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-colors shadow-xs"
                >
                  Edit Konfigurasi
                </button>
              </div>
            {/if}
          </div>

          <!-- Summary info when not editing -->
          {#if !isEditing}
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs font-mono border-t border-neutral-200/50 dark:border-white/5">
              {#if acc.platform === 'instagram'}
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">API Endpoint:</span>
                  <span class="text-neutral-900 dark:text-white font-medium truncate block">{meta.apiBaseUrl || `https://graph.instagram.com/${defaultMetaGraphApiVersion}`}</span>
                </div>
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Default Collab Account:</span>
                  <span class="text-neutral-900 dark:text-white font-bold">{meta.defaultCollaborators?.length ? `@${meta.defaultCollaborators.join(', @')}` : '@ngobrolinkultur (Default)'}</span>
                </div>
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Reels Auto-Invite:</span>
                  <span class="text-emerald-600 dark:text-emerald-400 font-bold">Enabled</span>
                </div>
              {:else if acc.platform === 'facebook'}
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Page ID:</span>
                  <span class="text-neutral-900 dark:text-white font-medium">{acc.externalAccountId}</span>
                </div>
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Publish Type:</span>
                  <span class="text-neutral-900 dark:text-white font-medium">Page Video & Reels</span>
                </div>
              {:else if acc.platform === 'tiktok'}
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Posting API:</span>
                  <span class="text-neutral-900 dark:text-white font-medium">Direct Post v2 (PULL_FROM_URL)</span>
                </div>
                <div>
                  <span class="text-neutral-500 dark:text-slate-500 block text-[10px]">Video Privacy:</span>
                  <span class="text-neutral-900 dark:text-white font-medium">Public</span>
                </div>
              {/if}
            </div>
          {:else}
            <!-- Inline Edit Form -->
            <div class="pt-3 border-t border-neutral-200 dark:border-white/10 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">Display Name</label>
                  <input
                    type="text"
                    bind:value={formData.displayName}
                    class="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                  />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
                    {acc.platform === 'instagram' ? 'Instagram User / Account ID' : acc.platform === 'facebook' ? 'Facebook Page ID' : 'TikTok Open ID'}
                  </label>
                  <input
                    type="text"
                    bind:value={formData.externalAccountId}
                    placeholder="e.g. 17841400000000"
                    class="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                  />
                </div>
              </div>

              {#if acc.platform === 'instagram'}
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
                      API Endpoint (Pilih salah satu)
                    </label>
                    <select
                      bind:value={formData.apiBaseUrl}
                      class="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                    >
                      <option value={`https://graph.instagram.com/${defaultMetaGraphApiVersion}`}>https://graph.instagram.com/{defaultMetaGraphApiVersion} (Instagram Platform API)</option>
                      <option value={`https://graph.facebook.com/${defaultMetaGraphApiVersion}`}>https://graph.facebook.com/{defaultMetaGraphApiVersion} (Meta Graph API)</option>
                    </select>
                    <p class="text-[10px] text-neutral-500 dark:text-slate-400 mt-1">
                      Mendukung token Instagram Login for Business maupun Facebook Page Token.
                    </p>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
                      Default Instagram Collaborator
                    </label>
                    <input
                      type="text"
                      bind:value={formData.defaultCollaborators}
                      placeholder="e.g. ngobrolinkultur"
                      class="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                    />
                    <p class="text-[10px] text-neutral-500 dark:text-slate-400 mt-1">
                      Akun yang otomatis di-invite collab saat posting Reels (misal: <strong>ngobrolinkultur</strong>).
                    </p>
                  </div>
                </div>
              {/if}

              <div>
                <label class="block text-xs font-semibold text-neutral-700 dark:text-slate-300 mb-1">
                  Access Token (Long-Lived Token)
                </label>
                <input
                  type="password"
                  bind:value={formData.token}
                  placeholder="Masukkan token baru untuk memperbarui (kosongkan jika tidak diubah)"
                  class="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                />
              </div>

              <div class="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  on:click={cancelEdit}
                  disabled={isSaving}
                  class="px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-slate-300 dark:hover:text-white"
                >
                  Batal
                </button>
                <button
                  type="button"
                  on:click={() => saveAccount(acc.id)}
                  disabled={isSaving}
                  class="px-4 py-1.5 rounded-lg text-xs font-bold bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-colors shadow-xs"
                >
                  {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </div>

  {/if}

  <!-- Data Management / Reset Content Section -->
  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-4">
    <div class="flex items-center justify-between">
      <div>
        <h2 class="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider">
          Data Management & Storage
        </h2>
        <p class="text-xs text-neutral-600 dark:text-slate-400 mt-0.5">
          Kelola penghapusan massal konten editorial dan pembersihan media storage.
        </p>
      </div>
      <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
        Danger Zone
      </span>
    </div>

    {#if deleteSuccessMessage}
      <div class="p-3.5 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-semibold text-neutral-900 dark:text-neutral-100 flex items-center justify-between shadow-xs">
        <div class="flex items-center gap-2">
          <Icon name="check-circle" size={16} class="text-black dark:text-white" />
          <span>{deleteSuccessMessage}</span>
        </div>
        <button on:click={() => (deleteSuccessMessage = "")} class="text-neutral-400 hover:text-neutral-700 dark:hover:text-white text-base leading-none">&times;</button>
      </div>
    {/if}

    <div class="border-t border-neutral-100 dark:border-white/5 pt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div>
        <h4 class="text-xs font-bold text-neutral-900 dark:text-white">Hapus Semua Konten (Reset Content Library)</h4>
        <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
          Menghapus seluruh rekaman konten, output video & carousel, AI caption, riwayat publikasi, dan file media lokal.
        </p>
      </div>

      <button
        type="button"
        on:click={() => (showDeleteAllModal = true)}
        class="px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white hover:bg-neutral-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:text-black dark:hover:text-white text-xs font-bold flex items-center gap-2 transition-colors shadow-xs cursor-pointer shrink-0"
      >
        <Icon name="trash" size={14} />
        <span>Hapus Semua Konten</span>
      </button>
    </div>
  </div>
</div>

<!-- Modal Konfirmasi Hapus Semua Konten -->
{#if showDeleteAllModal}
  <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
    <div class="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-start gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-black dark:text-white shrink-0">
          <Icon name="trash" size={20} />
        </div>
        <div>
          <h3 class="text-base font-bold text-neutral-900 dark:text-white">Hapus Semua Konten?</h3>
          <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
            Tindakan ini akan menghapus seluruh data konten editorial, riwayat render video MP4, carousel gambar, AI caption, publikasi, dan file media di penyimpanan lokal.
          </p>
          <p class="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mt-2">
            ⚠️ Tindakan ini bersifat permanen dan tidak dapat dibatalkan.
          </p>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <button
          type="button"
          disabled={isDeletingAll}
          on:click={() => (showDeleteAllModal = false)}
          class="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
        >
          Batal
        </button>

        <button
          type="button"
          disabled={isDeletingAll}
          on:click={handleDeleteAllContent}
          class="px-4 py-2 rounded-xl text-xs font-bold bg-black hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
        >
          {#if isDeletingAll}
            <Icon name="refresh" size={13} class="animate-spin" />
            <span>Menghapus Semua...</span>
          {:else}
            <Icon name="trash" size={13} />
            <span>Ya, Hapus Semua Konten</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
