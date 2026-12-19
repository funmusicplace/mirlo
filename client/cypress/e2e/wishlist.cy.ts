/// <reference types="cypress" />

const fanEmail = "wishlist-fan@example.com";
const fanPassword = "test1234";
const artistSlug = "wishlist-artist";
const albumSlug = "wishlist-album";
const albumTitle = "Wishlist Album";
const trackTitle = "Wishlist Track";
const merchTitle = "Wishlist Tote Bag";
const merchSlug = "wishlist-tote-bag";

const pastReleaseDate = new Date(
  Date.now() - 30 * 24 * 60 * 60 * 1000
).toISOString();

const visitWishlist = () => {
  cy.visit("/profile/wishlist");
  cy.findByRole("heading", { name: "Your wishlist", timeout: 10000 });
};

describe("wishlist", () => {
  let trackGroupId: number;
  let trackId: number;

  before(() => {
    cy.task("clearTables");

    cy.task<{ user: { id: number } }>("createUser", {
      email: "wishlist-artist@example.com",
      password: "test1234",
      emailConfirmationToken: null,
      name: "Wishlist Artist",
    })
      .then((result) =>
        cy.task<{ id: number }>("createArtist", {
          userId: result.user.id,
          name: "Wishlist Artist",
          urlSlug: artistSlug,
        })
      )
      .then((artist) =>
        cy
          .task("createMerch", {
            artistId: artist.id,
            title: merchTitle,
            minPrice: 1500,
            isPublic: true,
            quantityRemaining: 10,
          })
          .then(() =>
            cy.task<{ id: number }>("createTrackGroup", {
              artistId: artist.id,
              title: albumTitle,
              urlSlug: albumSlug,
              published: true,
              isGettable: true,
              releaseDate: pastReleaseDate,
            })
          )
      )
      .then((tg) => {
        trackGroupId = tg.id;
        return cy.task<{ id: number }>("createTrack", {
          title: trackTitle,
          urlSlug: "wishlist-track",
          trackGroupId,
        });
      })
      .then((track) => {
        trackId = track.id;
        return cy.task("createTrack", {
          title: "Another Track",
          urlSlug: "another-track",
          trackGroupId,
        });
      });

    cy.task("createUser", {
      email: fanEmail,
      password: fanPassword,
      emailConfirmationToken: null,
      name: "Wishlist Fan",
    });
  });

  beforeEach(() => {
    cy.login({ email: fanEmail, password: fanPassword });
  });

  it("adds a release from its page and removes it again", () => {
    cy.intercept("POST", "**/v1/trackGroups/*/wishlist").as("toggle");

    cy.visit(`/${artistSlug}/release/${albumSlug}`);
    cy.findByRole("button", { name: "Add to wishlist", timeout: 10000 })
      .should("be.enabled")
      .click();
    cy.wait("@toggle").its("request.body").should("deep.equal", {
      wishlist: true,
    });

    visitWishlist();
    cy.findByLabelText("Albums").check({ force: true });
    cy.contains(albumTitle, { timeout: 10000 }).should("exist");

    cy.visit(`/${artistSlug}/release/${albumSlug}`);
    cy.findByRole("button", { name: "Remove from wishlist", timeout: 10000 })
      .should("be.enabled")
      .click();
    cy.wait("@toggle");

    visitWishlist();
    cy.contains("There's nothing in your wishlist yet", {
      timeout: 10000,
    }).should("exist");
    cy.contains(albumTitle).should("not.exist");
  });

  it("adds a track from its page and removes it again", () => {
    cy.intercept("POST", "**/v1/tracks/*/favorite").as("toggle");

    cy.visit(`/${artistSlug}/release/${albumSlug}/tracks/${trackId}`);
    cy.findByRole("button", { name: "Wishlist this track", timeout: 10000 })
      .should("be.enabled")
      .click();
    cy.wait("@toggle").its("request.body").should("deep.equal", {
      favorite: true,
    });

    visitWishlist();
    cy.findByLabelText("Tracks").check({ force: true });
    cy.contains(trackTitle, { timeout: 10000 }).should("exist");

    cy.visit(`/${artistSlug}/release/${albumSlug}/tracks/${trackId}`);
    cy.findByRole("button", {
      name: "Remove this track from wishlist",
      timeout: 10000,
    })
      .should("be.enabled")
      .click();
    cy.wait("@toggle");

    visitWishlist();
    cy.contains("There's nothing in your wishlist yet", {
      timeout: 10000,
    }).should("exist");
    cy.contains(trackTitle).should("not.exist");
  });

  it("adds merch from its page and removes it again", () => {
    cy.intercept("POST", "**/v1/merch/*/wishlist").as("toggle");

    cy.visit(`/${artistSlug}/merch/${merchSlug}`);
    cy.findByRole("button", {
      name: "Add this item to your wishlist",
      timeout: 10000,
    })
      .should("be.enabled")
      .click();
    cy.wait("@toggle").its("request.body").should("deep.equal", {
      wishlist: true,
    });

    visitWishlist();
    cy.findByLabelText("Merch").check({ force: true });
    cy.contains(merchTitle, { timeout: 10000 }).should("exist");
    cy.findByLabelText("Albums").check({ force: true });
    cy.contains(merchTitle).should("not.exist");

    cy.visit(`/${artistSlug}/merch/${merchSlug}`);
    cy.findByRole("button", {
      name: "Remove this item from your wishlist",
      timeout: 10000,
    })
      .should("be.enabled")
      .click();
    cy.wait("@toggle");

    visitWishlist();
    cy.contains("There's nothing in your wishlist yet", {
      timeout: 10000,
    }).should("exist");
    cy.contains(merchTitle).should("not.exist");
  });

  it("removes merch from the wishlist page", () => {
    cy.intercept("POST", "**/v1/merch/*/wishlist").as("toggle");

    cy.visit(`/${artistSlug}/merch/${merchSlug}`);
    cy.findByRole("button", {
      name: "Add this item to your wishlist",
      timeout: 10000,
    }).click();
    cy.wait("@toggle");

    visitWishlist();
    cy.findByRole("heading", {
      level: 2,
      name: new RegExp(merchTitle),
      timeout: 10000,
    });
    cy.findByRole("button", {
      name: "Remove this item from your wishlist",
    }).click();
    cy.wait("@toggle").its("request.body").should("deep.equal", {
      wishlist: false,
    });

    visitWishlist();
    cy.contains("There's nothing in your wishlist yet", {
      timeout: 10000,
    }).should("exist");
    cy.contains(merchTitle).should("not.exist");
  });

  it("asks a logged-out visitor to log in before wishlisting merch", () => {
    cy.clearCookies();
    cy.visit(`/${artistSlug}/merch/${merchSlug}`);
    cy.findByRole("button", {
      name: "Add this item to your wishlist",
      timeout: 10000,
    }).click();
    cy.findByRole("dialog", { name: "Log in" }).should("exist");
  });
});
