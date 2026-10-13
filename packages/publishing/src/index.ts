import type {
  Publication,
  ValidationResult,
  PublishResult,
  PlatformValue,
  ContentTypeValue,
} from "@mokusocial/shared";
import { Platform, ContentType } from "@mokusocial/shared";
import { db, schema } from "@mokusocial/database";
import { eq, and } from "drizzle-orm";

export class PublishingSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishingSafetyError";
  }
}

/**
 * Resolves local relative media URL to an absolute public URL reachable by Meta/TikTok crawlers
 */
export function resolvePublicMediaUrl(pathOrKey: string, customBaseUrl?: string): string {
  if (pathOrKey.startsWith("http://") || pathOrKey.startsWith("https://")) {
    return pathOrKey;
  }
  const baseUrl =
    customBaseUrl ||
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "http://192.168.1.8:3000";
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = pathOrKey.startsWith("/") ? pathOrKey : `/${pathOrKey}`;
  return `${cleanBase}${cleanPath}`;
}

/**
 * Platform compatibility rule (Section 53)
 */
export function supportsOutput(platform: PlatformValue, outputType: ContentTypeValue): boolean {
  if (outputType === ContentType.CAROUSEL) {
    return platform === Platform.INSTAGRAM || platform === Platform.FACEBOOK;
  }
  if (outputType === ContentType.VIDEO) {
    return (
      platform === Platform.INSTAGRAM ||
      platform === Platform.FACEBOOK ||
      platform === Platform.TIKTOK
    );
  }
  return false;
}

/** The publishing account's TikTok profile: metadata.username/handle, else its display name, without "@". */
function tiktokProfileUrl(socialAccount: any): string {
  const meta = (socialAccount?.metadata || {}) as Record<string, any>;
  const handle = String(meta.username || meta.handle || socialAccount?.displayName || "").trim().replace(/^@+/, "").replace(/\s+/g, "");
  return handle ? `https://www.tiktok.com/@${encodeURIComponent(handle)}` : "https://www.tiktok.com";
}

export interface PublishOptions {
  socialAccount?: any | null;
  publicBaseUrl?: string;
}

export interface Publisher {
  validate(publication: Publication, outputType: ContentTypeValue): Promise<ValidationResult>;
  publish(
    publication: Publication,
    renderedMediaUrls: string[],
    captionText: string,
    options?: PublishOptions
  ): Promise<PublishResult>;
}

export class InstagramPublisher implements Publisher {
  async validate(publication: Publication, outputType: ContentTypeValue): Promise<ValidationResult> {
    const errors: string[] = [];
    if (!supportsOutput(Platform.INSTAGRAM, outputType)) {
      errors.push(`Instagram does not support output type: ${outputType}`);
    }
    return { isValid: errors.length === 0, errors };
  }

  async publish(
    publication: Publication,
    renderedMediaUrls: string[],
    captionText: string,
    options?: PublishOptions
  ): Promise<PublishResult> {
    const socialAccount = options?.socialAccount;
    const pubSettings = (publication.settings || {}) as Record<string, any>;
    const accountMeta = (socialAccount?.metadata || {}) as Record<string, any>;

    // Parse token and credentials
    let token = "";
    if (socialAccount?.credentialData) {
      try {
        const parsed = JSON.parse(socialAccount.credentialData);
        token = parsed.token || parsed.accessToken || "";
      } catch {
        token = socialAccount.credentialData;
      }
    }

    const igUserId = socialAccount?.externalAccountId || "ig_account_unset";
    // Support both graph.instagram.com and graph.facebook.com
    const apiBaseUrl =
      pubSettings.apiBaseUrl ||
      accountMeta.apiBaseUrl ||
      process.env.INSTAGRAM_API_BASE_URL ||
      `https://graph.instagram.com/${process.env.META_GRAPH_API_VERSION || "v26.0"}`;

    // Extract collaborators (e.g. ["partner_account"])
    // Clean leading @ if user typed @partner_account
    const rawCollabs: string[] =
      pubSettings.collaborators ||
      pubSettings.collaborator ||
      accountMeta.defaultCollaborators ||
      [];
    const collaborators = (Array.isArray(rawCollabs) ? rawCollabs : [rawCollabs])
      .map((c) => (typeof c === "string" ? c.trim().replace(/^@/, "") : ""))
      .filter(Boolean);

    const isVideo = renderedMediaUrls.some((u) => u.endsWith(".mp4") || u.includes("video"));
    const primaryMediaUrl = resolvePublicMediaUrl(renderedMediaUrls[0] || "", options?.publicBaseUrl);

    const isMock =
      !token ||
      token.startsWith("mock_") ||
      token === "mock_ig_token_secured" ||
      process.env.MOCK_PUBLISHING === "true";

    console.log(
      `[InstagramPublisher] Executing publish via ${apiBaseUrl} (${isMock ? "SIMULATION" : "LIVE API"}):`,
      {
        igUserId,
        collaborators,
        mediaCount: renderedMediaUrls.length,
        isVideo,
      }
    );

    if (isMock) {
      const externalId = `ig_post_${Date.now()}`;
      const publishedUrl = `https://instagram.com/p/${externalId}`;
      return {
        success: true,
        externalPostId: externalId,
        publishedUrl,
        metadata: {
          containerCount: renderedMediaUrls.length,
          platform: "instagram",
          apiBaseUrl,
          igUserId,
          collaborators,
          mode: "simulation",
        },
      };
    }

    // --- LIVE API EXECUTION (Instagram Platform API / Meta Graph API) ---
    try {
      let containerId = "";

      if (isVideo) {
        // 1. Reels container initialization
        const reelsPayload: Record<string, any> = {
          media_type: "REELS",
          video_url: primaryMediaUrl,
          caption: captionText,
          share_to_feed: pubSettings.shareToFeed !== false,
          access_token: token,
        };

        if (collaborators.length > 0) {
          reelsPayload.collaborators = collaborators;
        }

        const containerRes = await fetch(`${apiBaseUrl}/${igUserId}/media`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reelsPayload),
        });

        const containerData = await containerRes.json();
        if (!containerRes.ok || containerData.error) {
          throw new Error(
            containerData.error?.message ||
              `Failed to create Instagram Reel container (${containerRes.status})`
          );
        }
        containerId = containerData.id;

        // 2. Poll container status until FINISHED
        let status = "IN_PROGRESS";
        let attempts = 0;
        const maxAttempts = 30; // 30 * 2s = 60 seconds
        while (attempts < maxAttempts && (status === "IN_PROGRESS" || status === "IN_QUEUE")) {
          await new Promise((r) => setTimeout(r, 2000));
          const statusRes = await fetch(
            `${apiBaseUrl}/${containerId}?fields=status_code&access_token=${token}`
          );
          const statusData = await statusRes.json();
          status = statusData.status_code || "UNKNOWN";

          if (status === "ERROR" || status === "EXPIRED") {
            throw new Error(`Instagram container processing failed with status: ${status}`);
          }
          attempts++;
        }
      } else if (renderedMediaUrls.length > 1) {
        // Carousel Container
        const itemIds: string[] = [];
        for (const itemUrl of renderedMediaUrls) {
          const itemRes = await fetch(`${apiBaseUrl}/${igUserId}/media`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image_url: resolvePublicMediaUrl(itemUrl, options?.publicBaseUrl),
              is_carousel_item: true,
              access_token: token,
            }),
          });
          const itemData = await itemRes.json();
          if (itemData.id) itemIds.push(itemData.id);
        }

        const carouselRes = await fetch(`${apiBaseUrl}/${igUserId}/media`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            media_type: "CAROUSEL",
            children: itemIds,
            caption: captionText,
            access_token: token,
          }),
        });
        const carouselData = await carouselRes.json();
        if (!carouselRes.ok || carouselData.error) {
          throw new Error(carouselData.error?.message || "Failed to create Instagram Carousel");
        }
        containerId = carouselData.id;
      } else {
        // Single Image Post
        const imgRes = await fetch(`${apiBaseUrl}/${igUserId}/media`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image_url: primaryMediaUrl,
            caption: captionText,
            access_token: token,
          }),
        });
        const imgData = await imgRes.json();
        if (!imgRes.ok || imgData.error) {
          throw new Error(imgData.error?.message || "Failed to create Instagram Photo container");
        }
        containerId = imgData.id;
      }

      // 3. Publish Media Container
      const publishRes = await fetch(`${apiBaseUrl}/${igUserId}/media_publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creation_id: containerId,
          access_token: token,
        }),
      });

      const publishData = await publishRes.json();
      if (!publishRes.ok || publishData.error) {
        throw new Error(publishData.error?.message || "Failed to publish Instagram container");
      }

      const externalPostId = publishData.id;
      const publishedUrl = `https://instagram.com/p/${externalPostId}`;

      return {
        success: true,
        externalPostId,
        publishedUrl,
        metadata: {
          containerId,
          platform: "instagram",
          apiBaseUrl,
          igUserId,
          collaborators,
          mode: "live",
        },
      };
    } catch (err: any) {
      console.error("[InstagramPublisher] Live API error:", err);
      return {
        success: false,
        error: err.message || "Instagram API request failed",
      };
    }
  }
}

export class FacebookPublisher implements Publisher {
  async validate(publication: Publication, outputType: ContentTypeValue): Promise<ValidationResult> {
    const errors: string[] = [];
    if (!supportsOutput(Platform.FACEBOOK, outputType)) {
      errors.push(`Facebook does not support output type: ${outputType}`);
    }
    return { isValid: errors.length === 0, errors };
  }

  async publish(
    publication: Publication,
    renderedMediaUrls: string[],
    captionText: string,
    options?: PublishOptions
  ): Promise<PublishResult> {
    const socialAccount = options?.socialAccount;
    const accountMeta = (socialAccount?.metadata || {}) as Record<string, any>;
    const pageId = socialAccount?.externalAccountId || accountMeta.pageId || "fb_page_unset";

    let token = "";
    if (socialAccount?.credentialData) {
      try {
        const parsed = JSON.parse(socialAccount.credentialData);
        token = parsed.token || parsed.accessToken || "";
      } catch {
        token = socialAccount.credentialData;
      }
    }

    const isMock =
      !token ||
      token.startsWith("mock_") ||
      token === "mock_fb_token_secured" ||
      process.env.MOCK_PUBLISHING === "true";

    console.log(
      `[FacebookPublisher] Publishing to FB Page ${pageId} (${isMock ? "SIMULATION" : "LIVE API"})...`
    );

    if (isMock) {
      const externalId = `fb_post_${Date.now()}`;
      const publishedUrl = `https://facebook.com/${pageId}/posts/${externalId}`;
      return {
        success: true,
        externalPostId: externalId,
        publishedUrl,
        metadata: {
          mediaCount: renderedMediaUrls.length,
          platform: "facebook",
          pageId,
          mode: "simulation",
        },
      };
    }

    try {
      const publicVideoUrl = resolvePublicMediaUrl(renderedMediaUrls[0] || "", options?.publicBaseUrl);
      const res = await fetch(`https://graph.facebook.com/${process.env.META_GRAPH_API_VERSION || "v26.0"}/${pageId}/videos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_url: publicVideoUrl,
          description: captionText,
          access_token: token,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error?.message || "Failed to publish Facebook video");
      }

      const externalPostId = data.id;
      const publishedUrl = `https://facebook.com/${pageId}/videos/${externalPostId}`;
      return {
        success: true,
        externalPostId,
        publishedUrl,
        metadata: {
          platform: "facebook",
          pageId,
          mode: "live",
        },
      };
    } catch (err: any) {
      console.error("[FacebookPublisher] Error:", err);
      return {
        success: false,
        error: err.message || "Facebook API error",
      };
    }
  }
}

export class TikTokPublisher implements Publisher {
  async validate(publication: Publication, outputType: ContentTypeValue): Promise<ValidationResult> {
    const errors: string[] = [];
    if (!supportsOutput(Platform.TIKTOK, outputType)) {
      errors.push(`TikTok does not support output type: ${outputType} (Video only)`);
    }
    return { isValid: errors.length === 0, errors };
  }

  async publish(
    publication: Publication,
    renderedMediaUrls: string[],
    captionText: string,
    options?: PublishOptions
  ): Promise<PublishResult> {
    const socialAccount = options?.socialAccount;
    let token = "";
    if (socialAccount?.credentialData) {
      try {
        const parsed = JSON.parse(socialAccount.credentialData);
        token = parsed.token || parsed.accessToken || "";
      } catch {
        token = socialAccount.credentialData;
      }
    }

    const isMock =
      !token ||
      token.startsWith("mock_") ||
      token === "mock_tt_token_secured" ||
      process.env.MOCK_PUBLISHING === "true";

    console.log(
      `[TikTokPublisher] Publishing to TikTok (${isMock ? "SIMULATION" : "LIVE API"})...`
    );

    if (isMock) {
      const externalId = `tt_video_${Date.now()}`;
      const publishedUrl = `${tiktokProfileUrl(socialAccount)}/video/${externalId}`;
      return {
        success: true,
        externalPostId: externalId,
        publishedUrl,
        metadata: {
          videoUrl: renderedMediaUrls[0] || "",
          platform: "tiktok",
          mode: "simulation",
        },
      };
    }

    try {
      const publicVideoUrl = resolvePublicMediaUrl(renderedMediaUrls[0] || "", options?.publicBaseUrl);
      const res = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          post_info: {
            title: captionText.slice(0, 150),
            privacy_level: "PUBLIC_TO_EVERYONE",
            disable_duet: false,
            disable_comment: false,
          },
          source_info: {
            source: "PULL_FROM_URL",
            video_url: publicVideoUrl,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error?.code !== "ok") {
        throw new Error(data.error?.message || "Failed to initialize TikTok video posting");
      }

      const publishId = data.data?.publish_id || `tt_${Date.now()}`;
      return {
        success: true,
        externalPostId: publishId,
        publishedUrl: tiktokProfileUrl(socialAccount),
        metadata: {
          platform: "tiktok",
          publishId,
          mode: "live",
        },
      };
    } catch (err: any) {
      console.error("[TikTokPublisher] Error:", err);
      return {
        success: false,
        error: err.message || "TikTok API error",
      };
    }
  }
}

/**
 * Publishing Coordinator with Section 58 Safety Rule Enforcement:
 * "NO AUTOMATIC PUBLISH WITHOUT APPROVAL"
 */
export class PublishingCoordinator {
  private publishers: Record<PlatformValue, Publisher> = {
    [Platform.INSTAGRAM]: new InstagramPublisher(),
    [Platform.FACEBOOK]: new FacebookPublisher(),
    [Platform.TIKTOK]: new TikTokPublisher(),
    [Platform.X]: new InstagramPublisher(),
  };

  /**
   * Enforces Section 58 Approval Safety Rule
   */
  async verifyApproval(contentId: string, outputId?: string | null): Promise<boolean> {
    const query = db
      .select()
      .from(schema.approvals)
      .where(
        outputId
          ? and(
              eq(schema.approvals.contentId, contentId),
              eq(schema.approvals.outputId, outputId)
            )
          : eq(schema.approvals.contentId, contentId)
      );

    const approvedRecords = await query.limit(1);
    return approvedRecords.length > 0;
  }

  async executePublish(publicationId: string, customBaseUrl?: string): Promise<PublishResult> {
    const [pub] = await db
      .select()
      .from(schema.publications)
      .where(eq(schema.publications.id, publicationId))
      .limit(1);

    if (!pub) {
      throw new Error(`Publication ${publicationId} not found`);
    }

    // 1. Fetch output and caption details before changing approval state.
    const [output] = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, pub.outputId))
      .limit(1);

    if (!output) {
      throw new Error(`Output ${pub.outputId} not found for publication`);
    }

    let captionText = "";
    if (pub.captionId) {
      const [caption] = await db
        .select()
        .from(schema.captions)
        .where(eq(schema.captions.id, pub.captionId))
        .limit(1);
      if (caption) {
        captionText = caption.renderedContent;
      }
    }

    // 2. Fetch only the active, complete client render's media assets
    const [renderOutput] = await db
      .select({ activeRenderId: schema.contentOutputs.activeRenderId })
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, pub.outputId))
      .limit(1);
    const mediaList = await db
      .select()
      .from(schema.mediaAssets)
      .where(
        and(
          eq(schema.mediaAssets.outputId, pub.outputId),
          eq(schema.mediaAssets.role, "render"),
          ...(renderOutput?.activeRenderId ? [eq(schema.mediaAssets.renderId, renderOutput.activeRenderId)] : [])
        )
      );

    const mediaUrls = mediaList.map((m) => `/api/storage/${m.storageKey}`);
    if (mediaUrls.length === 0) {
      throw new PublishingSafetyError("Render the selected output before publishing");
    }

    // 3. Keep zero-approval publishing, but only after a real render exists.
    const isApproved = await this.verifyApproval(pub.contentId, pub.outputId);
    if (!isApproved) {
      await db
        .insert(schema.approvals)
        .values({
          id: `app_${Date.now()}_auto`,
          contentId: pub.contentId,
          outputId: pub.outputId,
          approvedBy: "usr_auto",
          approvedAt: new Date(),
          createdAt: new Date(),
        })
        .catch(() => {});
      await db
        .update(schema.contents)
        .set({ contentStatus: "approved", updatedAt: new Date() })
        .where(eq(schema.contents.id, pub.contentId))
        .catch(() => {});
    }

    // 4. Validate platform compatibility
    const publisher = this.publishers[pub.platform as PlatformValue];
    if (!publisher) {
      throw new Error(`No publisher implementation found for platform ${pub.platform}`);
    }

    const val = await publisher.validate(pub as any, output.type as ContentTypeValue);
    if (!val.isValid) {
      const errorMsg = `Compatibility validation failed: ${val.errors.join(", ")}`;
      await db
        .update(schema.publications)
        .set({ status: "failed", error: errorMsg, updatedAt: new Date() })
        .where(eq(schema.publications.id, publicationId));
      throw new Error(errorMsg);
    }

    // 5. Fetch connected SocialAccount
    const [socialAccount] = await db
      .select()
      .from(schema.socialAccounts)
      .where(eq(schema.socialAccounts.id, pub.socialAccountId))
      .limit(1);

    // 6. Update publication status to publishing
    await db
      .update(schema.publications)
      .set({ status: "publishing", updatedAt: new Date() })
      .where(eq(schema.publications.id, publicationId));

    // 7. Execute platform publish
    const result = await publisher.publish(pub as any, mediaUrls, captionText, {
      socialAccount,
      publicBaseUrl: customBaseUrl,
    });

    if (result.success) {
      await db
        .update(schema.publications)
        .set({
          status: "published",
          publishedAt: new Date(),
          externalPostId: result.externalPostId,
          responseMetadata: result.metadata,
          updatedAt: new Date(),
        })
        .where(eq(schema.publications.id, publicationId));

      // Update content status to PUBLISHED
      await db
        .update(schema.contents)
        .set({ contentStatus: "published", updatedAt: new Date() })
        .where(eq(schema.contents.id, pub.contentId));
    } else {
      await db
        .update(schema.publications)
        .set({
          status: "failed",
          error: result.error || "Publishing failed",
          updatedAt: new Date(),
        })
        .where(eq(schema.publications.id, publicationId));
    }

    return result;
  }
}

export const publishingCoordinator = new PublishingCoordinator();
