import { matchRoutes, type RouteObject } from "react-router-dom";
import { describe, expect, test } from "vitest";

import reservedProfileSlugs from "../../src/utils/reservedProfileSlugs";

import routes from "./routes";

const topLevelSegments = (routeObjects: RouteObject[]): string[] =>
  routeObjects.flatMap((route) => {
    const [first] = (route.path ?? "").replace(/^\//, "").split("/");
    return first ? [first] : topLevelSegments(route.children ?? []);
  });

describe("routes", () => {
  test("every top-level route is a reserved profile slug", () => {
    const unreserved = topLevelSegments(routes).filter(
      (segment) =>
        !segment.startsWith(":") &&
        !reservedProfileSlugs.includes(segment.toLowerCase())
    );

    expect(unreserved).toEqual([]);
  });

  test("a profile's year grid only matches a four-digit year", async () => {
    const leaf = (path: string) => matchRoutes(routes, path)?.at(-1)?.route;
    const yearRoute = leaf("/robin/2026");
    const load = (year: string) =>
      Promise.resolve()
        .then(() =>
          (yearRoute?.loader as (args: { params: object }) => unknown)({
            params: { artistId: "robin", year },
          })
        )
        .catch((e: Response) => e.status);

    expect(yearRoute?.path).toBe(":artistId/:year");
    expect(leaf("/robin/posts")?.path).toBe("posts");
    expect(await load("2026")).toBe(null);
    expect(await load("soon")).toBe(404);
    expect(await load("20266")).toBe(404);
  });
});
