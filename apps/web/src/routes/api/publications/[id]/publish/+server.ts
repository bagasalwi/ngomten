import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { publishingCoordinator } from "@mokusocial/publishing";

export const POST: RequestHandler = async ({ params }) => {
  try {
    const result = await publishingCoordinator.executePublish(params.id);
    return json({ success: true, result });
  } catch (err: any) {
    return json(
      {
        success: false,
        error: err.message || "Failed to publish",
      },
      { status: 400 }
    );
  }
};
