import { describe, expect, test } from "vitest";

import { layoutGrid as serverLayoutGrid } from "../../../src/utils/grid";

import { layoutGrid } from "./layoutGrid";

describe("layoutGrid", () => {
  test("matches the server's rows for every count", () => {
    for (let count = 0; count <= 60; count++) {
      expect(layoutGrid(count)).toEqual(serverLayoutGrid(count));
    }
  });
});
