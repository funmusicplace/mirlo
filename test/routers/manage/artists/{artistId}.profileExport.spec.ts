import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import JSZip from "jszip";
import { beforeEach, describe, it } from "mocha";
import request from "supertest";

import { clearTables, createProfile, createUser } from "../../../utils";

const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const binaryParser = (
  response: request.Response,
  callback: (error: Error | null, body: Buffer) => void
) => {
  const chunks: Buffer[] = [];
  response.on("data", (chunk: Buffer) => chunks.push(chunk));
  response.on("end", () => callback(null, Buffer.concat(chunks)));
};

describe("manage/artists/{artistId}/profileExport", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("downloads the profile information as a zip", async () => {
    const { user, accessToken } = await createUser({
      email: "artist@artist.com",
    });
    const profile = await createProfile(user.id, { name: "Alice" });

    const response = await requestApp
      .get(`manage/artists/${profile.id}/profileExport`)
      .set("Cookie", [`jwt=${accessToken}`])
      .buffer(true)
      .parse(binaryParser);

    assert.equal(response.status, 200);
    assert.equal(response.headers["content-type"], "application/zip");
    assert.match(
      response.headers["content-disposition"],
      /attachment; filename=".*Alice.* profile\.zip"/
    );
    const zip = await JSZip.loadAsync(response.body);
    const exported = JSON.parse(await zip.files["mirlo.json"].async("string"));
    assert.equal(exported.profile.name, "Alice");
    assert.ok(zip.files["Alice/artist.eno"]);
  });

  it("refuses someone else's profile", async () => {
    const { user } = await createUser({ email: "artist@artist.com" });
    const profile = await createProfile(user.id);
    const { accessToken: otherToken } = await createUser({
      email: "other@other.com",
    });

    const response = await requestApp
      .get(`manage/artists/${profile.id}/profileExport`)
      .set("Cookie", [`jwt=${otherToken}`]);

    assert.equal(response.status, 404);
  });
});
