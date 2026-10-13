import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import path from "node:path";
import { requireWorkspace } from "$lib/server/workspace";

/**
 * Branding images (brand logos and footer, an output's own logo or footer, a highlight partner
 * logo). Any member may upload (editors set per-output logos); files are stored per workspace
 * under branding/<workspaceId>/. Files uploaded before workspaces stay under branding/.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  // The category becomes part of the file name: keep it to a short slug so it can never leave branding/.
  const category = String(formData.get("category") || "logo").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32) || "logo";

  if (!file) {
    throw error(400, "File gambar diperlukan");
  }

  const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
  if (!allowedTypes.includes(file.type)) {
    throw error(400, "Format file harus PNG, JPG, WebP, atau SVG");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const cleanName = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(cleanName) || ".png";
  const filename = `${category}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;
  // Workspace ids are [a-z0-9_]; anything else would never reach here, but keep the path a single segment.
  const folder = workspace.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const storageKey = `branding/${folder}/${filename}`;

  const storage = getStorageProvider();
  await storage.put(storageKey, buffer, file.type);

  const url = storage.getUrl(storageKey);

  return json({
    success: true,
    url,
    storageKey,
    filename,
    contentType: file.type,
  });
};
