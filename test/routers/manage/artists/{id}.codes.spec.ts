import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { getClient } from "../../../../src/utils/getClient";
import {
  clearTables,
  createArtist,
  createProfileImage,
  createTrackGroup,
  createUser,
} from "../../../utils";

import prisma from "@mirlo/prisma";

import { requestApp } from "../../utils";

describe("manage/artists/{artistId}/codes", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("should get json", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const artist = await createArtist(user.id);
      const trackGroup = await createTrackGroup(artist.id);
      await prisma.trackGroupDownloadCodes.createMany({
        data: [
          {
            downloadCode: "random",
            trackGroupId: trackGroup.id,
            group: "code",
          },
        ],
      });

      const codes = await prisma.trackGroupDownloadCodes.findMany({
        where: {
          trackGroupId: trackGroup.id,
        },
      });

      const response = await requestApp
        .get(`manage/artists/${artist.id}/codes`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
      assert.equal(response.statusCode, 200);
      assert.deepEqual(
        response.body.results[0].downloadCode,
        codes[0].downloadCode
      );
    });

    it("should only return the redeemer's id, name and email", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const { user: fan } = await createUser({
        email: "fan@example.com",
        name: "Fan",
        password: "hashed",
        passwordResetConfirmationToken: "reset-token",
      });
      const artist = await createArtist(user.id);
      const trackGroup = await createTrackGroup(artist.id);
      await prisma.trackGroupDownloadCodes.create({
        data: {
          downloadCode: "random",
          trackGroupId: trackGroup.id,
          group: "code",
          redeemedByUserId: fan.id,
        },
      });

      const response = await requestApp
        .get(`manage/artists/${artist.id}/codes`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.body.results[0].redeemedByUser, {
        id: fan.id,
        name: "Fan",
        email: "fan@example.com",
      });
    });

    it("should get csv", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const artist = await createArtist(user.id);

      await createProfileImage(artist.id, "avatar");

      const trackGroup = await createTrackGroup(artist.id);
      await prisma.trackGroupDownloadCodes.createMany({
        data: [
          {
            downloadCode: "random",
            trackGroupId: trackGroup.id,
            group: "code",
          },
        ],
      });

      const codes = await prisma.trackGroupDownloadCodes.findMany({
        where: {
          trackGroupId: trackGroup.id,
        },
      });

      const response = await requestApp
        .get(`manage/artists/${artist.id}/codes?format=csv`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.header["content-type"], "text/csv; charset=utf-8");
      assert.equal(response.text.split(",")[0], '"Album ID"');
      const rows = response.text.split("\n");
      assert.equal(rows[1].split(",")[0], codes[0].trackGroupId);
      const { applicationUrl } = await getClient();
      assert.equal(
        rows[1].split(",")[6].replaceAll('"', ""),
        `${applicationUrl}/${artist.urlSlug}/release/${trackGroup.urlSlug}/redeem?code=${codes[0].downloadCode}`
      );
    });
  });
});
