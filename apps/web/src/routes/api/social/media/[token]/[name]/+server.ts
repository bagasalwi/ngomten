import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@ngomten/storage";
import { serveMediaLink } from "$lib/server/media-link-serve";

/**
 * One stored post file for Meta's servers, behind a 2-hour signed link. Public route: the signature
 * is the permission. `name` is only there so the URL ends in the file name; the token alone decides
 * which file is served.
 */
export const GET: RequestHandler = ({ params, request }) => serveMediaLink(params.token, request.headers.get("range"), getStorageProvider());
