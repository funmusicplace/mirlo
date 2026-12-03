import { describe, expect, it } from "vitest";

import {
  ManagedArtist,
  queryListenerProfile,
  queryManagedArtists,
} from "./artists";

const managed = (overrides: Partial<ManagedArtist>): ManagedArtist => ({
  id: 1,
  name: "Profile",
  urlSlug: "profile",
  isLabelProfile: false,
  isListenerProfile: false,
  relationship: "owner",
  ...overrides,
});

const response = {
  results: [
    managed({ id: 1, name: "Band" }),
    managed({ id: 2, name: "Me", isListenerProfile: true }),
    managed({ id: 3, isListenerProfile: true, relationship: "manager" }),
  ],
};

describe("managed artist queries", () => {
  it("leaves listener profiles out of the managed artists", () => {
    expect(queryManagedArtists().select?.(response)).toEqual({
      results: [response.results[0]],
    });
  });

  it("picks the listener profile the user owns", () => {
    expect(queryListenerProfile().select?.(response)).toEqual(
      response.results[1]
    );
  });

  it("returns null when the user has no listener profile", () => {
    expect(
      queryListenerProfile().select?.({ results: [response.results[0]] })
    ).toBeNull();
  });
});
