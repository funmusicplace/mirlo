import { describe, expect, test } from "vitest";

import { enoEntries, enoFlag, enoList, enoText, parseEno } from "./eno";

describe("parseEno", () => {
  test("reads the artist manifest the Mirlo export writes", () => {
    const document = parseEno(
      [
        "name: Tralala",
        "permalink: tralala",
        "links:",
        "- Bandcamp https://tralala.bandcamp.com",
        "- https://tralala.example",
        "theme.dark:",
        "background_image = ../background.webp",
        "background_alpha = 30",
        "homepage",
        "-- synopsis",
        "Short words",
        "-- synopsis",
        "--- more",
        "First line  ",
        "-- more",
        "Second line",
        "--- more",
        "",
      ].join("\n")
    );

    expect(enoText(document, "name")).toBe("Tralala");
    expect(enoList(document, "links")).toEqual([
      "Bandcamp https://tralala.bandcamp.com",
      "https://tralala.example",
    ]);
    expect(enoEntries(document, "theme.dark")).toEqual({
      background_image: "../background.webp",
      background_alpha: "30",
    });
    expect(enoFlag(document, "homepage")).toBe(true);
    expect(enoText(document, "synopsis")).toBe("Short words");
    expect(enoText(document, "more")).toBe(
      "First line  \n-- more\nSecond line"
    );
  });

  test("keeps colons in values and skips comments", () => {
    const document = parseEno(
      [
        "> a comment",
        "title: Live: at home",
        "artists:",
        "-Someone",
        "-",
        "- Someone else",
        "*.price: EUR 5+",
        "empty:",
      ].join("\r\n")
    );

    expect(enoText(document, "title")).toBe("Live: at home");
    expect(enoList(document, "artists")).toEqual(["Someone", "Someone else"]);
    expect(document.has("-")).toBe(false);
    expect(enoText(document, "*.price")).toBe("EUR 5+");
    expect(document.has("empty")).toBe(false);
    expect(document.has("> a comment")).toBe(false);
  });
});
