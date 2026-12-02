import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { ChunkedUploadError, finishChunkedUploads } from "$lib/server/chunked-uploads";
import { addLibraryFile, cleanFolder, librarySummary, libraryView, listLibrary, type LibrarySort } from "$lib/server/asset-library";

const SORTS: LibrarySort[] = ["newest", "oldest", "name", "largest"];

/**
 * GET ?q=&type=image|video&folder=&sort=&offset=&limit= — the workspace's Pustaka files (the Aset
 * page and the editors' image picker). `folder=-` asks for files without a Koleksi.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const type = url.searchParams.get("type");
  const folder = url.searchParams.get("folder");
  const sort = url.searchParams.get("sort") as LibrarySort;
  const limit = Math.min(96, Math.max(1, Number(url.searchParams.get("limit")) || 48));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  const [list, summary] = await Promise.all([
    listLibrary(workspace.id, {
      q: url.searchParams.get("q") || "",
      type: type === "image" || type === "video" ? type : undefined,
      folder: folder === null || folder === "" ? undefined : folder === "-" ? null : folder,
      sort: SORTS.includes(sort) ? sort : "newest", limit, offset,
    }),
    librarySummary(workspace.id),
  ]);
  return json({ items: list.items.map(libraryView), total: list.total, hasMore: offset + list.items.length < list.total, folders: summary.folders });
};

/**
 * POST multipart { file, folder? } or JSON { uploadId, folder? } (a file sent in pieces first):
 * the file joins Pustaka. Images up to 20 MB, videos up to 95 MB. The same file twice answers
 * the one already there. 201 { asset, reused }.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    const body = await request.json().catch(() => null);
    try {
      const result = await finishChunkedUploads([String(body?.uploadId || "")], { userId: user.id, workspaceId: workspace.id }, "library",
        ([upload]) => addLibraryFile(workspace.id, user.id, upload.file, cleanFolder(body?.folder)));
      return json({ asset: libraryView(result.asset), reused: result.reused }, { status: result.reused ? 200 : 201 });
    } catch (failure) {
      if (failure instanceof ChunkedUploadError) throw error(failure.status === 422 ? 422 : 400, failure.status === 422 ? failure.message : "Unggahan file tidak lengkap. Pilih file lagi.");
      throw failure;
    }
  }
  const form = await request.formData();
  const file = form.get("file");
  const result = await addLibraryFile(workspace.id, user.id, file instanceof File ? file : null, cleanFolder(form.get("folder")));
  return json({ asset: libraryView(result.asset), reused: result.reused }, { status: result.reused ? 200 : 201 });
};
