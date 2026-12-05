import { APIResponseError, LoginExpiredError } from "services/api";
import { describe, expect, test } from "vitest";

import { runStopReason } from "./importErrors";

describe("runStopReason", () => {
  test("names the reason an import has to stop", () => {
    expect(runStopReason(new TypeError("Failed to fetch"))).toBe(
      "connectionLost"
    );
    expect(runStopReason(new LoginExpiredError())).toBe("loggedOut");
    expect(runStopReason(new DOMException("gone", "NotFoundError"))).toBe(
      "filesUnreadable"
    );
    expect(runStopReason(new APIResponseError("", 503, {}))).toBe("serverBusy");
    expect(runStopReason(new APIResponseError("", 401, {}))).toBe("loggedOut");
    expect(runStopReason(new APIResponseError("", 400, {}))).toBe("other");
    expect(runStopReason(new APIResponseError("", 403, {}))).toBe("other");
    expect(runStopReason(new Error("Something else"))).toBe("other");
  });
});
