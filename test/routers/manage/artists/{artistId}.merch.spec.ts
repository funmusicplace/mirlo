import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createArtist,
  createTrackGroup,
  createUser,
} from "../../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;

describe("manage/artists/{artistId}/merch", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("should POST merch that includes one of the artist's releases", async () => {
    const { user, accessToken } = await createUser({ email: "test@test.com" });
    const artist = await createArtist(user.id);
    const trackGroup = await createTrackGroup(artist.id);

    const response = await request(baseURL)
      .post(`manage/artists/${artist.id}/merch`)
      .send({ title: "Tote", includePurchaseTrackGroupId: trackGroup.id })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(
      response.body.result.includePurchaseTrackGroupId,
      trackGroup.id
    );
  });

  it("should not POST merch that includes someone else's release", async () => {
    const { user, accessToken } = await createUser({ email: "test@test.com" });
    const { user: other } = await createUser({ email: "other@test.com" });
    const artist = await createArtist(user.id);
    const otherArtist = await createArtist(other.id, {
      name: "Other",
      urlSlug: "other",
    });
    const trackGroup = await createTrackGroup(otherArtist.id);

    const response = await request(baseURL)
      .post(`manage/artists/${artist.id}/merch`)
      .send({ title: "Tote", includePurchaseTrackGroupId: trackGroup.id })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
  });
});
