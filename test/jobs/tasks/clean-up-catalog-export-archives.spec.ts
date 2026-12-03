import assert from "node:assert";
import { Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import cleanUpCatalogExportArchives from "../../../src/jobs/tasks/clean-up-catalog-export-archives";
import {
  createBucketIfNotExists,
  getDownloadsBucket,
  statFile,
  uploadWrapper,
} from "../../../src/utils/storage";
import { clearTables, createProfile, createUser } from "../../utils";

const DAY_MS = 24 * 60 * 60 * 1000;

const upload = (key: string) =>
  uploadWrapper(getDownloadsBucket(), key, Readable.from([Buffer.from("zip")]));

const exists = async (key: string) =>
  !!(await statFile(getDownloadsBucket(), key));

describe("clean-up-catalog-export-archives", () => {
  beforeEach(async () => {
    await clearTables();
    await createBucketIfNotExists(getDownloadsBucket());
  });

  it("removes a replaced archive after a day and keeps the current one until it expires", async () => {
    const { user } = await createUser({ email: "artist@artist.com" });
    const profile = await createProfile(user.id);
    const catalogExport = await prisma.catalogExport.create({
      data: { profileId: profile.id, format: "flac" },
    });
    const replacedKey = `catalogexport/${catalogExport.id}/1.zip`;
    const currentKey = `catalogexport/${catalogExport.id}/2.zip`;
    await upload(replacedKey);
    await upload(currentKey);
    await prisma.catalogExport.update({
      where: { id: catalogExport.id },
      data: {
        state: "READY",
        archiveKey: currentKey,
        archiveExpiresAt: new Date(Date.now() + 7 * DAY_MS),
      },
    });

    await cleanUpCatalogExportArchives();
    assert.ok(await exists(replacedKey));

    await cleanUpCatalogExportArchives(new Date(Date.now() + 2 * DAY_MS));
    assert.equal(await exists(replacedKey), false);
    assert.ok(await exists(currentKey));

    await cleanUpCatalogExportArchives(new Date(Date.now() + 9 * DAY_MS));
    assert.equal(await exists(currentKey), false);
  });
});
