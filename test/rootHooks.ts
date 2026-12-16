import * as dotenv from "dotenv";
dotenv.config();

import { generateAlbumQueue } from "../src/queues/album-queue";

/**
 * Hooks that run around each test
 * (registered in .mocharc.js).
 */
export const mochaHooks = {
  async beforeEach() {
    await generateAlbumQueue.obliterate({ force: true });
  },
};
