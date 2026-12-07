import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createPost,
  createProfile,
  createUser,
} from "../../../utils";
import { unzip } from "../../../zip";

const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const binaryParser = (
  response: request.Response,
  callback: (error: Error | null, body: Buffer) => void
) => {
  const chunks: Buffer[] = [];
  response.on("data", (chunk: Buffer) => chunks.push(chunk));
  response.on("end", () => callback(null, Buffer.concat(chunks)));
};

const setup = async () => {
  const { user, accessToken } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(user.id, { name: "Alice" });
  const download = (include: string, token = accessToken) =>
    requestApp
      .get(`manage/artists/${profile.id}/export?include=${include}`)
      .set("Cookie", [`jwt=${token}`])
      .buffer(true)
      .parse(binaryParser);
  return { profile, download };
};

describe("manage/artists/{artistId}/export", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("downloads the profile information as a zip", async () => {
    const { download } = await setup();

    const response = await download("profile");

    assert.equal(response.status, 200);
    assert.equal(response.headers["content-type"], "application/zip");
    assert.match(
      response.headers["content-disposition"],
      /attachment; filename=".*Alice.* export\.zip"/
    );
    const zip = await unzip(response.body);
    const exported = JSON.parse(String(zip.get("mirlo.json")));
    assert.equal(exported.profile.name, "Alice");
    assert.ok(zip.has("Alice/artist.eno"));
  });

  it("puts the profile and the posts together when both are asked for", async () => {
    const { profile, download } = await setup();
    await createPost(profile.id, {
      title: "Back in the studio",
      urlSlug: "back-in-the-studio",
      publishedAt: new Date("2025-06-10T10:00:00.000Z"),
      content: "<p>New songs soon</p>",
    });

    const response = await download("profile,posts");

    assert.equal(response.status, 200);
    const zip = await unzip(response.body);
    const exported = JSON.parse(String(zip.get("mirlo.json")));
    assert.equal(exported.profile.name, "Alice");
    assert.equal(exported.posts[0].title, "Back in the studio");
    assert.ok(zip.has("posts/2025-06-10 Back in the studio/index.md"));
  });

  it("accepts spaces and empty items in include", async () => {
    const { download } = await setup();

    assert.equal((await download("profile,%20posts,")).status, 200);
  });

  it("refuses an unknown part", async () => {
    const { download } = await setup();

    assert.equal((await download("music")).status, 400);
  });

  it("refuses someone else's profile", async () => {
    const { download } = await setup();
    const { accessToken: otherToken } = await createUser({
      email: "other@other.com",
    });

    assert.equal((await download("profile", otherToken)).status, 404);
  });
});
