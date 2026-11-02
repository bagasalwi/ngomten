/**
 * The caption panel's state for one content: the work identity, the form (konteks, gaya), the
 * "Buat 3 pilihan" run and its poll, and an edit in progress. The editor shows the panel only
 * while its Caption task is open, so the state lives here (one per content, browser only) and
 * survives switching tasks; a run that finishes while the panel is closed says so in a toast.
 */
import { browser } from "$app/environment";
import { goto } from "$app/navigation";
import { toast } from "svelte-sonner";
import { workIdentityFromMetadata, type WorkIdentity } from "@mokusocial/shared/src/work-identity";
import { contentOriginFromMetadata, contextFromSourcePost, sourcePostFromMetadata, suggestContentOrigin, type ContentOrigin, type SourcePost } from "@mokusocial/shared/src/source-post";
import { contentTypeFromMetadata, type ContentTypeId } from "@mokusocial/caption-engine/src/content-types";
import { EMPTY_CAPTION_STYLE, normalizeCaptionStyle, sameCaptionStyle, isEmptyCaptionStyle, type CaptionStyle } from "@mokusocial/caption-engine/src/style";
import { isOpenGeneration, type CaptionGenerationView } from "@mokusocial/caption-engine/src/generation";
import { captionFields, captionFromFields, captionFromStored, parseRenderedCaption, type CaptionFieldKey, type CaptionFields, type RewritablePart } from "@mokusocial/caption-engine/src/parts";
import { normalizeCaptionText } from "@mokusocial/caption-engine/src/render";
import { generationDetails, generationProgress, pollGeneration, requestJson } from "$lib/caption-generation";

export interface CaptionPanelInit {
  contentId: string;
  context: string;
  trigger: string;
  metadata: Parameters<typeof workIdentityFromMetadata>[0];
  savedStyle: CaptionStyle | null;
  generation: CaptionGenerationView | null;
}

export interface CaptionEdit {
  captionId: string;
  /** The fields as typed; the caption is derived from them (CaptionPanelState.editDraft). */
  fields: CaptionFields;
  /** "parts": a field per part; "text": the whole caption in one field. */
  mode: "parts" | "text";
  text: string;
  /** The text a rewrite replaced, per part, for "Kembalikan". */
  undo: Partial<Record<RewritablePart, string>>;
  /** Headline + text when the edit began ("Belum disimpan" compares with it). */
  original: string;
}

const signature = (headline: string, text: string) => `${headline.trim()}\n${normalizeCaptionText(text).replace(/\s+/g, " ")}`;

export class CaptionPanelState {
  readonly contentId: string;

  identity = $state<WorkIdentity>({ title: "", entityType: "anime", season: "" });
  identityOpen = $state(true);
  identitySaving = $state(false);
  identityMessage = $state("");
  identityError = $state(false);

  /** The imported post (X), for the context, the origin suggestion and the credit. */
  readonly sourcePost: SourcePost | null;
  /** "Asal konten": empty until chosen; `originConfirmed` once the person saved it. */
  origin = $state<ContentOrigin | "">("");
  originConfirmed = $state(false);
  #savedOrigin: ContentOrigin | "" = "";
  /** What the post says about its origin (an uploader's "Yep" to "Is this ai?"), with the reason. */
  readonly originSuggestion: { origin: ContentOrigin; reason: string } | null;
  /** Tipe konten (Berita / Reupload adegan / Fan–AI); "" until chosen. Saved with Simpan identitas. */
  contentType = $state<ContentTypeId | "">("");
  #savedType: ContentTypeId | "" = "";
  /** "Tandai contoh bagus" in flight. */
  markingExample = $state(false);

  context = $state("");
  trigger = $state("");
  editorialPrimary = $state(false);
  style = $state<CaptionStyle>({ tones: [], length: "", notes: "" });
  savedStyle = $state<CaptionStyle | null>(null);
  styleBusy = $state(false);

  generation = $state<CaptionGenerationView | null>(null);
  starting = $state(false);
  requestError = $state("");
  choosingIndex = $state<number | null>(null);
  discarding = $state(false);
  cancelling = $state(false);

  edit = $state<CaptionEdit | null>(null);
  editDraft = $derived(this.edit ? captionFromFields(this.edit.fields) : null);
  saving = $state(false);
  saveError = $state("");
  rewriting = $state<RewritablePart | null>(null);
  rewriteError = $state<{ part: RewritablePart; message: string } | null>(null);

  /** Panels showing this state right now (a finished run toasts only when none is open). */
  mounted = 0;
  /** Opens the Caption task (the toast's "Lihat"). */
  openPanel: (() => void) | null = null;
  #polling = false;

  constructor(init: CaptionPanelInit) {
    this.contentId = init.contentId;
    this.identity = workIdentityFromMetadata(init.metadata || []);
    this.sourcePost = sourcePostFromMetadata((init.metadata || []) as any);
    const origin = contentOriginFromMetadata((init.metadata || []) as any);
    this.origin = origin?.origin ?? "";
    this.originConfirmed = origin?.confirmed ?? false;
    this.#savedOrigin = origin?.confirmed ? origin.origin : "";
    this.originSuggestion = suggestContentOrigin(this.sourcePost);
    this.contentType = contentTypeFromMetadata((init.metadata || []) as any) ?? "";
    this.#savedType = this.contentType;
    // "Identitas Anime / Film" starts folded once a title is known.
    this.identityOpen = !this.identity.title;
    this.savedStyle = init.savedStyle ? normalizeCaptionStyle(init.savedStyle) : null;
    this.generation = init.generation;
    // A failed run gives the person's inputs back; otherwise the content and the remembered style.
    const failed = init.generation?.status === "failed" ? init.generation.input : null;
    // An imported post fills the context the first time (editable): its account, text and the video's source.
    this.context = failed?.context || init.context || contextFromSourcePost(this.sourcePost);
    this.trigger = failed?.trigger || init.trigger;
    this.editorialPrimary = failed?.editorialPrimary ?? false;
    this.style = normalizeCaptionStyle(failed && !isEmptyCaptionStyle(failed.style) ? failed.style : this.savedStyle ?? EMPTY_CAPTION_STYLE);
    if (browser && isOpenGeneration(init.generation?.status)) void this.poll();
  }

  get generating(): boolean { return this.starting || isOpenGeneration(this.generation?.status); }
  get progress() { return generationProgress(this.generation, this.starting); }
  /** The try, the place in the queue and the estimate, under the stage line. */
  get progressDetails(): string[] { return generationDetails(this.generation); }
  get errorMessage(): string { return this.requestError || (this.generation?.status === "failed" ? this.generation.error || "" : ""); }
  get styleIsSaved(): boolean { return !!this.savedStyle && sameCaptionStyle(this.style, this.savedStyle); }
  get canRememberStyle(): boolean { return !isEmptyCaptionStyle(this.style) && !this.styleIsSaved; }
  get dirty(): boolean {
    const edit = this.edit;
    if (!edit) return false;
    return (edit.mode === "text" ? signature(edit.fields.headline, edit.text) : signature(this.editDraft?.headline ?? "", this.editDraft?.renderedCaption ?? "")) !== edit.original;
  }

  // --- Identitas -----------------------------------------------------------------------------

  async saveIdentity(): Promise<boolean> {
    this.identitySaving = true;
    this.identityError = false;
    this.identityMessage = "";
    try {
      // The origin goes with it once chosen (and only when it changed).
      const origin = this.origin && this.origin !== this.#savedOrigin ? { contentOrigin: this.origin } : {};
      const type = this.contentType && this.contentType !== this.#savedType ? { contentType: this.contentType } : {};
      await requestJson(`/api/content/${this.contentId}`, { method: "PATCH", body: { workIdentity: this.identity, ...origin, ...type } }, "Identitas gagal disimpan. Coba lagi.");
      if (this.origin) { this.#savedOrigin = this.origin; this.originConfirmed = true; }
      if (this.contentType) this.#savedType = this.contentType;
      this.identityMessage = "Identitas tersimpan";
      return true;
    } catch (error) {
      this.identityError = true;
      this.identityMessage = error instanceof Error ? error.message : "Identitas gagal disimpan. Coba lagi.";
      return false;
    } finally {
      this.identitySaving = false;
    }
  }

  /** "Tandai contoh bagus": this caption joins the workspace's approved examples (the AI's voice). */
  async markExample(captionId: string) {
    if (this.markingExample) return;
    this.markingExample = true;
    try {
      const { count } = await requestJson<{ count: number }>("/api/caption-rules/examples", { method: "POST", body: { captionId } }, "Contoh gagal disimpan. Coba lagi.");
      toast.success(`Ditandai sebagai contoh bagus (${count} contoh). Caption berikutnya meniru nadanya.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Contoh gagal disimpan. Coba lagi.");
    } finally {
      this.markingExample = false;
    }
  }

  // --- Buat 3 pilihan ------------------------------------------------------------------------

  async generate() {
    if (this.generating) return;
    this.requestError = "";
    this.starting = true;
    try {
      // The identity is saved first: the worker reads it as the work's facts.
      if (!(await this.saveIdentity())) return;
      const { generation } = await requestJson<{ generation: CaptionGenerationView }>(`/api/content/${this.contentId}/captions/generations`, {
        method: "POST",
        body: { context: this.context, trigger: this.trigger, editorialPrimary: this.editorialPrimary, style: this.style },
      }, "Pembuatan caption belum bisa dimulai. Coba lagi.");
      this.generation = generation;
    } catch (error) {
      this.requestError = error instanceof Error ? error.message : "Pembuatan caption belum bisa dimulai. Coba lagi.";
    } finally {
      this.starting = false;
    }
    if (isOpenGeneration(this.generation?.status)) void this.poll();
  }

  async poll() {
    const id = this.generation?.id;
    if (!browser || this.#polling || !id) return;
    this.#polling = true;
    try {
      const final = await pollGeneration(this.contentId, id, (view) => { if (this.generation?.id === id) this.generation = view; }, { isCancelled: () => this.generation?.id !== id });
      if (final && this.mounted === 0 && (final.status === "ready" || final.status === "failed")) {
        // On this content's page "Lihat" opens the Caption task; elsewhere it opens the content.
        const here = window.location.pathname === `/content/${this.contentId}`;
        const open = here ? this.openPanel : () => void goto(`/content/${this.contentId}`);
        const action = open ? { action: { label: here ? "Lihat" : "Buka konten", onClick: () => open() } } : {};
        if (final.status === "ready") toast.success(final.variants.length > 1 ? `${final.variants.length} pilihan caption siap.` : "Caption siap dipilih.", action);
        else toast.error(`Caption belum berhasil dibuat. ${final.error || ""}`.trim(), action);
      }
    } catch (error) {
      // No answer for too long: the panel stops waiting (the button works again; a retry picks up
      // the same run if the server still has it open).
      const message = error instanceof Error ? error.message : "Belum ada kabar dari pembuatan caption.";
      if (this.generation?.id === id) this.generation = { ...this.generation, status: "failed", stage: null, error: message };
    } finally {
      this.#polling = false;
    }
  }

  /** "Batal": the run stops (a try already writing finishes but writes nothing); the inputs stay. */
  async cancel() {
    const generation = this.generation;
    if (!generation || this.cancelling || !isOpenGeneration(generation.status)) return;
    this.cancelling = true;
    try {
      const { generation: view } = await requestJson<{ generation: CaptionGenerationView }>(`/api/content/${this.contentId}/captions/generations/${generation.id}/cancel`, { method: "POST" }, "Pembuatan caption belum bisa dibatalkan. Coba lagi.");
      if (this.generation?.id === generation.id) this.generation = view;
      toast.success("Pembuatan caption dibatalkan. Isian Anda tetap di sini.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pembuatan caption belum bisa dibatalkan. Coba lagi.");
    } finally {
      this.cancelling = false;
    }
  }

  /** "Pakai yang ini": `after` reloads the page data (the new version becomes current). */
  async choose(index: number, after: () => Promise<void>, keepUnverified = false) {
    const generation = this.generation;
    if (!generation || this.choosingIndex !== null) return;
    this.choosingIndex = index;
    try {
      await requestJson(`/api/content/${this.contentId}/captions/generations/${generation.id}/choose`, { method: "POST", body: { index, keepUnverified } }, "Caption gagal dipakai. Coba lagi.");
      if (this.generation?.id === generation.id) this.generation = { ...generation, status: "chosen", chosenIndex: index };
      this.edit = null;
      await after();
      toast.success("Caption dipakai. Ubah per bagian bila perlu.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Caption gagal dipakai. Coba lagi.");
    } finally {
      this.choosingIndex = null;
    }
  }

  /** "Buang pilihan": the options are not offered again. */
  async discard() {
    const generation = this.generation;
    if (!generation || this.discarding) return;
    this.discarding = true;
    try {
      await requestJson(`/api/content/${this.contentId}/captions/generations/${generation.id}`, { method: "DELETE" }, "Pilihan gagal dibuang. Coba lagi.");
      if (this.generation?.id === generation.id) this.generation = null;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pilihan gagal dibuang. Coba lagi.");
    } finally {
      this.discarding = false;
    }
  }

  // --- Gaya ----------------------------------------------------------------------------------

  async rememberStyle() {
    if (this.styleBusy) return;
    this.styleBusy = true;
    try {
      const { style } = await requestJson<{ style: CaptionStyle | null }>("/api/caption-style", { method: "PUT", body: this.style }, "Gaya caption gagal disimpan. Coba lagi.");
      this.savedStyle = style;
      toast.success("Gaya diingat. Caption berikutnya di workspace ini mulai dari gaya ini.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gaya caption gagal disimpan. Coba lagi.");
    } finally {
      this.styleBusy = false;
    }
  }

  async forgetStyle() {
    if (this.styleBusy) return;
    this.styleBusy = true;
    try {
      await requestJson("/api/caption-style", { method: "DELETE" }, "Gaya caption gagal dihapus. Coba lagi.");
      this.savedStyle = null;
      toast.success("Gaya tersimpan dihapus. Caption berikutnya mulai dari profil caption.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gaya caption gagal dihapus. Coba lagi.");
    } finally {
      this.styleBusy = false;
    }
  }

  useSavedStyle() {
    if (this.savedStyle) this.style = normalizeCaptionStyle(this.savedStyle);
  }

  // --- Ubah per bagian -------------------------------------------------------------------------

  startEdit(caption: { id: string; structuredContent: unknown; renderedContent: string }) {
    const draft = captionFromStored(caption.structuredContent, caption.renderedContent);
    this.edit = { captionId: caption.id, fields: captionFields(draft), mode: "parts", text: draft.renderedCaption, undo: {}, original: signature(draft.headline, draft.renderedCaption) };
    this.saveError = "";
    this.rewriteError = null;
  }

  cancelEdit() {
    this.edit = null;
    this.saveError = "";
    this.rewriteError = null;
  }

  setField(key: CaptionFieldKey, value: string) {
    if (this.edit) this.edit.fields[key] = value;
  }

  setText(text: string) {
    if (this.edit) this.edit.text = text;
  }

  /** Per bagian ⇄ Teks penuh: the text is read back into parts, so both stay the same caption. */
  setMode(mode: "parts" | "text") {
    const edit = this.edit;
    if (!edit || edit.mode === mode) return;
    if (mode === "parts") {
      edit.fields = captionFields(parseRenderedCaption(edit.text, captionFromFields(edit.fields)));
    } else {
      edit.text = captionFromFields(edit.fields).renderedCaption;
    }
    edit.mode = mode;
  }

  async rewrite(part: RewritablePart, preset: string, instruction = "") {
    const edit = this.edit;
    if (!edit || this.rewriting || !this.editDraft) return;
    this.rewriting = part;
    this.rewriteError = null;
    try {
      const { text } = await requestJson<{ text: string }>(`/api/captions/${edit.captionId}/rewrite`, {
        method: "POST",
        body: { part, preset, instruction, draft: this.editDraft },
      }, "Bagian ini belum bisa ditulis ulang. Coba lagi.");
      // Only the same edit takes the answer (it may have been closed meanwhile).
      const current = this.edit;
      if (!current || current.captionId !== edit.captionId) return;
      current.undo[part] = current.fields[part];
      current.fields[part] = text;
    } catch (error) {
      this.rewriteError = { part, message: error instanceof Error ? error.message : "Bagian ini belum bisa ditulis ulang. Coba lagi." };
    } finally {
      this.rewriting = null;
    }
  }

  undoRewrite(part: RewritablePart) {
    const edit = this.edit;
    const previous = edit?.undo[part];
    if (!edit || previous === undefined) return;
    edit.fields[part] = previous;
    delete edit.undo[part];
  }

  /** Saves the edit; on failure the text stays in the editor with the reason. */
  async saveEdit(after: () => Promise<void>): Promise<boolean> {
    const edit = this.edit;
    const draft = this.editDraft;
    if (!edit || !draft || this.saving) return false;
    this.saving = true;
    this.saveError = "";
    try {
      const body = edit.mode === "text"
        ? { structuredContent: { headline: draft.headline }, renderedContent: edit.text }
        : { structuredContent: draft };
      await requestJson(`/api/captions/${edit.captionId}`, { method: "PATCH", body }, "Caption gagal disimpan. Coba lagi.");
      if (this.edit?.captionId === edit.captionId) this.edit = null;
      await after();
      toast.success("Caption disimpan.");
      return true;
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : "Caption gagal disimpan. Coba lagi.";
      return false;
    } finally {
      this.saving = false;
    }
  }
}

const states = new Map<string, CaptionPanelState>();

/** The panel state of a content: one per content in the browser (a fresh one on the server, never shared). */
export function captionPanelState(init: CaptionPanelInit): CaptionPanelState {
  if (!browser) return new CaptionPanelState(init);
  let state = states.get(init.contentId);
  if (!state) {
    state = new CaptionPanelState(init);
    states.set(init.contentId, state);
    // A few recent contents are plenty; the oldest go first.
    while (states.size > 12) states.delete(states.keys().next().value!);
  }
  return state;
}
