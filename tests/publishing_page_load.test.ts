import { afterEach, beforeEach, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { encryptSecret } from "../packages/publishing/src/secrets";

/** The Publikasi page opens without waiting for Meta: the day's post count follows by itself. */
const kept = { key: process.env.SOCIAL_SECRETS_KEY, meta: process.env.SOCIAL_META_TOKEN, fetch: globalThis.fetch };
let accounts: any[] = [];
const fake = useFakeDb((table) => table === fake.schema.socialAccounts ? accounts : []);
beforeEach(() => {
  process.env.SOCIAL_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.SOCIAL_META_TOKEN = "1";
  accounts = [{ id: "acc", workspaceId: "ws_test", platform: "instagram", status: "active", metadata: { connection: "meta_token" }, secretData: encryptSecret({ method: "meta_token", pageAccessToken: "uji", igUserId: "123", pageId: "9" }) }];
});
afterEach(() => {
  globalThis.fetch = kept.fetch;
  for (const [name, value] of [["SOCIAL_SECRETS_KEY", kept.key], ["SOCIAL_META_TOKEN", kept.meta]] as const) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
});
async function open() {
  const { load } = await import("../apps/web/src/routes/publishing/+page.server");
  const workspace = { id: "ws_test", name: "Uji", slug: "uji" }, user = { id: "usr", username: "u", name: "U", email: "u@example.invalid", role: "admin" };
  return await (load as any)({ locals: { user, workspace, membership: { workspaceId: workspace.id, role: "admin", viaAppAdmin: true }, workspaces: [{ ...workspace, role: "admin" }] } });
}

test("the page is ready while Meta has not answered yet, and the count arrives after", async () => {
  let answer!: (response: Response) => void, asked = 0;
  globalThis.fetch = (() => { asked++; return new Promise<Response>((resolve) => { answer = resolve; }); }) as any;
  const data = await Promise.race([open(), Bun.sleep(1500).then(() => "menunggu Meta")]);
  expect(data).toMatchObject({ metaToken: true, enabled: true });
  expect(data.accounts).toHaveLength(1);
  expect(data.metaQuota).toBeInstanceOf(Promise);
  for (let i = 0; i < 50 && !asked; i++) await Bun.sleep(5);
  answer(Response.json({ data: [{ quota_usage: 4, config: { quota_total: 100 } }] }));
  expect(await data.metaQuota).toEqual({ used: 4, limit: 100 });
});
test("Meta refusing or unreachable gives no count, never an error on the page", async () => {
  globalThis.fetch = (async () => { throw new Error("putus"); }) as any;
  expect(await (await open()).metaQuota).toBeNull();
  globalThis.fetch = (async () => Response.json({ error: { message: "x", code: 190 } }, { status: 400 })) as any;
  expect(await (await open()).metaQuota).toBeNull();
});
test("without a token account Meta is not asked", async () => {
  let asked = 0;
  globalThis.fetch = (async () => { asked++; return Response.json({}); }) as any;
  accounts = [{ ...accounts[0], metadata: { connection: "window" } }];
  expect(await (await open()).metaQuota).toBeNull();
  process.env.SOCIAL_META_TOKEN = "0";
  expect(await (await open()).metaQuota).toBeNull();
  expect(asked).toBe(0);
});
