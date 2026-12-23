import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createArtist,
  createSubscription,
  createTier,
  createUser,
} from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("admin/subscriptions", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should filter subscriptions by subscriber email and artist name", async () => {
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });
    const { user: artistUser } = await createUser({ email: "artist@test.com" });
    const band = await createArtist(artistUser.id, { name: "The Band" });
    const other = await createArtist(artistUser.id, { name: "Someone Else" });
    const bandTier = await createTier(band.id);
    const otherTier = await createTier(other.id);
    const { user: fan } = await createUser({ email: "fan@test.com" });
    const { user: listener } = await createUser({ email: "listener@test.com" });
    await createSubscription(fan.id, bandTier.id);
    await createSubscription(fan.id, otherTier.id);
    await createSubscription(listener.id, bandTier.id);

    const byEmail = await requestApp
      .get("admin/subscriptions?email=fan@")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byEmail.statusCode, 200);
    assert.equal(byEmail.body.total, 2);

    const byBoth = await requestApp
      .get("admin/subscriptions?email=fan@&artistName=band")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(byBoth.body.total, 1);
    assert.equal(byBoth.body.results[0].artistSubscriptionTier.id, bandTier.id);
  });
});
