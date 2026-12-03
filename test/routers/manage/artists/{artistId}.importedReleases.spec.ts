import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
} from "../../../utils";

const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const setup = async () => {
  const { user, accessToken } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(user.id);
  const send = (
    method: "get" | "post" | "put",
    path: string,
    body?: object,
    token = accessToken
  ) =>
    requestApp[method](path)
      .send(body)
      .set("Cookie", [`jwt=${token}`])
      .set("Accept", "application/json");
  return { profile, send };
};

describe("manage/artists/{artistId}/importedReleases", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("records the origin of a release created by an import", async () => {
    const { profile, send } = await setup();

    const created = await send(
      "post",
      `manage/artists/${profile.id}/trackGroups`,
      {
        title: "A title",
        urlSlug: "a-title",
        importOrigin: "mirlo:https://mirlo.example/12",
      }
    );
    assert.equal(created.status, 200);

    const listed = await send(
      "get",
      `manage/artists/${profile.id}/importedReleases`
    );
    assert.deepEqual(listed.body.results, [
      {
        trackGroupId: created.body.result.id,
        origin: "mirlo:https://mirlo.example/12",
        completedAt: null,
        isDeleted: false,
      },
    ]);
  });

  it("lists deleted imported releases and marks a release as done", async () => {
    const { profile, send } = await setup();
    const trackGroup = await createTrackGroup(profile.id);
    await prisma.importedRelease.create({
      data: { trackGroupId: trackGroup.id, origin: "faircamp:site/first" },
    });

    const done = await send(
      "put",
      `manage/artists/${profile.id}/importedReleases/${trackGroup.id}`,
      { completed: true }
    );
    assert.equal(done.status, 200);
    await prisma.trackGroup.delete({ where: { id: trackGroup.id } });

    const listed = await send(
      "get",
      `manage/artists/${profile.id}/importedReleases`
    );
    assert.equal(listed.body.results.length, 1);
    assert.equal(listed.body.results[0].isDeleted, true);
    assert.ok(listed.body.results[0].completedAt);
  });

  it("doesn't let another user mark a release as done", async () => {
    const { profile, send } = await setup();
    const trackGroup = await createTrackGroup(profile.id);
    await prisma.importedRelease.create({
      data: { trackGroupId: trackGroup.id, origin: "faircamp:site/first" },
    });
    const { accessToken: otherToken } = await createUser({
      email: "other@other.com",
    });

    const done = await send(
      "put",
      `manage/artists/${profile.id}/importedReleases/${trackGroup.id}`,
      { completed: true },
      otherToken
    );
    assert.notEqual(done.status, 200);
    const stored = await prisma.importedRelease.findUniqueOrThrow({
      where: { trackGroupId: trackGroup.id },
    });
    assert.equal(stored.completedAt, null);
  });
});
