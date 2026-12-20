import type { SourceResult, SourceMedia } from "@ngomten/shared";

/**
 * The link's post could not be read (removed, private, age-restricted, or the lookup service is
 * down). Nothing stands in for it: the worker asks the person what the content is instead.
 */
export class SourceUnavailableError extends Error {
  constructor(message: string, readonly status: number | null = null) {
    super(message);
    this.name = "SourceUnavailableError";
  }
}

export interface SourceAdapter {
  canHandle(input: string): boolean;
  fetch(input: string): Promise<SourceResult>;
}

export class XSourceAdapter implements SourceAdapter {
  canHandle(input: string): boolean {
    return /^https?:\/\/(www\.)?(twitter\.com|x\.com)\/[a-zA-Z0-9_]+\/status\/(\d+)/i.test(input.trim());
  }

  async fetch(input: string): Promise<SourceResult> {
    const trimmed = input.trim();
    const match = trimmed.match(/(?:twitter\.com|x\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
    if (!match) {
      throw new Error(`Invalid X URL: ${input}`);
    }

    const username = match[1];
    const tweetId = match[2];

    let status: number | null = null;
    try {
      // fxtwitter's public API: the post's text and direct video/photo URLs.
      const fxUrl = `https://api.fxtwitter.com/${username}/status/${tweetId}`;
      const res = await fetch(fxUrl, {
        headers: { "User-Agent": "Ngomten/1.0" },
        signal: AbortSignal.timeout(30_000),
      });

      status = res.status;
      let tweet: any = res.ok ? ((await res.json()) as any).tweet ?? null : null;
      // fxtwitter's v1 answers 404 for some public posts its v2 conversation API still serves
      // (CHAINSAWMAN_PR trailer, 20 Dec 2026): same text, author and media fields.
      if (!tweet) {
        const v2 = await fetch(`https://api.fxtwitter.com/2/conversation/${tweetId}`, {
          headers: { "User-Agent": "Ngomten/1.0" },
          signal: AbortSignal.timeout(30_000),
        });
        if (v2.ok) tweet = ((await v2.json()) as any).status ?? null;
      }
      if (tweet) {
        const media: SourceMedia[] = [];

        if (tweet.media?.photos) {
          for (const photo of tweet.media.photos) {
            let photoUrl = photo.url;
            if (photoUrl.includes("pbs.twimg.com") && !photoUrl.includes("name=orig")) {
              const urlObj = new URL(photoUrl);
              urlObj.searchParams.set("name", "orig");
              photoUrl = urlObj.toString();
            }
            media.push({
              url: photoUrl,
              type: "image",
              width: photo.width,
              height: photo.height,
            });
          }
        }

        if (tweet.media?.videos) {
          for (const vid of tweet.media.videos) {
            media.push({
              url: vid.url,
              type: "video",
              width: vid.width,
              height: vid.height,
              duration: vid.duration,
            });
          }
        }

        if (media.length === 0 && tweet.author?.avatar_url) {
          media.push({
            url: tweet.author.avatar_url,
            type: "image",
            width: 400,
            height: 400,
          });
        }

        return {
          platform: "x",
          externalId: tweetId,
          url: trimmed,
          author: {
            name: tweet.author?.name || username,
            username: tweet.author?.screen_name || username,
          },
          text: tweet.text || "",
          media,
          metadata: {
            likes: tweet.likes,
            retweets: tweet.retweets ?? tweet.reposts,
            replies: tweet.replies,
            createdAt: tweet.created_at,
          },
        };
      }
    } catch (err) {
      console.warn("[source] fxtwitter fetch failed", err);
    }

    // No stand-in post (a stock photo and made-up text used to fill in here, 20 Dec 2026).
    throw new SourceUnavailableError(
      status === 404
        ? "Post X ini tidak bisa dibuka dari server: mungkin ditandai sensitif, dikunci, atau sudah dihapus."
        : "Post X ini belum bisa dibaca dari server. Coba lagi sebentar lagi.",
      status,
    );
  }
}

export class UploadSourceAdapter implements SourceAdapter {
  canHandle(input: string): boolean {
    return input.startsWith("upload://") || input.startsWith("manual://");
  }

  async fetch(input: string): Promise<SourceResult> {
    return {
      platform: "upload",
      url: input,
      text: "Manual source upload",
      media: [],
      metadata: {
        type: "manual_upload",
      },
    };
  }
}

export class SourceAdapterRegistry {
  private adapters: SourceAdapter[] = [new XSourceAdapter(), new UploadSourceAdapter()];

  register(adapter: SourceAdapter): void {
    this.adapters.unshift(adapter);
  }

  resolve(input: string): SourceAdapter {
    const adapter = this.adapters.find((a) => a.canHandle(input));
    if (!adapter) {
      // Fallback: If it's not recognized as a known URL, treat as manual upload/text
      return new UploadSourceAdapter();
    }
    return adapter;
  }
}

export const sourceAdapters = new SourceAdapterRegistry();
export * from "./monitors";
export * from "./article";
export * from "./tweet";
export * from "./anilist";
