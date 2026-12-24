import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createArtist,
  createMerch,
  createUser,
} from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("merch", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should return public merch from enabled artists matching the title", async () => {
    const { user } = await createUser({ email: "artist@test.com" });
    const artist = await createArtist(user.id);
    const hiddenArtist = await createArtist(user.id, { enabled: false });
    await createMerch(artist.id, { title: "Tour Shirt", isPublic: true });
    await createMerch(artist.id, { title: "Draft Shirt", isPublic: false });
    await createMerch(artist.id, { title: "Poster", isPublic: true });
    await createMerch(hiddenArtist.id, {
      title: "Hidden Shirt",
      isPublic: true,
    });

    const response = await requestApp
      .get("merch?title=shirt")
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.results[0].title, "Tour Shirt");
    assert.equal(response.body.results[0].artist.id, artist.id);
    assert.equal(response.body.results[0].quantityRemaining, 0);
  });
});
