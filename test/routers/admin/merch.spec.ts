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

describe("admin/merch", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should return 401 for non-admin user", async () => {
    const { accessToken } = await createUser({ email: "user@test.com" });

    const response = await requestApp
      .get("admin/merch")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
  });

  it("should filter merch by title and artist name", async () => {
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });
    const { user } = await createUser({ email: "artist@test.com" });
    const band = await createArtist(user.id, { name: "The Band" });
    const other = await createArtist(user.id, { name: "Someone Else" });
    await createMerch(band.id, { title: "Tour Shirt" });
    await createMerch(band.id, { title: "Poster" });
    await createMerch(other.id, { title: "Shirt" });

    const byTitle = await requestApp
      .get("admin/merch?title=shirt")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byTitle.statusCode, 200);
    assert.equal(byTitle.body.total, 2);

    const byBoth = await requestApp
      .get("admin/merch?title=shirt&artistName=band")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byBoth.body.total, 1);
    assert.equal(byBoth.body.results[0].title, "Tour Shirt");
    assert.equal(byBoth.body.results[0].artist.id, band.id);
  });
});
