export type ClientRenderArtifactKind = "slide" | "video";

export interface ClientRenderSource {
  id: string;
  type: string;
  mimeType: string;
  url: string;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
}

export interface ClientRenderSlide {
  id: string;
  position: number;
  templateSlideType: string;
  content: Record<string, unknown>;
  styleOverrides?: Record<string, unknown> | null;
}

export interface ClientRenderManifest {
  version: 1;
  renderId: string;
  outputId: string;
  contentId: string;
  type: "carousel" | "video";
  templateId: string | null;
  templateVersion: number | null;
  inputRevision: string;
  outputUpdatedAt: string;
  rendererVersion: string;
  width: number;
  height: number;
  frameRate?: number;
  duration?: number;
  config: Record<string, unknown>;
  slides: ClientRenderSlide[];
  sources: ClientRenderSource[];
  logoUrl?: string;
  /** Ngobrolin Kultur logo for double-logo designs. */
  logoAltUrl?: string;
  footerUrl?: string;
  limits: {
    maxArtifactBytes: number;
    maxVideoDurationSeconds: number;
  };
}

export interface ClientRenderProgress {
  phase: "preparing" | "rendering" | "uploading" | "completed" | "failed";
  completed: number;
  total: number;
  message?: string;
}
