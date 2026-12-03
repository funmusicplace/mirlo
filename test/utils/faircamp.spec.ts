import assert from "node:assert";

import { describe, it } from "mocha";

import {
  artistManifest,
  faircampPermalink,
  faircampPrice,
  markdownWithHardBreaks,
  multitrackManifest,
  renderEnoManifest,
  uniquePermalink,
} from "../../src/utils/faircamp";

describe("utils/faircamp", () => {
  it("leaves out empty values, lists and blocks", () => {
    assert.equal(
      renderEnoManifest([
        { kind: "value", key: "title", value: "  " },
        { kind: "value", key: "permalink", value: "one" },
        { kind: "list", key: "links", items: [] },
        { kind: "block", key: "more", content: "\n" },
        { kind: "flag", key: "homepage" },
      ]),
      "permalink: one\nhomepage\n"
    );
  });

  it("keeps single-line values on one line", () => {
    assert.equal(
      renderEnoManifest([{ kind: "value", key: "title", value: "Two\nlines" }]),
      "title: Two lines\n"
    );
  });

  it("lengthens a block delimiter that appears in the content", () => {
    assert.equal(
      renderEnoManifest([
        { kind: "block", key: "more", content: "before\n-- more\nafter" },
      ]),
      "--- more\nbefore\n-- more\nafter\n--- more\n"
    );
  });

  it("lengthens the delimiter past any way of writing it in the content", () => {
    assert.equal(
      renderEnoManifest([
        { kind: "block", key: "more", content: "a\n--more\n  ---  more  \nb" },
      ]),
      "---- more\na\n--more\n  ---  more  \nb\n---- more\n"
    );
  });

  it("makes profile links absolute", () => {
    const manifest = artistManifest({
      name: "Alice",
      permalink: "alice",
      links: [
        { url: "alice@example.com", label: "Email" },
        { url: "example.com" },
        { url: "mailto:bob@example.com" },
      ],
    });
    assert.match(
      manifest,
      /^links:\n- Email mailto:alice@example\.com\n- https:\/\/example\.com\n- mailto:bob@example\.com$/m
    );
  });

  it("writes Faircamp prices", () => {
    assert.equal(
      faircampPrice({ minPrice: 500, currency: "eur", isPriceFixed: false }),
      "EUR 5+"
    );
    assert.equal(
      faircampPrice({ minPrice: 350, currency: "usd", isPriceFixed: true }),
      "USD 3.50"
    );
  });

  it("makes unique permalinks out of slugs", () => {
    const taken = new Set(["artist"]);
    assert.equal(faircampPermalink("Café Été!"), "cafe-ete");
    assert.equal(uniquePermalink(taken, "artist"), "artist-2");
    assert.equal(uniquePermalink(taken, "artist"), "artist-3");
    assert.equal(uniquePermalink(taken, "!!!"), "release");
  });

  it("turns single line breaks into Markdown hard breaks", () => {
    assert.equal(
      markdownWithHardBreaks("one\ntwo\n\nthree"),
      "one  \ntwo\n\nthree"
    );
  });

  it("writes an artist manifest that makes the artist the homepage", () => {
    const manifest = artistManifest({
      name: "Alice",
      permalink: "alice",
      backgroundImage: "background.webp",
      shortDescription: "Short",
      bio: "Line one\nLine two",
      links: [
        { url: "https://example.com", label: "Site" },
        { url: "https://example.org" },
      ],
    });
    assert.equal(
      manifest,
      [
        "name: Alice",
        "permalink: alice",
        "links:",
        "- Site https://example.com",
        "- https://example.org",
        "theme.dark:",
        "background_image = background.webp",
        "background_alpha = 30",
        "theme.light:",
        "background_image = background.webp",
        "background_alpha = 30",
        "homepage",
        "-- synopsis",
        "Short",
        "-- synopsis",
        "-- more",
        "Line one  ",
        "Line two",
        "-- more",
        "",
      ].join("\n")
    );
  });

  it("cuts a synopsis longer than Faircamp allows", () => {
    const manifest = artistManifest({
      name: "Alice",
      permalink: "alice",
      shortDescription: "a".repeat(300),
      links: [],
    });
    const synopsis = manifest.split("\n")[4];
    assert.equal(synopsis.length, 256);
    assert.ok(synopsis.endsWith("…"));
  });

  it("puts paid releases behind a paycurtain with their payment info", () => {
    const manifest = multitrackManifest({
      title: "Album",
      permalink: "album",
      released: "2026-01-02",
      artists: ["Alice", "Bob"],
      cover: "cover.jpg",
      visibility: "unlisted",
      downloadAccess: "paycurtain",
      price: "EUR 5+",
      paymentInfo: "Pay [here](https://example.com).",
    });
    assert.match(manifest, /^artists:\n- Alice\n- Bob$/m);
    assert.match(manifest, /^visibility: unlisted$/m);
    assert.match(manifest, /^download_access: paycurtain$/m);
    assert.match(manifest, /^price: EUR 5\+$/m);
    assert.match(
      manifest,
      /^-- payment_info\nPay \[here\]\(https:\/\/example.com\)\.\n-- payment_info$/m
    );
  });

  it("makes free public releases downloadable without a visibility key", () => {
    const manifest = multitrackManifest({
      title: "Album",
      permalink: "album",
      artists: ["Alice"],
      visibility: "public",
      downloadAccess: "free",
    });
    assert.match(manifest, /^download_access: free$/m);
    assert.doesNotMatch(manifest, /visibility/);
    assert.doesNotMatch(manifest, /price/);
  });
});
