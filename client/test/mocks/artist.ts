import { ARTIST_CAPABILITIES } from "./capabilities";

export const ARTIST_EXAMPLE: Artist = {
  payments: { oneOff: true, recurring: true },
  id: 1,
  userId: 1,
  name: "ExampleUser2000",
  bio: "",
  enabled: true,
  createdAt: "1999-09-09T09:09:09Z",
  trackGroups: [],
  posts: [],
  subscriptionTiers: [],
  merch: [],
  activityPub: false,
  apActorUrl: "http://localhost:3000/v1/ap/profiles/1",
  federatedStreaming: false,
  type: "ARTIST",
  capabilities: ARTIST_CAPABILITIES,
};
