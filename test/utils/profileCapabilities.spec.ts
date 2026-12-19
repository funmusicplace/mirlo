import assert from "node:assert";

import { describe, it } from "mocha";

import {
  capabilitiesForProfileType,
  profileTypeHasCapability,
} from "../../src/utils/profileCapabilities";

describe("profileCapabilities", () => {
  it("gives listener profiles posts and the year grid only", () => {
    assert.deepEqual(capabilitiesForProfileType("LISTENER"), [
      "posts",
      "yearGrid",
    ]);
  });

  it("keeps the roster for labels and imports for artists", () => {
    assert.equal(profileTypeHasCapability("LABEL", "roster"), true);
    assert.equal(profileTypeHasCapability("ARTIST", "roster"), false);
    assert.equal(profileTypeHasCapability("ARTIST", "catalogImport"), true);
    assert.equal(profileTypeHasCapability("LABEL", "catalogImport"), false);
    assert.equal(profileTypeHasCapability("LABEL", "labelMembership"), false);
  });

  it("gives artists and labels every selling capability", () => {
    for (const type of ["ARTIST", "LABEL"] as const) {
      for (const capability of [
        "releases",
        "merch",
        "support",
        "tips",
        "fundraisers",
      ] as const) {
        assert.equal(profileTypeHasCapability(type, capability), true);
      }
    }
  });
});
