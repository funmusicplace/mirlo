import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createArtist,
  createFundraiser,
  createUser,
} from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("fundraisers", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should return active public fundraisers matching the name", async () => {
    const { user } = await createUser({ email: "artist@test.com" });
    const artist = await createArtist(user.id);
    const hiddenArtist = await createArtist(user.id, { enabled: false });
    const match = await createFundraiser(artist.id, {
      name: "New Album Fund",
      isPublic: true,
    });
    await createFundraiser(artist.id, { name: "Draft Album Fund" });
    await createFundraiser(artist.id, {
      name: "Old Album Fund",
      isPublic: true,
      status: "SUCCESSFUL",
    });
    await createFundraiser(artist.id, { name: "Van Fund", isPublic: true });
    await createFundraiser(hiddenArtist.id, {
      name: "Hidden Album Fund",
      isPublic: true,
    });

    const response = await requestApp
      .get("fundraisers?name=album")
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.results[0].id, match.id);
    assert.equal(response.body.results[0].artist.id, artist.id);
  });
});
