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

describe("admin/fundraisers", () => {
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
      .get("admin/fundraisers")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
  });

  it("should filter fundraisers by name and artist name", async () => {
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });
    const { user } = await createUser({ email: "artist@test.com" });
    const band = await createArtist(user.id, { name: "The Band" });
    const other = await createArtist(user.id, { name: "Someone Else" });
    await createFundraiser(band.id, { name: "Vinyl pressing" });
    await createFundraiser(band.id, { name: "Tour van" });
    await createFundraiser(other.id, { name: "Vinyl repress" });

    const byName = await requestApp
      .get("admin/fundraisers?name=vinyl")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byName.statusCode, 200);
    assert.equal(byName.body.total, 2);

    const byBoth = await requestApp
      .get("admin/fundraisers?name=vinyl&artistName=band")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byBoth.body.total, 1);
    assert.equal(byBoth.body.results[0].name, "Vinyl pressing");
    assert.equal(byBoth.body.results[0].artist.id, band.id);
  });
});
