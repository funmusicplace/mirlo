import assert from "node:assert";

import prisma from "@mirlo/prisma";

import { findFlaggedImageOwner } from "../../src/utils/contentFlag";
import {
  clearTables,
  createArtist,
  createTrack,
  createTrackGroup,
  createUser,
} from "../utils";

describe("findFlaggedImageOwner", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("links a flagged track image to the track's release and artist", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    const artist = await createArtist(user.id);
    const trackGroup = await createTrackGroup(artist.id);
    const track = await createTrack(trackGroup.id);
    const image = await prisma.image.create({
      data: {
        dimensions: "artwork",
        imageOfTrack: { connect: { id: track.id } },
      },
    });

    const owner = await findFlaggedImageOwner("trackImage", image.id);

    assert.deepEqual(owner, {
      trackGroupId: trackGroup.id,
      profileId: artist.id,
    });
  });
});
