import { parseOutputRequests } from "$lib/output-formats";
import { publicFetch } from "@ngomten/shared/src/public-fetch";
import { parseDisabledVideoPlatforms } from "@ngomten/shared/src/video-links";
import { createSourceMonitorStore, enabledTemplateIds, ensureSourceMonitorPoll, type SourceMonitor } from "@ngomten/content-engine";
import {
  MONITOR_KINDS,
  MonitorInputError,
  defaultMonitorLabel,
  fetchMonitorItems,
  isTiktokMonitoringEnabled,
  normalizeIntervalMinutes,
  normalizeMonitorOptions,
  normalizeMonitorTarget,
  type MonitorKind,
  type MonitorOptions,
} from "@ngomten/source-adapters";

export interface MonitorKindInfo {
  kind: MonitorKind;
  enabled: boolean;
  beta?: boolean;
  note?: string;
}

/** What the add/edit dialog may offer on this server. */
export function monitorKinds(env: Record<string, string | undefined> = process.env): MonitorKindInfo[] {
  const tiktok = isTiktokMonitoringEnabled(env);
  return [
    // Off where the server turns YouTube links off (DISABLED_VIDEO_PLATFORMS): its videos cannot be downloaded there.
    parseDisabledVideoPlatforms(env.DISABLED_VIDEO_PLATFORMS).includes("youtube")
      ? { kind: "youtube", enabled: false, note: "Dimatikan di server ini: YouTube menolak download dari server." }
      : { kind: "youtube", enabled: true },
    { kind: "rss", enabled: true },
    { kind: "x", enabled: true, beta: true, note: "Lewat layanan publik FxTwitter (tanpa API berbayar). Bisa gagal sementara jika layanan itu dibatasi." },
    tiktok
      ? { kind: "tiktok", enabled: true, beta: true, note: "Lewat yt-dlp. Akun privat tidak bisa dipantau." }
      : { kind: "tiktok", enabled: false, note: "Mati. Butuh yt-dlp versi 2025 ke atas di server, lalu SOURCE_MONITOR_TIKTOK=1 di .env." },
  ];
}

export interface MonitorInput {
  kind: MonitorKind;
  target: string;
  label: string;
  intervalMinutes: number;
  options: MonitorOptions;
}

export function parseMonitorInput(body: any, existing?: SourceMonitor | null): MonitorInput {
  const kind = (existing?.kind ?? body?.kind) as MonitorKind;
  if (!MONITOR_KINDS.includes(kind)) throw new MonitorInputError("Jenis sumber tidak dikenal.");
  const info = monitorKinds().find((entry) => entry.kind === kind);
  if (!existing && !info?.enabled) throw new MonitorInputError(info?.note || "Jenis sumber ini belum tersedia.");
  const target = body?.target === undefined && existing ? existing.target : normalizeMonitorTarget(kind, body?.target);
  const rawLabel = typeof body?.label === "string" ? body.label.trim().slice(0, 255) : existing?.label ?? "";
  const previous = (existing?.options || {}) as Record<string, any>;
  const options = normalizeMonitorOptions({ ...previous, ...(body?.options && typeof body.options === "object" ? body.options : {}) }, kind);
  // The cached channel id belongs to the old target.
  if (existing && target !== existing.target) delete options.channelId;
  // Outputs per source follow the "Buat juga" rules; an empty list means the default draft.
  if (body?.options && Array.isArray(body.options.outputs)) {
    if (body.options.outputs.length === 0) delete options.outputs;
    else {
      const parsed = parseOutputRequests(body.options.outputs);
      if (parsed.error) throw new MonitorInputError(parsed.error);
      options.outputs = parsed.requests;
    }
  }
  return {
    kind,
    target,
    label: rawLabel || defaultMonitorLabel(kind, target),
    intervalMinutes: body?.intervalMinutes === undefined && existing ? existing.intervalMinutes : normalizeIntervalMinutes(body?.intervalMinutes),
    options,
  };
}

/** Per-source outputs may only use templates the workspace enabled (and the bank has active). */
export async function assertMonitorOutputsEnabled(workspaceId: string, input: MonitorInput): Promise<void> {
  const outputs = input.options.outputs || [];
  if (!outputs.length) return;
  const enabled = await enabledTemplateIds(workspaceId);
  if (outputs.some((output) => !enabled.has(output.templateId))) throw new MonitorInputError("Template yang dipilih sedang tidak aktif di workspace ini.");
}

/** One quick read so the editor learns about a wrong handle or a non-feed URL right away. */
export async function previewMonitor(input: MonitorInput) {
  if (input.kind === "tiktok") return null; // yt-dlp is too slow for a request; the first poll reports errors.
  const result = await fetchMonitorItems({ kind: input.kind, target: input.target, options: input.options }, { fetch: publicFetch as unknown as typeof fetch });
  return {
    feedTitle: result.feedTitle,
    optionsPatch: result.optionsPatch,
    itemCount: result.items.length,
    newest: result.items[0] ? { title: result.items[0].title, url: result.items[0].url } : null,
  };
}

export async function requestSourceMonitorPoll(at = new Date()) {
  await ensureSourceMonitorPoll(createSourceMonitorStore(), at);
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
