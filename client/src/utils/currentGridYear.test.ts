import { describe, expect, test } from "vitest";

import { currentGridYear } from "./currentGridYear";

describe("currentGridYear", () => {
  test("looks back at last year until the end of March", () => {
    expect(currentGridYear(new Date("2027-01-02T00:00:00Z"))).toBe(2026);
    expect(currentGridYear(new Date("2027-03-31T23:59:59Z"))).toBe(2026);
  });

  test("uses this year from April", () => {
    expect(currentGridYear(new Date("2027-04-01T00:00:00Z"))).toBe(2027);
    expect(currentGridYear(new Date("2026-12-11T00:00:00Z"))).toBe(2026);
  });
});
