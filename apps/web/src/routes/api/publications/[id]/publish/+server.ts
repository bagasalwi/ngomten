import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async () => {
  return json({ success: false, error: "Publishing is disabled. Download rendered files from the content workspace." }, { status: 410 });
};
