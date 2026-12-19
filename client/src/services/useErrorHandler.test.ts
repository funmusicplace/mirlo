import { renderHook } from "@testing-library/react";
import { MirloFetchError } from "queries/fetch/MirloFetchError";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { APIResponseError } from "./APIInstance";
import useErrorHandler from "./useErrorHandler";

const snackbar = vi.fn();

vi.mock("state/SnackbarContext", () => ({
  useSnackbar: () => snackbar,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const handle = (error: unknown) => {
  const { result } = renderHook(() => useErrorHandler());
  result.current(error);
};

describe("useErrorHandler", () => {
  beforeEach(() => {
    snackbar.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test("translates a missing capability from the API instance", () => {
    handle(
      new APIResponseError("This isn't available for this profile.", 400, {
        error: "This isn't available for this profile.",
        code: "profile_capability_missing",
      })
    );
    expect(snackbar).toHaveBeenCalledWith("profileCapabilityMissing", {
      type: "warning",
    });
  });

  test("translates a missing capability from the query fetch wrapper", () => {
    handle(
      new MirloFetchError(
        new Response(null, { status: 400 }),
        "This isn't available for this profile.",
        "profile_capability_missing"
      )
    );
    expect(snackbar).toHaveBeenCalledWith("profileCapabilityMissing", {
      type: "warning",
    });
  });

  test("keeps the server message for other errors", () => {
    handle(new MirloFetchError(new Response(null, { status: 400 }), "Nope"));
    expect(snackbar).toHaveBeenCalledWith("Nope", { type: "warning" });
  });
});
