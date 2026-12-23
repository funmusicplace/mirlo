import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import { clearTables, createArtist, createUser } from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("admin/artists", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should filter profiles by type", async () => {
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });
    const { user } = await createUser({ email: "artist@test.com" });
    await createArtist(user.id, { name: "An Artist", type: "ARTIST" });
    const label = await createArtist(user.id, {
      name: "A Label",
      type: "LABEL",
    });

    const response = await requestApp
      .get("admin/artists?type=LABEL")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.results[0].id, label.id);
  });
});
