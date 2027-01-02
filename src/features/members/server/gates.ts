import "server-only";

export const membersEnabled = () => process.env.ARTFOLIO_MEMBERS_ENABLED === "true";
export const artistApplicationsEnabled = () =>
  membersEnabled() && process.env.ARTFOLIO_ARTIST_APPLICATIONS_ENABLED === "true";
export const artistDraftsEnabled = () =>
  membersEnabled() && process.env.ARTFOLIO_ARTIST_DRAFTS_ENABLED === "true";
export const artistProfilesEnabled = () =>
  membersEnabled() && process.env.ARTFOLIO_ARTIST_PROFILES_ENABLED === "true";
export const followingEnabled = () => artistProfilesEnabled() && process.env.ARTFOLIO_FOLLOWING_ENABLED === "true";
export const artistModerationEnabled = () =>
  artistProfilesEnabled() && process.env.ARTFOLIO_ARTIST_MODERATION_ENABLED === "true";
export const discussionsEnabled = () => followingEnabled() && artistModerationEnabled() && process.env.ARTFOLIO_COMMENTS_ENABLED === "true";
export const artistMediaEnabled = () =>
  artistDraftsEnabled() && process.env.ARTFOLIO_ARTIST_MEDIA_ENABLED === "true";
export const artistPublishingEnabled = () =>
  artistMediaEnabled() && process.env.ARTFOLIO_ARTIST_PUBLISHING_ENABLED === "true";

