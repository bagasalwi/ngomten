import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { metadataResolver } from "@mokusocial/caption-engine";
import { eq } from "drizzle-orm";

export const GET: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");

  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  return json({ metadata });
};

/**
 * Returns scored candidates for the caller to review and explicitly accept.
 * Never inserts into content_metadata automatically: that only happens when the
 * user confirms a candidate (via the caption generation endpoint's verifiedFacts).
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");

  const body = await request.json().catch(() => ({}));
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const query = typeof body.query === "string" && body.query.trim() ? body.query.trim() : content.title;

  const kbFacts = await metadataResolver.resolveFacts(query);
  if (kbFacts) {
    return json({ candidates: [{ score: 1, facts: kbFacts }] });
  }

  const candidates = await metadataResolver.searchJikan(query);
  if (candidates.length) return json({ candidates });

  // Tier 3: web research. Low-confidence, unverified candidates with source URLs; the user must
  // confirm them explicitly. When Google CSE env vars are missing this reports not_configured.
  const research = await metadataResolver.researchWeb(query);
  return json({
    candidates: [],
    research: {
      provider: research.provider,
      status: research.status,
      reason: research.reason,
      queries: research.queries,
    },
    researchCandidates: research.candidate
      ? [{
          score: Math.max(
            0,
            ...(["studio", "genreStatus", "release"] as const)
              .map((k) => research.candidate!.facts[k]?.confidence ?? 0),
          ),
          verified: false,
          facts: research.candidate.facts,
          evidence: research.candidate.evidence,
          conflicts: research.candidate.conflicts,
        }]
      : [],
  });
};
