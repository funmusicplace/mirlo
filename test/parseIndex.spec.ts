import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as cheerio from "cheerio";
import * as dotenv from "dotenv";
import { describe, it, beforeEach, afterEach } from "mocha";
import sinon from "sinon";

dotenv.config();

import { analyzePathAndGenerateHTML } from "../src/parseIndex";
import {
  getTrackGroupWidget,
  getTrackWidget,
} from "../src/parseIndex/widgetUrls";
import {
  __resetAvailableLanguagesForTests,
  refreshAvailableLanguages,
} from "../src/utils/transifexLanguages";

import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
  createTrack,
  createPost,
  createMerch,
  createSiteSettings,
  createTier,
  createFundraiser,
} from "./utils";

describe("analyzePathAndGenerateHTML", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("determineType", () => {
    it("should set og:type to 'music.album' for album releases", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "test-artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "Test Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);
      const ogType = $('meta[property="og:type"]').attr("content");
      assert.equal(ogType, "music.album");
    });

    it("replaces the static document title and describes the page without JavaScript", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "test-artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "Test Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load(
        "<html><head><title>Mirlo</title></head><body><noscript><p>Needs JavaScript</p></noscript></body></html>"
      );
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);
      assert.deepEqual(
        $("title")
          .map((_, el) => $(el).text())
          .get(),
        ["Test Album | Mirlo"]
      );
      assert.equal($("noscript h1").text(), "Test Album");
      assert.match($("noscript p").first().text(), /^An album by test-artist/);
      assert.match(
        $.html(),
        /<noscript><h1>Test Album<\/h1><p>An album by [^<]*<\/p><p>Needs JavaScript<\/p><\/noscript>/
      );
    });

    it("should set og:type to 'music.song' for individual tracks", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "test-artist",
        urlSlug: "test-artist",
      });
      const trackGroup = await createTrackGroup(artist.id, {
        title: "Test Album",
        urlSlug: "test-album",
      });
      const track = await createTrack(trackGroup.id, { title: "Test Track" });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/release/test-album/tracks/${track.id}`,
        $
      );

      const ogType = $('meta[property="og:type"]').attr("content");
      assert.equal(ogType, "music.song");
    });

    it("should set og:type to 'article' for non-music content", async () => {
      const $ = cheerio.load("<html><title></title></html>");
      await analyzePathAndGenerateHTML("/", $);

      const ogType = $('meta[property="og:type"]').attr("content");
      assert.equal(ogType, "article");
    });
  });

  describe("instance fonts", () => {
    it("declares the chosen fonts and preloads the regular text file", async () => {
      const row = await createSiteSettings({ instanceCustomization: {} });
      const font = await prisma.font.create({
        data: {
          name: '</style><script>alert("x")</script>',
          category: "serif",
          files: {
            create: [
              {
                format: "woff2",
                weightMin: 400,
                weightMax: 400,
                style: "normal",
                scripts: ["latin"],
                ascentOverride: 85.5,
                descentOverride: 14.5,
                byteSize: 1000,
              },
              {
                format: "woff2",
                weightMin: 700,
                weightMax: 700,
                style: "italic",
                scripts: ["latin"],
                byteSize: 1000,
              },
            ],
          },
        },
        include: { files: true },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { headingFontId: font.id, bodyFontId: font.id },
      });

      const $ = cheerio.load("<html><head><title></title></head></html>");
      await analyzePathAndGenerateHTML("/", $);

      const faces = $(`style[data-font-id="${font.id}"]`);
      assert.equal(faces.length, 1);
      assert.equal((faces.html()?.match(/@font-face/g) ?? []).length, 2);
      assert.ok(faces.html()?.includes(`font-family: "mi-font-${font.id}"`));
      assert.ok(faces.html()?.includes("font-weight: 700; font-style: italic"));
      assert.equal(
        (
          faces
            .html()
            ?.match(/ascent-override: 85.5%; descent-override: 14.5%/g) ?? []
        ).length,
        1
      );
      assert.ok(!$.html().includes("<script>alert"));
      assert.ok(
        $.html().includes(
          `--mi-instance-font-heading: "mi-font-${font.id}", serif;`
        )
      );
      assert.ok(
        $.html().includes(
          `--mi-instance-font-body: "mi-font-${font.id}", serif;`
        )
      );
      const regular = font.files.find((file) => file.weightMin === 400)!;
      const preload = $('link[rel="preload"][as="font"]');
      assert.equal(preload.length, 1);
      assert.ok(preload.attr("href")?.endsWith(`${regular.id}.woff2`));
      assert.equal(preload.attr("crossorigin"), "");
    });

    it("declares no font when none is chosen", async () => {
      await createSiteSettings({ instanceCustomization: {} });

      const $ = cheerio.load("<html><head><title></title></head></html>");
      await analyzePathAndGenerateHTML("/", $);

      assert.equal($("style[data-font-id]").length, 0);
      assert.ok(!$.html().includes("--mi-instance-font-"));
      assert.equal($('link[rel="preload"][as="font"]').length, 0);
    });
  });

  describe("getTrackGroupWidget", () => {
    it("should generate correct widget URL for track group", () => {
      const mockClient = { applicationUrl: "http://localhost:3000" };
      const result = getTrackGroupWidget(mockClient, 123);
      assert.equal(result, "http://localhost:3000/widget/trackGroup/123");
    });

    it("should work with different track group IDs", () => {
      const mockClient = { applicationUrl: "http://localhost:3000" };
      const result1 = getTrackGroupWidget(mockClient, 1);
      const result2 = getTrackGroupWidget(mockClient, 999);
      assert.equal(result1, "http://localhost:3000/widget/trackGroup/1");
      assert.equal(result2, "http://localhost:3000/widget/trackGroup/999");
    });
  });

  describe("getTrackWidget", () => {
    it("should generate correct widget URL for track", () => {
      const mockClient = { applicationUrl: "http://localhost:3000" };
      const result = getTrackWidget(mockClient, 456);
      assert.equal(result, "http://localhost:3000/widget/track/456");
    });

    it("should work with different track IDs", () => {
      const mockClient = { applicationUrl: "http://localhost:3000" };
      const result1 = getTrackWidget(mockClient, 1);
      const result2 = getTrackWidget(mockClient, 500);
      assert.equal(result1, "http://localhost:3000/widget/track/1");
      assert.equal(result2, "http://localhost:3000/widget/track/500");
    });
  });

  describe("parseIndex route handling", () => {
    it("should handle /releases route with correct title and RSS", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/releases", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Mirlo Releases");

      const rssLink = $('link[type="application/rss+xml"]').attr("href");
      assert(
        rssLink?.includes("trackGroups") && rssLink?.includes("format=rss")
      );
    });

    it("should handle artist profile route with artist name", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Artist");
    });

    it("links back to the profile's http links with rel=me", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
        linksJson: [
          {
            url: "https://mastodon.social/@myartist",
            linkType: "Mastodon",
            linkLabel: "Mastodon",
            name: "Mastodon",
          },
          {
            url: "mailto:me@example.com",
            linkType: "Email",
            linkLabel: "Email",
            name: "Email",
          },
          {
            url: "javascript:alert(1)",
            linkType: "Website",
            linkLabel: "Site",
            name: "Site",
          },
        ],
      });

      for (const path of ["/test-artist", "/test-artist/releases"]) {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);

        assert.deepEqual(
          $('link[rel="me"]')
            .map((_, el) => $(el).attr("href"))
            .get(),
          ["https://mastodon.social/@myartist"]
        );
      }
    });

    it("should not describe or hydrate a disabled artist", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
        enabled: false,
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist", $);

      assert.notEqual(
        $('meta[property="og:title"]').attr("content"),
        "My Artist"
      );
      assert.equal($("script#__MIRLO_ARTIST__").length, 0);
    });

    it("should not describe or hydrate a release whose artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
        enabled: false,
      });
      await createTrackGroup(artist.id, {
        title: "Test Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      assert.notEqual(
        $('meta[property="og:title"]').attr("content"),
        "Test Album"
      );
      assert.equal($("script#__MIRLO_ARTIST__").length, 0);
      assert.equal($("script#__MIRLO_TRACKGROUP__").length, 0);
    });

    it("should not describe or hydrate a draft or scheduled release", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const draft = await createTrackGroup(artist.id, {
        title: "Draft Album",
        urlSlug: "draft-album",
        publishedAt: null,
      });
      const draftTrack = await createTrack(draft.id, { title: "Draft Song" });
      await createTrackGroup(artist.id, {
        title: "Scheduled Album",
        urlSlug: "scheduled-album",
        publishedAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      for (const [path, title] of [
        ["/test-artist/release/draft-album", "Draft Album"],
        ["/test-artist/release/scheduled-album", "Scheduled Album"],
        [`/widget/trackGroup/${draft.id}`, "Draft Album"],
        [`/widget/track/${draftTrack.id}`, "Draft Song"],
      ]) {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);

        assert.notEqual($('meta[property="og:title"]').attr("content"), title);
        assert.equal($("script#__MIRLO_TRACKGROUP__").length, 0, path);
        assert.equal($("script#__MIRLO_TRACK__").length, 0, path);
        assert.ok(!$.html().includes(title), path);
      }
    });

    it("should not describe a draft post or private merch", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createPost(artist.id, {
        title: "Draft Post",
        urlSlug: "draft-post",
        isDraft: true,
      });
      await createPost(artist.id, {
        title: "Scheduled Post",
        urlSlug: "scheduled-post",
        isDraft: false,
        publishedAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      await createMerch(artist.id, {
        title: "Secret Shirt",
        urlSlug: "secret-shirt",
        isPublic: false,
      });

      for (const [path, title] of [
        ["/test-artist/posts/draft-post", "Draft Post"],
        ["/test-artist/posts/scheduled-post", "Scheduled Post"],
        ["/test-artist/merch/secret-shirt", "Secret Shirt"],
      ]) {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);

        assert.ok(!$.html().includes(title), path);
      }
    });

    it("should handle artist/releases route with correct title", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/releases", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("My Artist"));
      assert(ogTitle?.includes("releases"));
    });

    it("describes a published year grid with its headline and description", async () => {
      const { user } = await createUser({ email: "fan@example.com" });
      const listener = await createProfile(user.id, {
        name: "Fan",
        urlSlug: "fan",
        type: "LISTENER",
      });
      const grid = await prisma.yearGrid.create({
        data: {
          profileId: listener.id,
          year: 2026,
          headline: "Tapes and tides",
          publishedAt: new Date(),
        },
      });

      const tags = async (path: string) => {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);
        return {
          title: $('meta[property="og:title"]').attr("content"),
          description: $('meta[property="og:description"]').attr("content"),
          url: $('meta[property="og:url"]').attr("content"),
          image: $('meta[property="og:image"]').attr("content"),
          card: $('meta[name="twitter:card"]').attr("content"),
        };
      };

      const published = await tags("/fan/2026");
      assert.equal(published.title, "Tapes and tides");
      assert.ok(published.description?.startsWith("Fan's 2026 in music on "));
      assert.ok(published.url?.endsWith("/fan/2026"));
      assert.equal((await tags("/Fan/2026")).title, "Tapes and tides");

      await prisma.yearGrid.update({
        where: { id: grid.id },
        data: { headline: null, description: "Mostly tapes, honestly" },
      });
      const plain = await tags("/fan/2026");
      assert.equal(plain.title, "My 2026 in music");
      assert.equal(plain.description, "Mostly tapes, honestly");
      assert.equal(plain.card, "summary");

      const ogImage = await prisma.image.create({
        data: { url: ["og.png"], dimensions: "og", profileId: listener.id },
      });
      await prisma.yearGrid.update({
        where: { id: grid.id },
        data: { ogImageId: ogImage.id },
      });
      const withImage = await tags("/fan/2026");
      assert.ok(withImage.image?.endsWith("/og.png"));
      assert.equal(withImage.card, "summary_large_image");

      const { title: instanceTitle } = await tags("/");
      assert.ok(instanceTitle);
      assert.equal((await tags("/fan/2025")).title, instanceTitle);
      await prisma.yearGrid.update({
        where: { id: grid.id },
        data: { publishedAt: null },
      });
      assert.equal((await tags("/fan/2026")).title, instanceTitle);
    });

    it("should handle artist/posts route listing all posts", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("My Artist"));

      const rssLink = $('link[type="application/rss+xml"]').attr("href");
      assert(rssLink?.includes("feed"));
    });

    it("should handle artist/posts/{slug} route with post slug lookup", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createPost(artist.id, {
        title: "My Post Title",
        urlSlug: "my-post-slug",
        isDraft: false,
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts/my-post-slug", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Post Title");
    });

    it("should handle artist/merch route listing merch", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/merch", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("merch"));
      assert(ogTitle?.includes("My Artist"));
    });

    it("should handle artist/merch/{slug} route with merch title and image", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const merch = await createMerch(artist.id, {
        title: "Cool T-Shirt",
        isPublic: true,
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/merch/${merch.urlSlug}`,
        $
      );

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Cool T-Shirt");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should handle artist/support route", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/support", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("My Artist"));
      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("Support My Artist"));
    });

    it("renders the profile metadata on the support route of a listener profile", async () => {
      const { user } = await createUser({ email: "listener@example.com" });
      await createProfile(user.id, {
        name: "My Listener",
        urlSlug: "test-listener",
        type: "LISTENER",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-listener/support", $);

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(!ogDesc?.includes("Support My Listener"));
      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("My Listener"));
    });

    it("should handle artist/support/{slug} route with tier name, description and image", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const tier = await createTier(artist.id, {
        name: "Gold Tier",
        minAmount: 500,
      });
      const image = await prisma.image.create({
        data: { url: [], dimensions: "banner" },
      });
      await prisma.image.update({
        where: { id: image.id },
        data: {
          url: [2500, 1250, 1200, 1024, 625].map(
            (width) => `${image.id}-x${width}`
          ),
        },
      });
      await prisma.profileSubscriptionTier.update({
        where: { id: tier.id },
        data: {
          urlSlug: "gold-tier",
          description: "Early access to everything",
          images: { create: { imageId: image.id } },
        },
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/support/Gold-Tier", $);

      assert.equal($('meta[property="og:title"]').attr("content"), "Gold Tier");
      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("Support My Artist"));
      assert(ogDesc?.includes("Early access to everything"));
      assert(
        $('link[rel="canonical"]')
          .attr("href")
          ?.endsWith("/test-artist/support/gold-tier")
      );
      assert(
        $('meta[property="og:image"]')
          .attr("content")
          ?.includes(`${image.id}-x1200`)
      );
      const schema = JSON.parse(
        $('script[type="application/ld+json"]').html()!
      );
      assert.equal(schema.headline, "Gold Tier");
      assert.equal(schema.author.name, "My Artist");

      const script = $("#__MIRLO_ARTIST__");
      assert.equal(script.attr("data-object-id"), "test-artist");
      const data = JSON.parse(script.html()!);
      assert.equal(data.artist.subscriptionTiers[0].urlSlug, "gold-tier");
    });

    it("should handle artist/support/{id} route by tier id", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const tier = await createTier(artist.id, {
        name: "Silver Tier",
        minAmount: 300,
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML(`/test-artist/support/${tier.id}`, $);

      assert.equal(
        $('meta[property="og:title"]').attr("content"),
        "Silver Tier"
      );
      assert(
        $('link[rel="canonical"]')
          .attr("href")
          ?.endsWith(`/test-artist/support/${tier.id}`)
      );
    });

    it("should fall back to the support page tags for an unknown tier", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/support/nope", $);

      assert.equal($('meta[property="og:title"]').attr("content"), "My Artist");
      assert.equal(
        $('meta[property="og:description"]').attr("content"),
        "Support My Artist on Mirlo"
      );
      assert(
        $('link[rel="canonical"]')
          .attr("href")
          ?.endsWith("/test-artist/support")
      );
      assert.equal($("#__MIRLO_ARTIST__").length, 1);
    });

    it("should handle artist/fundraiser/{slug} route with name, text summary and cover image", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const image = await prisma.image.create({
        data: { url: [], dimensions: "gallery" },
      });
      await prisma.image.update({
        where: { id: image.id },
        data: {
          url: [1920, 1280, 960, 600, 120].map(
            (width) => `${image.id}-x${width}`
          ),
        },
      });
      const fundraiser = await createFundraiser(artist.id, {
        name: "Press it on vinyl",
        urlSlug: "vinyl",
        isPublic: true,
        description:
          "<p>Help us press <strong>blue</strong> vinyl &amp; tapes.</p><p>Records ship in spring.</p>",
        images: { create: { imageId: image.id, position: 0 } },
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/fundraiser/Vinyl", $);

      assert.equal(
        $('meta[property="og:title"]').attr("content"),
        "Press it on vinyl"
      );
      assert.equal(
        $('meta[property="og:description"]').attr("content"),
        "Help us press blue vinyl & tapes. Records ship in spring."
      );
      assert(
        $('link[rel="canonical"]')
          .attr("href")
          ?.endsWith("/test-artist/fundraiser/vinyl")
      );
      assert(
        $('meta[property="og:image"]')
          .attr("content")
          ?.includes(`${image.id}-x1280`)
      );
      const schema = JSON.parse(
        $('script[type="application/ld+json"]').html()!
      );
      assert.equal(schema.headline, "Press it on vinyl");
      assert.equal(schema.author.name, "My Artist");

      const $byId = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/fundraiser/${fundraiser.id}`,
        $byId
      );
      assert.equal(
        $byId('meta[property="og:title"]').attr("content"),
        "Press it on vinyl"
      );
    });

    it("should describe a fundraiser without text, and not describe a private one", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createFundraiser(artist.id, {
        name: "A van",
        urlSlug: "a-van",
        isPublic: true,
      });
      await createFundraiser(artist.id, {
        name: "Secret plans",
        urlSlug: "secret",
        isPublic: false,
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/fundraiser/a-van", $);
      assert.equal(
        $('meta[property="og:description"]').attr("content"),
        "A fundraiser by My Artist on Mirlo"
      );

      const $private = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML(
        "/test-artist/fundraiser/secret",
        $private
      );
      assert.equal(
        $private('meta[property="og:title"]').attr("content"),
        "My Artist"
      );
      assert(!$private.html().includes("Secret plans"));
    });

    it("should handle artist/release/{slug} route with album title", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Album");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should handle artist/release/{slug}/tracks/{id} route with track details", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const trackGroup = await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });
      const track = await createTrack(trackGroup.id, { title: "Cool Song" });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/release/test-album/tracks/${track.id}`,
        $
      );

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Cool Song");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should use a track's own image on its page and widget, else the cover", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const artwork = async () => {
        const image = await prisma.image.create({
          data: { url: [], dimensions: "artwork" },
        });
        return prisma.image.update({
          where: { id: image.id },
          data: {
            url: [1200, 960, 600, 300, 120].map(
              (width) => `${image.id}-x${width}`
            ),
          },
        });
      };
      const cover = await artwork();
      const trackImage = await artwork();
      const trackGroup = await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
        cover: { connect: { id: cover.id } },
      });
      const withImage = await createTrack(trackGroup.id, { title: "Own Art" });
      await prisma.track.update({
        where: { id: withImage.id },
        data: { imageId: trackImage.id },
      });
      const withoutImage = await createTrack(trackGroup.id, {
        title: "Cover Art",
      });

      const page = async (path: string) => {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);
        return $;
      };

      const $own = await page(
        `/test-artist/release/test-album/tracks/${withImage.id}`
      );
      assert(
        $own('meta[property="og:image"]')
          .attr("content")
          ?.includes(trackImage.id)
      );
      const schema = JSON.parse(
        $own('script[type="application/ld+json"]').html()!
      );
      assert(schema.image.includes(trackImage.id));
      const hydrated = JSON.parse($own("#__MIRLO_TRACKGROUP__").html()!);
      const hydratedTrack = hydrated.trackGroup.tracks.find(
        (t: { id: number }) => t.id === withImage.id
      );
      assert(hydratedTrack.image.sizes[600].includes(trackImage.id));

      const $cover = await page(
        `/test-artist/release/test-album/tracks/${withoutImage.id}`
      );
      assert(
        $cover('meta[property="og:image"]').attr("content")?.includes(cover.id)
      );

      const $widget = await page(`/widget/track/${withImage.id}`);
      const widgetTrack = JSON.parse($widget("#__MIRLO_TRACK__").html()!);
      assert(widgetTrack.track.image.sizes[600].includes(trackImage.id));
    });

    it("should handle /login route", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/login", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Log in to Mirlo");
    });

    it("should handle /signup route", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/signup", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Sign up to Mirlo");
    });

    it("should handle /widget route without metadata", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/widget/trackGroup/123", $);
      assert($);
      // Widget routes don't add custom metadata
    });

    it("should handle unknown routes with default Mirlo tags", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/unknown/route", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Mirlo");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert.equal(ogDesc, "Buy and sell music directly from musicians.");
    });

    it("keeps the default favicon when the instance has no logo", async () => {
      const $ = cheerio.load(
        '<html><head><link rel="icon" href="/favicon.ico" /></head></html>'
      );
      await analyzePathAndGenerateHTML("/", $);

      assert.deepEqual(
        $('link[rel="icon"]')
          .map((_, el) => $(el).attr("href"))
          .get(),
        ["/favicon.ico"]
      );
    });

    it("uses the mobile logo, else the main logo, as the favicon", async () => {
      const row = await createSiteSettings();
      const createLogo = (extension: string) =>
        prisma.instanceLogo.create({
          data: {
            mimeType: extension === "svg" ? "image/svg+xml" : "image/png",
            extension,
            width: 100,
            height: 100,
          },
        });
      const logo = await createLogo("svg");
      const mobileLogo = await createLogo("png");
      await prisma.settings.update({
        where: { id: row.id },
        data: { logoId: logo.id },
      });
      const html =
        '<html><head><link rel="icon" href="/favicon.ico" /><link rel="apple-touch-icon" href="/apple-touch-icon.png" /></head></html>';

      let $ = cheerio.load(html);
      await analyzePathAndGenerateHTML("/", $);
      let hrefs = $('link[rel="icon"]')
        .map((_, el) => $(el).attr("href"))
        .get();
      assert.equal(hrefs.length, 1);
      assert.match(hrefs[0], new RegExp(`${logo.id}\\.svg$`));
      assert.equal($('link[rel="apple-touch-icon"]').length, 0);

      await prisma.settings.update({
        where: { id: row.id },
        data: { mobileLogoId: mobileLogo.id },
      });
      $ = cheerio.load(html);
      await analyzePathAndGenerateHTML("/", $);
      hrefs = $('link[rel="icon"]')
        .map((_, el) => $(el).attr("href"))
        .get();
      assert.equal(hrefs.length, 1);
      assert.match(hrefs[0], new RegExp(`${mobileLogo.id}\\.png$`));
    });

    it("prefers the favicon over the logos", async () => {
      const row = await createSiteSettings();
      const createLogo = () =>
        prisma.instanceLogo.create({
          data: {
            mimeType: "image/png",
            extension: "png",
            width: 32,
            height: 32,
          },
        });
      const [logo, mobileLogo, favicon] = [
        await createLogo(),
        await createLogo(),
        await createLogo(),
      ];
      await prisma.settings.update({
        where: { id: row.id },
        data: {
          logoId: logo.id,
          mobileLogoId: mobileLogo.id,
          faviconId: favicon.id,
        },
      });

      const $ = cheerio.load(
        '<html><head><link rel="icon" href="/favicon.ico" /></head></html>'
      );
      await analyzePathAndGenerateHTML("/", $);
      const hrefs = $('link[rel="icon"]')
        .map((_, el) => $(el).attr("href"))
        .get();
      assert.equal(hrefs.length, 1);
      assert.match(hrefs[0], new RegExp(`${favicon.id}\\.png$`));
    });

    it("previews pages without their own image with the splash image, else a PNG logo", async () => {
      const row = await createSiteSettings();
      const ogImage = async (path: string) => {
        const $ = cheerio.load("<html><head></head></html>");
        await analyzePathAndGenerateHTML(path, $);
        return $('meta[property="og:image"]').attr("content") ?? "";
      };

      assert.match(await ogImage("/"), /\/default-meta-image\.webp$/);

      const svgLogo = await prisma.instanceLogo.create({
        data: {
          mimeType: "image/svg+xml",
          extension: "svg",
          width: 100,
          height: 100,
        },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { logoId: svgLogo.id },
      });
      assert.match(await ogImage("/"), /\/default-meta-image\.webp$/);

      const pngLogo = await prisma.instanceLogo.create({
        data: {
          mimeType: "image/png",
          extension: "png",
          width: 100,
          height: 100,
        },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { logoId: pngLogo.id },
      });
      assert.match(await ogImage("/"), new RegExp(`${pngLogo.id}\\.png$`));

      const splash = await prisma.image.create({
        data: { url: [], dimensions: "splash" },
      });
      await prisma.image.update({
        where: { id: splash.id },
        data: {
          url: [1920, 1280, 750].map((width) => `${splash.id}-x${width}`),
        },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { splashImageId: splash.id },
      });
      for (const path of ["/", "/login", "/releases"]) {
        assert(
          (await ogImage(path)).includes(`${splash.id}-x1280`),
          `${path} should preview with the splash image`
        );
      }
    });
  });

  describe("percent-encoded paths", () => {
    it("should handle percent-encoded non-ASCII slugs in the path", async () => {
      // Express's req.path keeps percent-encoding, so an artist slug like
      // "rauðvik" arrives as "rau%C3%B0vik" and must be decoded before the
      // urlSlug lookup
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "rauðvik",
        urlSlug: "rauðvik",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/rau%C3%B0vik/release/test-album", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Album");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("rauðvik"));
    });

    it("should not crash on malformed percent-encoding in the path", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/%zz/release/test-album", $);

      // Malformed segments fall back to their raw value; no artist matches,
      // so no album metadata is set — the important part is that decoding
      // didn't throw
      assert($);
    });
  });

  describe("route handling", () => {
    it("should handle artist/posts route listing all posts", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("My Artist"));

      const rssLink = $('link[type="application/rss+xml"]').attr("href");
      assert(rssLink?.includes("feed"));
    });

    it("should handle artist/posts/{slug} route with post slug lookup", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createPost(artist.id, {
        title: "My Post Title",
        urlSlug: "my-post-slug",
        isDraft: false,
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts/my-post-slug", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Post Title");
    });

    it("should handle artist/merch route listing merch", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/merch", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert(ogTitle?.includes("merch"));
      assert(ogTitle?.includes("My Artist"));
    });

    it("should handle artist/merch/{slug} route with merch title and image", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const merch = await createMerch(artist.id, {
        title: "Cool T-Shirt",
        isPublic: true,
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/merch/${merch.urlSlug}`,
        $
      );

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Cool T-Shirt");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should handle artist/release/{slug} route with album title and release date", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "My Album");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should handle artist/release/{slug}/tracks/{id} route with track details", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const trackGroup = await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });
      const track = await createTrack(trackGroup.id, { title: "Cool Song" });

      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/release/test-album/tracks/${track.id}`,
        $
      );
      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Cool Song");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert(ogDesc?.includes("My Artist"));
    });

    it("should handle /login route", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/login", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Log in to Mirlo");
    });

    it("should handle /signup route", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/signup", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Sign up to Mirlo");
    });

    it("should handle /widget route without metadata", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/widget/trackGroup/123", $);
      // Widget routes don't add custom metadata
    });

    it("should handle unknown routes with default Mirlo tags", async () => {
      const $ = cheerio.load("<html></html>");
      await analyzePathAndGenerateHTML("/unknown/route", $);

      const ogTitle = $('meta[property="og:title"]').attr("content");
      assert.equal(ogTitle, "Mirlo");

      const ogDesc = $('meta[property="og:description"]').attr("content");
      assert.equal(ogDesc, "Buy and sell music directly from musicians.");
    });
  });

  describe("instance colors from site settings", () => {
    it("should inject instance colors from site settings as CSS variables", async () => {
      await createSiteSettings({
        instanceColors: {
          button: "#ff0000",
          buttonText: "#00ff00",
          background: "#0000ff",
          text: "#ffff00",
        },
      });

      const $ = cheerio.load("<html><title></title></html>");
      await analyzePathAndGenerateHTML("/", $);

      const styleTag = $("style").first().html();
      assert(styleTag?.includes("--mi-instance-button-color"));
      assert(styleTag?.includes("--mi-instance-button-text-color"));
      assert(styleTag?.includes("--mi-instance-background-color"));
      assert(styleTag?.includes("--mi-instance-text-color"));
    });

    it("should use default colors when site settings are not configured", async () => {
      // Ensure no custom settings exist
      await clearTables();

      const $ = cheerio.load("<html><title></title></html>");
      await analyzePathAndGenerateHTML("/", $);

      const styleTag = $("style").first().html();
      assert(styleTag?.includes("#be3455")); // default primary
      assert(styleTag?.includes("#ffffff")); // default secondary and background
      assert(styleTag?.includes("#000000")); // default foreground
    });

    it("should apply partial instance colors from settings", async () => {
      await createSiteSettings({
        instanceColors: {
          button: "#123456",
        },
      });

      const $ = cheerio.load("<html><title></title></html>");
      await analyzePathAndGenerateHTML("/", $);

      const styleTag = $("style").first().html();
      assert(styleTag?.includes("--mi-instance-button-color"));
      // Other colors should use defaults or what's in settings
      assert(styleTag?.includes("--mi-instance-button-text-color"));
    });
  });

  describe("hydration script injection", () => {
    it("should inject __MIRLO_ARTIST__ script on artist profile page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist", $);

      const script = $("#__MIRLO_ARTIST__");
      assert(script.length === 1, "expected __MIRLO_ARTIST__ script to exist");
      assert.equal(script.attr("type"), "application/json");
      assert.equal(script.attr("data-object-id"), "test-artist");
      assert(
        script.attr("data-injected-at"),
        "expected data-injected-at attribute"
      );

      const data = JSON.parse(script.html()!);
      assert(data.artist, "expected artist key in payload");
      assert.equal(data.artist.urlSlug, "test-artist");
      assert.equal(data.artist.name, "My Artist");
    });

    it("should not inject post content into __MIRLO_ARTIST__", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createPost(artist.id, {
        title: "First",
        content: "<p>first post body</p>",
        isDraft: false,
      });
      await createPost(artist.id, {
        title: "Second",
        content: "<p>second post body</p>",
        isDraft: false,
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist", $);

      const data = JSON.parse($("#__MIRLO_ARTIST__").html()!);
      assert.equal(data.artist.posts.length, 1);
      assert(!$.html().includes("post body"));
    });

    it("should inject __MIRLO_TRACKGROUP__ script on album page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      const script = $("#__MIRLO_TRACKGROUP__");
      assert(
        script.length === 1,
        "expected __MIRLO_TRACKGROUP__ script to exist"
      );
      assert.equal(script.attr("type"), "application/json");
      assert.equal(script.attr("data-object-id"), "test-album");
      assert(
        script.attr("data-injected-at"),
        "expected data-injected-at attribute"
      );

      const data = JSON.parse(script.html()!);
      assert(data.trackGroup, "expected trackGroup key in payload");
      assert.equal(data.trackGroup.urlSlug, "test-album");
      assert.equal(data.trackGroup.title, "My Album");
    });

    it("should inject __MIRLO_ARTIST__ alongside __MIRLO_TRACKGROUP__ on album page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      assert(
        $("#__MIRLO_ARTIST__").length === 1,
        "expected __MIRLO_ARTIST__ script to exist"
      );
      assert(
        $("#__MIRLO_TRACKGROUP__").length === 1,
        "expected __MIRLO_TRACKGROUP__ script to exist"
      );
    });

    it("should inject a partial __MIRLO_ARTIST__ without releases on album page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/release/test-album", $);

      const data = JSON.parse($("#__MIRLO_ARTIST__").html()!);
      assert.equal(data.partial, true);
      assert.equal(data.artist.name, "My Artist");
      assert.deepEqual(data.artist.trackGroups, []);
    });

    it("should inject the full __MIRLO_ARTIST__ on artist profile page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist", $);

      const data = JSON.parse($("#__MIRLO_ARTIST__").html()!);
      assert.equal(data.partial, undefined);
      assert.equal(data.artist.trackGroups.length, 1);
    });

    it("should inject __MIRLO_TRACK__ script on track page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      const trackGroup = await createTrackGroup(artist.id, {
        title: "My Album",
        urlSlug: "test-album",
      });
      const track = await createTrack(trackGroup.id, { title: "Cool Song" });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML(
        `/test-artist/release/test-album/tracks/${track.id}`,
        $
      );

      const script = $("#__MIRLO_TRACK__");
      assert(script.length === 1, "expected __MIRLO_TRACK__ script to exist");
      assert.equal(script.attr("type"), "application/json");
      assert.equal(script.attr("data-object-id"), String(track.id));
      assert(
        script.attr("data-injected-at"),
        "expected data-injected-at attribute"
      );

      const data = JSON.parse(script.html()!);
      assert(data.track, "expected track key in payload");
      assert.equal(data.track.title, "Cool Song");
    });

    it("should inject __MIRLO_POST__ script on published post page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      const artist = await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });
      await createPost(artist.id, {
        title: "My Post",
        urlSlug: "my-post",
        isDraft: false,
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts/my-post", $);

      const script = $("#__MIRLO_POST__");
      assert(script.length === 1, "expected __MIRLO_POST__ script to exist");
      assert.equal(script.attr("type"), "application/json");
      assert.equal(script.attr("data-object-id"), "my-post");
      assert(
        script.attr("data-injected-at"),
        "expected data-injected-at attribute"
      );

      const data = JSON.parse(script.html()!);
      assert(data.post, "expected post key in payload");
      assert.equal(data.post.title, "My Post");
    });

    it("should not inject __MIRLO_POST__ on artist posts index page", async () => {
      const { user } = await createUser({ email: "artist@example.com" });
      await createProfile(user.id, {
        name: "My Artist",
        urlSlug: "test-artist",
      });

      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/test-artist/posts", $);

      assert(
        $("#__MIRLO_POST__").length === 0,
        "expected no __MIRLO_POST__ script on posts index"
      );
    });

    it("should not inject any hydration scripts on the home page", async () => {
      const $ = cheerio.load("<html><head></head></html>");
      await analyzePathAndGenerateHTML("/", $);

      assert(
        $("#__MIRLO_ARTIST__").length === 0,
        "unexpected __MIRLO_ARTIST__ on home"
      );
      assert(
        $("#__MIRLO_TRACKGROUP__").length === 0,
        "unexpected __MIRLO_TRACKGROUP__ on home"
      );
      assert(
        $("#__MIRLO_TRACK__").length === 0,
        "unexpected __MIRLO_TRACK__ on home"
      );
      assert(
        $("#__MIRLO_POST__").length === 0,
        "unexpected __MIRLO_POST__ on home"
      );
    });
  });
});

const readInjectedInstance = ($: cheerio.CheerioAPI) =>
  JSON.parse($("#__MIRLO_INSTANCE__").text());

describe("analyzePathAndGenerateHTML instance name", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("falls back to Mirlo when no instance title is set", async () => {
    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);

    assert.equal($('meta[property="og:title"]').attr("content"), "Mirlo");
    assert.equal($('meta[property="og:site_name"]').attr("content"), "Mirlo");
    assert.equal($("title").text(), "Mirlo");
    assert.equal(readInjectedInstance($).name, "Mirlo");
  });

  it("uses the instance title from settings in tags and hydration", async () => {
    await createSiteSettings({
      instanceCustomization: { title: "Nightjar" },
    });

    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);

    assert.equal($('meta[property="og:title"]').attr("content"), "Nightjar");
    assert.equal(
      $('meta[property="og:site_name"]').attr("content"),
      "Nightjar"
    );
    assert.equal($("title").text(), "Nightjar");
    assert.equal(readInjectedInstance($).name, "Nightjar");
  });

  it("uses the instance title on the auth and releases pages", async () => {
    await createSiteSettings({
      instanceCustomization: { title: "Nightjar" },
    });

    const $login = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/login", $login);
    assert.equal(
      $login('meta[property="og:title"]').attr("content"),
      "Log in to Nightjar"
    );

    const $releases = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/releases", $releases);
    assert.equal(
      $releases('meta[property="og:title"]').attr("content"),
      "Nightjar Releases"
    );
  });

  it("treats a blank instance title as unset", async () => {
    await createSiteSettings({ instanceCustomization: { title: "   " } });

    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);

    assert.equal(readInjectedInstance($).name, "Mirlo");
  });
});

describe("analyzePathAndGenerateHTML available languages", () => {
  const originalToken = process.env.TRANSIFEX_API_TOKEN;

  afterEach(() => {
    sinon.restore();
    process.env.TRANSIFEX_API_TOKEN = originalToken;
    __resetAvailableLanguagesForTests();
  });

  it("injects null languages when nothing is cached", async () => {
    __resetAvailableLanguagesForTests();
    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);
    assert.equal(readInjectedInstance($).languages, null);
  });

  it("injects the cached Transifex language list", async () => {
    process.env.TRANSIFEX_API_TOKEN = "secret";
    sinon.stub(globalThis, "fetch").resolves(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "o:mirlo:p:mirlo:r:r1:l:uk",
              attributes: { translated_strings: 9, total_strings: 10 },
              relationships: { language: { data: { id: "l:uk" } } },
            },
          ],
        })
      )
    );
    await refreshAvailableLanguages();

    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);
    assert.equal($("#__MIRLO_INSTANCE__").attr("type"), "application/json");
    assert.deepEqual(readInjectedInstance($).languages, [
      { short: "en", name: "English" },
      { short: "uk", name: "Українська" },
    ]);
  });
});

describe("analyzePathAndGenerateHTML instance settings", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("injects the defaults when nothing is customised", async () => {
    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);

    const injected = readInjectedInstance($);
    assert.equal(injected.name, "Mirlo");
    assert.deepEqual(injected.colors, {
      button: "#be3455",
      buttonText: "#ffffff",
      background: "#ffffff",
      text: "#000000",
    });
    assert.equal(injected.showHeroOnHome, true);
    assert.equal(injected.isClosedToPublicArtistSignup, false);
    assert.deepEqual(injected.trustLevelNames, [
      "New",
      "Verified",
      "Regular",
      "Trusted",
    ]);
    assert.match($("style").text(), /--mi-instance-button-color: #be3455;/);
  });

  it("injects the customised settings and never the secrets", async () => {
    await createSiteSettings({
      instanceCustomization: {
        title: "Nightjar",
        showHeroOnHome: false,
        colors: { button: "#123456" },
      },
      stripe: { key: "sk_live_secret" },
    });

    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/", $);

    const injected = readInjectedInstance($);
    assert.equal(injected.name, "Nightjar");
    assert.equal(injected.showHeroOnHome, false);
    assert.equal(injected.colors.button, "#123456");
    assert.equal(injected.colors.text, "#000000");
    assert.equal(injected.stripe, undefined);
    assert.ok(!$("#__MIRLO_INSTANCE__").text().includes("sk_live_secret"));
    assert.match($("style").text(), /--mi-instance-button-color: #123456;/);
    assert.match($("style").text(), /--mi-instance-show-hero-on-home: none;/);
  });

  it("escapes artist-controlled text in the head", async () => {
    const name = `Evil" /><script>alert(1)</script>`;
    const bio = `</script><script>alert(2)</script>`;
    const { user } = await createUser({ email: "artist@example.com" });
    const artist = await createProfile(user.id, {
      name,
      urlSlug: "test-artist",
    });
    await prisma.profile.update({ where: { id: artist.id }, data: { bio } });

    const $ = cheerio.load("<html><head><title></title></head></html>");
    await analyzePathAndGenerateHTML("/test-artist", $);

    assert.equal($("script:not([type])").length, 0);
    assert.equal($('meta[property="og:title"]').attr("content"), name);
    assert.equal($('meta[property="og:description"]').attr("content"), bio);
    const schema = JSON.parse($('script[type="application/ld+json"]').html()!);
    assert.equal(schema.name, name);
    assert.equal(schema.description, bio);
  });

  it("escapes the post slug in the hydration script", async () => {
    const urlSlug = `x"></script><img src=x onerror=alert(1)><script x="`;
    const { user } = await createUser({ email: "artist@example.com" });
    const artist = await createProfile(user.id, {
      name: "My Artist",
      urlSlug: "test-artist",
    });
    await createPost(artist.id, { title: "My Post", urlSlug, isDraft: false });

    const $ = cheerio.load("<html><head></head></html>");
    await analyzePathAndGenerateHTML(
      `/test-artist/posts/${encodeURIComponent(urlSlug)}`,
      $
    );

    assert.equal($("img").length, 0);
    assert.equal($("#__MIRLO_POST__").attr("data-object-id"), urlSlug);
  });
});
