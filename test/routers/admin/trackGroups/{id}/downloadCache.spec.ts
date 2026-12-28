import assert from "node:assert";
import { Readable } from "node:stream";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import { statZip, uploadZip } from "../../../../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
  currentZipTarget,
} from "../../../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("admin/trackGroups/{id}/downloadCache", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  const setup = async (isAdmin: boolean) => {
    const { user, accessToken } = await createUser({
      email: "test@test.com",
      isAdmin,
    });
    const profile = await createProfile(user.id);
    const trackGroup = await createTrackGroup(profile.id);
    const target = await currentZipTarget("trackGroup", trackGroup.id);
    await uploadZip(target, "320.mp3", Readable.from([Buffer.from("zip")]));
    return { accessToken, trackGroup, target };
  };

  it("should DELETE the release's cached zips", async () => {
    const { accessToken, trackGroup, target } = await setup(true);

    const response = await requestApp
      .delete(`admin/trackGroups/${trackGroup.id}/downloadCache`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.status, 200);
    assert.equal(await statZip(target, "320.mp3"), undefined);
  });

  it("should 401 for a non-admin", async () => {
    const { accessToken, trackGroup, target } = await setup(false);

    const response = await requestApp
      .delete(`admin/trackGroups/${trackGroup.id}/downloadCache`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.status, 401);
    assert.ok(await statZip(target, "320.mp3"));
  });

  it("should 404 for an unknown release", async () => {
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });

    const response = await requestApp
      .delete("admin/trackGroups/999999/downloadCache")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.status, 404);
  });
});
