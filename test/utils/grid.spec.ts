import assert from "node:assert";

import { describe, it } from "mocha";

import { layoutGrid } from "../../src/utils/grid";

describe("layoutGrid", () => {
  it("splits tiles into rows that fill a story frame", () => {
    assert.deepEqual(layoutGrid(0), []);
    assert.deepEqual(layoutGrid(1), [1]);
    assert.deepEqual(layoutGrid(2), [1, 1]);
    assert.deepEqual(layoutGrid(3), [1, 2]);
    assert.deepEqual(layoutGrid(5), [2, 3]);
    assert.deepEqual(layoutGrid(12), [3, 3, 3, 3]);
    assert.deepEqual(layoutGrid(30), [5, 5, 5, 5, 5, 5]);
  });

  it("places every tile, with rows differing by at most one and larger tiles first", () => {
    for (let count = 1; count <= 60; count++) {
      const rows = layoutGrid(count);
      assert.equal(
        rows.reduce((a, b) => a + b, 0),
        count
      );
      assert.ok(rows[rows.length - 1] - rows[0] <= 1);
      assert.deepEqual(
        rows,
        [...rows].sort((a, b) => a - b)
      );
    }
  });
});
