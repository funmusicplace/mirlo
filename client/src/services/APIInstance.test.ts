import { afterEach, describe, expect, test, vi } from "vitest";

import APIInstance, {
  APIResponseError,
  LoginExpiredError,
} from "./APIInstance";

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const stubFetch = (...responses: Response[]) => {
  const fetch = vi.fn();
  responses.forEach((response) => fetch.mockResolvedValueOnce(response));
  vi.stubGlobal("fetch", fetch);
};

const expiredToken = () => respond(401, { error: "jwt expired" });

describe("APIInstance", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("reports an expired log in when the session can't be refreshed", async () => {
    stubFetch(expiredToken(), respond(401, { error: "no refresh token" }));

    await expect(
      APIInstance("https://api.example", "key").request("artists")
    ).rejects.toBeInstanceOf(LoginExpiredError);
  });

  test("passes on the error of a request retried after a refresh", async () => {
    stubFetch(expiredToken(), respond(200, {}), respond(500, { error: "x" }));

    await expect(
      APIInstance("https://api.example", "key").request("artists")
    ).rejects.toBeInstanceOf(APIResponseError);
  });
});
