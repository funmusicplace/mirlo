import assert from "node:assert";
import { inspect } from "node:util";

import { describe, it } from "mocha";

import { isSubsonicRequest } from "../src/instrument";

describe("instrument", () => {
  it("matches requests with a /subsonic segment or no URL", () => {
    const subsonic = [
      // Sent without a Host header
      {},
      { url: "/subsonic/rest/ping.view?u=mirlo-1&p=secret" },
      { url: "/SUBSONIC/rest/ping" },
      { url: "https://mirlo.test/subsonic" },
      { url: "https://mirlo.test/subsonic?u=mirlo-1" },
      // A Host header with a slash
      { url: "http://mirlo.test/x/subsonic/rest/ping" },
      // An absolute-form target with an uppercase scheme
      { url: "http://mirlo.testHTTP://mirlo.test/subsonic/rest/ping" },
      // Express reads the backslash in an absolute-form target as a slash
      { url: "http://mirlo.test/subsonic\\rest/ping" },
      { url: "https://mirlo.test/v1/users/1/subsonic" },
      // A release with the slug subsonic
      { url: "https://mirlo.test/v1/trackGroups/subsonic/?artistId=7" },
    ];
    const other = [
      // Work outside a request
      undefined,
      { url: "/v1/trackGroups" },
      { url: "https://mirlo.test/subsonicfoo" },
      { url: "https://mirlo.test/v1/artists/subsonic-band" },
    ];

    for (const request of subsonic) {
      assert.equal(isSubsonicRequest(request), true, inspect(request));
    }
    for (const request of other) {
      assert.equal(isSubsonicRequest(request), false, inspect(request));
    }
  });
});
