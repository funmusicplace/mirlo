import { Client } from "@mirlo/prisma/client";

export const getTrackGroupWidget = (
  client: Pick<Client, "applicationUrl">,
  trackGroupId: number,
  variant?: string
) => {
  const base = `${client.applicationUrl}/widget/trackGroup/${trackGroupId}`;
  return variant ? `${base}?variant=${variant}` : base;
};

export const getTrackWidget = (
  client: Pick<Client, "applicationUrl">,
  trackId: number,
  variant?: string
) => {
  const base = `${client.applicationUrl}/widget/track/${trackId}`;
  return variant ? `${base}?variant=${variant}` : base;
};

export const getPostWidget = (
  client: Pick<Client, "applicationUrl">,
  postId: number
) => `${client.applicationUrl}/widget/post/${postId}`;
