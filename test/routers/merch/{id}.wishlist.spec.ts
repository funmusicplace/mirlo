import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createMerch,
  createProfile,
  createUser,
} from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

const setUp = async (merchData?: { isPublic?: boolean }) => {
  const { user: artistUser } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(artistUser.id);
  const merch = await createMerch(profile.id, {
    title: "Tote bag",
    isPublic: merchData?.isPublic ?? true,
  });
  const { user, accessToken } = await createUser({
    email: "fan@fan.com",
  });
  return { merch, user, accessToken };
};

describe("POST /v1/merch/{id}/wishlist", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("adds and removes merch from the wishlist", async () => {
    const { merch, user, accessToken } = await setUp();

    const add = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: true });
    assert.equal(add.statusCode, 200);

    const addAgain = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: true });
    assert.equal(addAgain.statusCode, 200);

    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      1
    );

    const remove = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: false });
    assert.equal(remove.statusCode, 200);

    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      0
    );
  });

  it("returns 404 for merch that isn't public", async () => {
    const { merch, accessToken } = await setUp({ isPublic: false });

    const response = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: true });
    assert.equal(response.statusCode, 404);
  });

  it("removes merch that has since been made private", async () => {
    const { merch, user, accessToken } = await setUp();
    await prisma.userWishlistItem.create({
      data: { userId: user.id, merchId: merch.id },
    });
    await prisma.merch.update({
      where: { id: merch.id },
      data: { isPublic: false },
    });

    const response = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: false });
    assert.equal(response.statusCode, 200);
    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      0
    );
  });

  it("returns 404 for an id that isn't a uuid", async () => {
    const { accessToken } = await setUp();

    const response = await requestApp
      .post(`merch/not-a-uuid/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: true });
    assert.equal(response.statusCode, 404);
  });

  it("requires a logged-in user", async () => {
    const { merch } = await setUp();

    const response = await requestApp
      .post(`merch/${merch.id}/wishlist`)
      .send({ wishlist: true });
    assert.equal(response.statusCode, 401);
  });
});
