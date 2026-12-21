/**
 * Social publishing (Instagram via instagrapi, TikTok via autotok) runs in apps/social-service.
 * This package holds what the web app and the worker share: secrets at rest, the service client,
 * and the account/target state rules. The Graph API publishers it held before 0024 are retired.
 */
export * from "./secrets";
export * from "./service";
export * from "./rules";
export * from "./media-link";
