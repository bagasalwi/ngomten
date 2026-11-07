/**
 * Who did something: a person in the browser, or an agent with an API token (whose user is the
 * token's owner). Audit entries and download records carry it, so the history says
 * "oleh @bagas" or "oleh token OpenBot".
 */
export interface Actor {
  userId: string;
  type: "user" | "agent";
  tokenId: string | null;
  tokenName: string | null;
}

export function actorOf(locals: unknown): Actor {
  const user = (locals as any)?.user as { id?: string } | null | undefined;
  const token = (locals as any)?.apiToken as { id: string; name: string } | null | undefined;
  return {
    userId: user?.id || "system",
    type: token ? "agent" : "user",
    tokenId: token?.id ?? null,
    tokenName: token?.name ?? null,
  };
}

/** The `actor` field audit entries keep in details. */
export function actorDetails(actor: Actor): Record<string, unknown> {
  return actor.type === "agent" ? { actor: { type: "agent", tokenId: actor.tokenId, tokenName: actor.tokenName } } : { actor: { type: "user" } };
}
