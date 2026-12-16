<script lang="ts">
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import AppUpdateCard from "$lib/components/AppUpdateCard.svelte";
  import StorageSettingsCard from "$lib/components/StorageSettingsCard.svelte";
  import TranscriptionSettingsCard from "$lib/components/TranscriptionSettingsCard.svelte";
  import SecuritySettingsCard from "$lib/components/SecuritySettingsCard.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { webSearchRoute } from "@ngomten/caption-engine/src/web-search";

  let { data } = $props();
  const envConfig = $derived(data.envConfig);
  const aiConfig = untrack(() => data.aiConfig);

  // AI Configuration state
  let aiFormData = $state({
    provider: aiConfig?.provider || "sumopod",
    apiBaseUrl: aiConfig?.apiBaseUrl || "https://ai.sumopod.com/v1",
    apiKey: "",
    model: aiConfig?.model || "MiniMax-M2.7-highspeed",
    fallbackModel: aiConfig?.fallbackModel || "",
    temperature: typeof aiConfig?.temperature === "number" ? aiConfig.temperature : 0.7,
    maxTokens: typeof aiConfig?.maxTokens === "number" ? aiConfig.maxTokens : 4096,
    webSearch: aiConfig?.webSearch !== false,
    searchApiKey: "",
  });
  let hasSearchApiKey = $state(Boolean(aiConfig?.hasSearchApiKey));
  // Where a caption's search goes with what the form holds now (a typed Tavily key counts).
  const searchRoute = $derived(webSearchRoute({
    webSearch: aiFormData.webSearch, apiBaseUrl: aiFormData.apiBaseUrl, model: aiFormData.model,
    hasSearchApiKey: hasSearchApiKey || !!aiFormData.searchApiKey.trim(),
  }));
  let isTestingSearch = $state(false);
  let searchTest = $state<{ ok: boolean; text: string } | null>(null);

  let showApiKey = $state(false);
  let isTestingAi = $state(false);
  let isSavingAi = $state(false);
  let aiStatusMessage = $state<{ type: "success" | "error"; text: string; latency?: number; preview?: string } | null>(null);

  const aiPresets: { id: string; provider: string; name: string; desc: string; apiBaseUrl: string; model: string; fallbackModel?: string }[] = [
    { id: "gemini-sumopod", provider: "sumopod", name: "Gemini via Sumopod", desc: "Gemini Flash dengan Google Search untuk riset studio, rilis, dan hak cipta. Disarankan untuk caption dengan metadata anime/film.", apiBaseUrl: "https://ai.sumopod.com/v1", model: "gemini/gemini-3.8-flash" },
    { id: "sumopod", provider: "sumopod", name: "Sumopod", desc: "Provider OpenAI-compatible untuk model AI yang tersedia di akun Sumopod.", apiBaseUrl: "https://ai.sumopod.com/v1", model: "MiniMax-M2.7-highspeed" },
    { id: "openai", provider: "openai", name: "OpenAI GPT", desc: "Model resmi OpenAI GPT-4o-mini / GPT-4o untuk penalaran mendalam.", apiBaseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
    { id: "anthropic", provider: "anthropic", name: "Anthropic Claude", desc: "Claude langsung dari API Anthropic (Messages API). Opus untuk tulisan terbaik, Sonnet sebagai cadangan saat Opus penuh.", apiBaseUrl: "https://api.anthropic.com/v1", model: "claude-opus-5-5", fallbackModel: "claude-sonnet-5-5" },
    { id: "groq", provider: "groq", name: "Groq (Ultra-Fast)", desc: "Inference ultra-cepat dengan arsitektur LPU (Llama 3.3 70B Versatile).", apiBaseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
    { id: "custom", provider: "custom", name: "Custom / Local LLM", desc: "Endpoint mandiri OpenAI-compatible (Ollama, DeepSeek, vLLM, proxy internal).", apiBaseUrl: "http://localhost:11434/v1", model: "deepseek-chat" },
  ];

  function selectAiPreset(preset: (typeof aiPresets)[0]) {
    aiFormData.provider = preset.provider;
    aiFormData.apiBaseUrl = preset.apiBaseUrl;
    aiFormData.model = preset.model;
    // A backup model belongs to one provider; another preset starts without one (or with its own).
    aiFormData.fallbackModel = preset.fallbackModel ?? "";
    aiStatusMessage = null;
  }

  async function testAiConnection() {
    isTestingAi = true;
    aiStatusMessage = null;
    try {
      const res = await fetch("/api/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: aiFormData.provider, apiBaseUrl: aiFormData.apiBaseUrl, apiKey: aiFormData.apiKey, model: aiFormData.model, temperature: aiFormData.temperature }),
      });
      const json = await res.json();
      aiStatusMessage = res.ok && json.success
        ? { type: "success", text: `Koneksi berhasil! Model "${json.model}" merespons dalam ${json.latencyMs}ms.`, latency: json.latencyMs, preview: json.responseText }
        : { type: "error", text: json.error || "Uji koneksi AI gagal.", latency: json.latencyMs };
    } catch (err: any) {
      aiStatusMessage = { type: "error", text: err.message || "Gagal menghubungi server pengujian AI" };
    } finally {
      isTestingAi = false;
    }
  }

  async function testWebSearch() {
    isTestingSearch = true;
    searchTest = null;
    try {
      const res = await fetch("/api/settings/ai/search-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiBaseUrl: aiFormData.apiBaseUrl, apiKey: aiFormData.apiKey, searchApiKey: aiFormData.searchApiKey }),
      });
      const json = await res.json().catch(() => ({}));
      searchTest = res.ok && json.success
        ? { ok: true, text: `Pencarian berjalan lewat ${json.via === "tavily" ? "Tavily" : "proxy AI"}: ${json.count} hasil dalam ${json.latencyMs}ms${json.firstTitle ? `, misalnya "${json.firstTitle}"` : ""}.` }
        : { ok: false, text: json.error || "Tes pencarian gagal." };
    } catch (err: any) {
      searchTest = { ok: false, text: err.message || "Gagal menghubungi server pengujian pencarian" };
    } finally {
      isTestingSearch = false;
    }
  }

  async function clearSearchApiKey() {
    const res = await fetch("/api/settings/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clearSearchApiKey: true }) });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      hasSearchApiKey = false;
      searchTest = null;
      toast.success(searchRoute === "none"
        ? "Kunci Tavily dihapus. Pencarian web tidak berjalan sampai kunci diisi lagi."
        : "Kunci Tavily dihapus. Pencarian web kembali lewat endpoint /v1/search proxy AI.");
    } else {
      toast.error(json.error || "Gagal menghapus kunci Tavily");
    }
  }

  async function saveAiSettings() {
    isSavingAi = true;
    aiStatusMessage = null;
    try {
      const res = await fetch("/api/settings/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(aiFormData) });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success("Konfigurasi AI disimpan dan langsung dipakai.");
        if (json.config) {
          aiFormData = { ...aiFormData, ...json.config, searchApiKey: "" };
          hasSearchApiKey = Boolean(json.config.hasSearchApiKey);
        }
      } else {
        aiStatusMessage = { type: "error", text: json.error || "Gagal menyimpan konfigurasi AI" };
      }
    } catch (err: any) {
      aiStatusMessage = { type: "error", text: err.message || "Terjadi kesalahan saat menyimpan" };
    } finally {
      isSavingAi = false;
    }
  }

  let isDeletingAll = $state(false);

  async function handleDeleteAllContent() {
    const name = $page.data.workspace?.name || "aktif";
    const confirmed = await confirmAction({
      title: `Hapus semua konten ${$page.data.workspace?.name || ""}?`,
      description: `Seluruh konten editorial workspace ${name} terhapus: render video MP4, carousel gambar, AI caption, publikasi, dan file medianya di penyimpanan lokal. Workspace lain tidak tersentuh. Tindakan ini permanen dan tidak dapat dibatalkan.`,
      confirmLabel: "Ya, hapus semua konten",
      destructive: true,
    });
    if (!confirmed) return;
    isDeletingAll = true;
    try {
      const res = await fetch("/api/content", { method: "DELETE" });
      const resJson = await res.json();
      if (res.ok && resJson.success) toast.success(resJson.message || "Seluruh data konten berhasil dibersihkan.");
      else toast.error(resJson.error || "Gagal menghapus semua konten.");
    } catch (err: any) {
      toast.error("Terjadi kesalahan: " + (err.message || "Gagal menghapus konten"));
    } finally {
      isDeletingAll = false;
    }
  }
  const code = "bg-muted text-foreground/70 rounded px-1 font-mono text-[0.8em]";
</script>

<svelte:head><title>Pengaturan · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Pengaturan sistem" description="Provider AI, transkripsi, penyimpanan, dan pembaruan aplikasi untuk semua workspace." />

  <div class="grid items-start gap-4 2xl:grid-cols-3">
    <div class="grid min-w-0 gap-4 2xl:col-span-2">
      <Card.Root role="region" aria-labelledby="ai-settings-title">
        <Card.Header class="flex flex-wrap items-start gap-3">
          <div class="grid gap-1.5">
            <Card.Title id="ai-settings-title" class="flex items-center gap-2 text-base"><Icon name="sparkles" />AI untuk caption</Card.Title>
            <Card.Description>Provider LLM, endpoint API, API key, model, dan parameter untuk pembuatan caption otomatis.</Card.Description>
          </div>
          <div class="ml-auto flex items-center gap-2">
            {#if aiConfig?.ready}<StatusBadge tone="success" label={`${aiFormData.provider.toUpperCase()} aktif`} />{:else}<StatusBadge tone="warning" label="Belum diatur" />{/if}
            {#if aiConfig?.hasApiKey}<span class="text-xs text-emerald-700 dark:text-emerald-400">API key tersimpan</span>{/if}
          </div>
        </Card.Header>
        <Card.Content class="grid gap-6">
          {#if !aiConfig?.ready && !aiStatusMessage}
            <Alert.Root role="status">
              <Icon name="info" />
              <Alert.Title>AI belum diatur</Alert.Title>
              <Alert.Description>Tanpa API key, caption, judul, dan saran AI lainnya tidak dibuat. Pilih provider, isi API key, lalu tekan Tes koneksi AI. AI yang jalan di server ini (mis. Ollama) tidak butuh key.</Alert.Description>
            </Alert.Root>
          {/if}
          {#if aiStatusMessage}
            <Alert.Root variant={aiStatusMessage.type === "success" ? "default" : "destructive"} role={aiStatusMessage.type === "success" ? "status" : "alert"}>
              <Icon name={aiStatusMessage.type === "success" ? "check-circle" : "warning"} />
              <Alert.Title>{aiStatusMessage.text}</Alert.Title>
              {#if aiStatusMessage.preview}
                <Alert.Description><span class="text-muted-foreground block text-xs">Contoh respons LLM:</span><span class="font-mono text-xs">"{aiStatusMessage.preview}"</span></Alert.Description>
              {/if}
            </Alert.Root>
          {/if}

          <fieldset class="grid gap-3">
            <legend class="mb-3 text-sm font-medium">Pilih preset provider LLM</legend>
            <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {#each aiPresets as preset (preset.id)}
                {@const isSelected = aiFormData.provider === preset.provider && (preset.id === "gemini-sumopod") === /gemini/i.test(aiFormData.model)}
                <button type="button" onclick={() => selectAiPreset(preset)} aria-pressed={isSelected}
                  class={cn("focus-visible:ring-ring/50 grid content-start gap-1 rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-[3px]", isSelected ? "border-primary ring-primary ring-1" : "hover:bg-accent")}>
                  <span class="flex items-center justify-between text-sm font-semibold">{preset.name}{#if isSelected}<Icon name="check" size={14} />{/if}</span>
                  <span class="text-muted-foreground text-xs leading-snug">{preset.desc}</span>
                  <span class="text-muted-foreground mt-1 truncate font-mono text-xs">{preset.model}</span>
                </button>
              {/each}
            </div>
          </fieldset>

          <div class="grid gap-4 md:grid-cols-2">
            <div class="grid gap-2">
              <Label for="ai-base-url">API Base URL</Label>
              <Input id="ai-base-url" class="font-mono" bind:value={aiFormData.apiBaseUrl} placeholder={aiFormData.provider === "anthropic" ? "https://api.anthropic.com/v1" : "https://ai.sumopod.com/v1"} />
              {#if aiFormData.provider === "anthropic"}
                <p class="text-muted-foreground text-xs">Anthropic memakai Messages API (<code class={code}>/messages</code>) dengan API key dari console.anthropic.com.</p>
              {:else}
                <p class="text-muted-foreground text-xs">Mendukung endpoint v1 OpenAI-compatible apa pun (<code class={code}>/chat/completions</code>).</p>
              {/if}
            </div>
            <div class="grid gap-2">
              <Label for="ai-model">Model AI</Label>
              <Input id="ai-model" class="font-mono" bind:value={aiFormData.model} placeholder="MiniMax-M2.7-highspeed" />
              <p class="text-muted-foreground text-xs">Contoh: <code class={code}>claude-opus-5-5</code>, <code class={code}>gpt-4o-mini</code>, <code class={code}>MiniMax-M2.7-highspeed</code></p>
            </div>
            <div class="grid gap-2 md:col-span-2">
              <Label for="ai-fallback-model">Model cadangan (opsional)</Label>
              <Input id="ai-fallback-model" class="font-mono" bind:value={aiFormData.fallbackModel} placeholder={aiFormData.provider === "anthropic" ? "claude-sonnet-5-5" : "Kosongkan kalau tidak perlu"} />
              <p class="text-muted-foreground text-xs">Dicoba sekali kalau model utama sedang penuh (HTTP 429, 503 atau 529), dengan provider dan API key yang sama. Kosongkan kalau tidak perlu.</p>
            </div>
            <div class="grid gap-2 md:col-span-2">
              <Label for="ai-key">API key / secret token</Label>
              <div class="flex gap-2">
                <Input id="ai-key" type={showApiKey ? "text" : "password"} class="font-mono" bind:value={aiFormData.apiKey} placeholder={aiFormData.provider === "anthropic" ? "sk-ant-..." : "sk-..."} />
                <Button variant="outline" onclick={() => (showApiKey = !showApiKey)} aria-pressed={showApiKey}>{showApiKey ? "Sembunyikan" : "Tampilkan"}</Button>
              </div>
            </div>
            <div class="grid gap-2">
              <div class="flex items-center justify-between">
                <Label for="ai-temperature">Temperature (kreativitas)</Label>
                <Badge variant="secondary" class="font-mono tabular-nums">{aiFormData.temperature}</Badge>
              </div>
              <input id="ai-temperature" type="range" min="0.0" max="1.0" step="0.05" bind:value={aiFormData.temperature} class="accent-primary h-5 w-full" />
              <div class="text-muted-foreground flex flex-wrap justify-between gap-1 text-xs"><span>0.0 (presisi)</span><span>0.7 (rekomendasi)</span><span>1.0 (kreatif)</span></div>
            </div>
            <div class="grid gap-2">
              <Label for="ai-max-tokens">Max tokens</Label>
              <Input id="ai-max-tokens" type="number" min={200} max={16000} step={50} class="font-mono" bind:value={aiFormData.maxTokens} />
              <p class="text-muted-foreground text-xs">Batas panjang respons maksimum (default 4096). Model Gemini memakai minimal 4096 karena sebagian token dipakai untuk berpikir.</p>
            </div>
          </div>

          <div class="grid gap-4 rounded-lg border p-4">
            <div class="flex items-start gap-3">
              <Switch id="ai-web-search" bind:checked={aiFormData.webSearch} class="mt-0.5" />
              <Label for="ai-web-search" class="grid gap-1 font-normal">
                <span class="font-medium">Riset dengan pencarian web</span>
                <span class="text-muted-foreground text-xs leading-snug">AI mencari studio, tanggal rilis, dan pemegang hak cipta di internet sebelum menulis. Fakta yang punya sumber dipakai di caption, dan sumbernya tampil di tab Caption.</span>
              </Label>
            </div>
            {#if aiFormData.webSearch}
              <div class="grid gap-2">
                <Label for="ai-search-key">Tavily API key</Label>
                <div class="flex flex-wrap gap-2">
                  <Input id="ai-search-key" type="password" autocomplete="off" class="min-w-0 flex-1 basis-56 font-mono" bind:value={aiFormData.searchApiKey} placeholder={hasSearchApiKey ? "Tersimpan — isi untuk mengganti" : "tvly-..."} aria-describedby="ai-search-hint" />
                  <Button variant="outline" onclick={testWebSearch} disabled={isTestingSearch || isSavingAi} data-testid="ai-search-test">
                    {#if isTestingSearch}<Icon name="loader" class="animate-spin" />Menguji…{:else}<Icon name="search" />Tes pencarian{/if}
                  </Button>
                </div>
                <p id="ai-search-hint" class="text-muted-foreground text-xs" data-testid="ai-search-route" data-route={searchRoute}>
                  {#if aiFormData.searchApiKey.trim()}Kunci ini dipakai setelah konfigurasi disimpan. Tes pencarian sudah memakainya.
                  {:else if hasSearchApiKey}Pencarian web langsung ke Tavily. <button type="button" class="text-foreground underline underline-offset-4" onclick={clearSearchApiKey}>Hapus kunci</button>
                  {:else if searchRoute === "none"}<strong class="text-amber-700 dark:text-amber-400 font-medium">Pencarian web belum berjalan.</strong> Anthropic tidak punya pencarian sendiri, jadi caption ditulis tanpa sumber dan data karya (studio, rilis, hak cipta) kosong. Isi kunci dari <a class="text-foreground underline underline-offset-4" href="https://app.tavily.com" target="_blank" rel="noreferrer">app.tavily.com</a>, lalu simpan.
                  {:else if searchRoute === "google"}Kosong: Gemini mencari dengan Google Search bawaannya. Isi kunci ini kalau hasil pencarian Tavily juga ingin dipakai.
                  {:else}Kosong: pencarian lewat endpoint <code class={code}>/v1/search</code> proxy AI. Tes pencarian memastikan proxy ini punya pencarian; kalau tidak (misalnya kiro.rs), isi kunci ini.{/if}
                </p>
                {#if searchTest}
                  <p class={cn("text-xs", searchTest.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")} role={searchTest.ok ? "status" : "alert"} data-testid="ai-search-test-result">{searchTest.text}</p>
                {/if}
              </div>
            {/if}
          </div>

          <p class="text-muted-foreground text-xs">Gaya caption (prompt, format, penutup) diatur per workspace oleh admin workspace di halaman Profil caption. Pengaturan di sini hanya provider AI yang dipakai semua workspace.</p>
        </Card.Content>
        <Card.Footer class="flex flex-col justify-between gap-2 border-t sm:flex-row">
          <Button variant="outline" onclick={testAiConnection} disabled={isTestingAi || isSavingAi}>
            {#if isTestingAi}<Icon name="loader" class="animate-spin" />Menguji koneksi…{:else}<Icon name="activity" />Tes koneksi AI{/if}
          </Button>
          <Button onclick={saveAiSettings} disabled={isTestingAi || isSavingAi}>
            {#if isSavingAi}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}<Icon name="sparkles" />Simpan konfigurasi AI{/if}
          </Button>
        </Card.Footer>
      </Card.Root>

      <TranscriptionSettingsCard config={data.transcriptionConfig} localModels={data.whisperModels ?? []} />
    </div>

    <div class="grid min-w-0 gap-4">
      <SecuritySettingsCard mail={data.mail} security={data.security} />

      <StorageSettingsCard />

      <Card.Root class="gap-0 py-0" role="region" aria-labelledby="infra-title">
        <Card.Header class="border-b py-4">
          <Card.Title id="infra-title" class="text-base">Akses media</Card.Title>
          <Card.Description>Alamat publik untuk file media yang dibaca crawler jejaring sosial.</Card.Description>
        </Card.Header>
        <dl>
          <div class="grid gap-1 px-6 py-3">
            <dt class="text-muted-foreground text-xs font-medium">Public base URL (crawler media)</dt>
            <dd class="font-mono text-sm font-medium break-all">{envConfig.publicAppUrl}</dd>
            <dd class="text-muted-foreground text-xs">Dipakai untuk menyajikan file media yang bisa diunduh.</dd>
          </div>
        </dl>
      </Card.Root>

      <AppUpdateCard />

      <Card.Root class="border-destructive/40" role="region" aria-labelledby="danger-title">
        <Card.Header class="flex flex-wrap items-start gap-3">
          <div class="grid gap-1.5">
            <Card.Title id="danger-title" class="text-base">Kelola data</Card.Title>
            <Card.Description>Penghapusan massal konten editorial dan pembersihan media storage.</Card.Description>
          </div>
          <Badge variant="outline" class="text-destructive border-destructive/40 ml-auto">Zona berbahaya</Badge>
        </Card.Header>
        <Card.Content class="grid gap-3">
          <div class="grid gap-1">
            <h2 class="text-sm font-semibold">Hapus semua konten {$page.data.workspace?.name || ""}</h2>
            <p class="text-muted-foreground text-xs">Menghapus seluruh konten workspace aktif ({$page.data.workspace?.name || "-"}): output video &amp; carousel, AI caption, riwayat publikasi, dan file medianya. Workspace lain tidak tersentuh.</p>
          </div>
          <Button variant="outline" class="text-destructive hover:text-destructive w-fit" onclick={handleDeleteAllContent} disabled={!$page.data.workspace || isDeletingAll}>
            <Icon name={isDeletingAll ? "loader" : "trash"} class={isDeletingAll ? "animate-spin" : ""} />{isDeletingAll ? "Menghapus semua…" : "Hapus semua konten"}
          </Button>
        </Card.Content>
      </Card.Root>
    </div>
  </div>
</div>
