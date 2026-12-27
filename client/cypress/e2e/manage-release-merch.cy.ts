/// <reference types="cypress" />

const userEmail = "release-merch@example.com";
const userPassword = "test1234";

describe("merch on the release edit page", () => {
  let artistId: number;
  let trackGroupId: number;

  before(() => {
    cy.task("clearTables");

    cy.task("createUser", {
      email: userEmail,
      password: userPassword,
      emailConfirmationToken: null,
      name: "Release Merch Artist",
      currency: "usd",
    })
      .then((user) =>
        cy.task("createArtist", {
          userId: (user as { user: { id: number } }).user.id,
          name: "Release Merch Artist",
          urlSlug: "release-merch-artist",
        })
      )
      .then((artist) => {
        artistId = (artist as { id: number }).id;
        return cy.task("createTrackGroup", {
          artistId,
          title: "Harbour Lights",
          urlSlug: "harbour-lights",
          publishedAt: null,
        });
      })
      .then((trackGroup) => {
        trackGroupId = (trackGroup as { id: number }).id;
        return cy.task("createMerch", {
          artistId,
          title: "Harbour Tote",
          includePurchaseTrackGroupId: trackGroupId,
        });
      })
      .then(() => cy.task("createMerch", { artistId, title: "Unrelated Mug" }));
  });

  beforeEach(() => {
    cy.clearLocalStorage();
    cy.login({ email: userEmail, password: userPassword });
    cy.intercept("GET", "/auth/profile").as("authProfile");
    cy.visit(`/manage/artists/${artistId}/release/${trackGroupId}`);
    cy.wait("@authProfile");
  });

  it("lists only merch that includes this release", () => {
    cy.findByRole("link", { name: "Harbour Tote", timeout: 10000 }).should(
      "have.attr",
      "href"
    );
    cy.contains("Unrelated Mug").should("not.exist");
  });

  it("creates merch linked to the release", () => {
    cy.findByRole("button", {
      name: "Create merch for this release",
      timeout: 10000,
    }).click();
    cy.location("pathname", { timeout: 10000 }).should(
      "match",
      new RegExp(`/manage/artists/${artistId}/merch/[^/]+$`)
    );
    cy.findByDisplayValue("Harbour Lights", { timeout: 10000 }).should("exist");
    cy.contains("Harbour Lights").should("exist");
  });
});
