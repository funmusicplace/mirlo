/// <reference types="cypress" />

const listenerEmail = "listener@example.com";
const password = "test1234";
const listenerSlug = "robin-listens";
const artistName = "Tide Pool";
const year = new Date().getFullYear();

type CreatedUser = { user: { id: number } };
type Row = { id: number };

describe("year grid", () => {
  before(() => {
    cy.task("clearTables");
    cy.task("createClient", { key: "test" });

    cy.task<CreatedUser>("createUser", {
      email: "artist@example.com",
      password,
    }).then((artistUser) => {
      cy.task<Row>("createArtist", {
        userId: artistUser.user.id,
        name: artistName,
        urlSlug: "tide-pool",
      }).then((artist) => {
        cy.task<CreatedUser>("createUser", {
          email: listenerEmail,
          password,
          name: "Robin",
          emailConfirmationToken: null,
          featureFlags: ["yearGrid"],
        }).then((listener) => {
          [
            { title: "Early Album", month: 0 },
            { title: "Late Album", month: 2 },
          ].forEach(({ title, month }) => {
            cy.task<Row>("createTrackGroup", {
              artistId: artist.id,
              title,
              urlSlug: title.toLowerCase().replace(" ", "-"),
            }).then((trackGroup) => {
              cy.task("createUserTrackGroupPurchase", {
                purchaserUserId: listener.user.id,
                trackGroupId: trackGroup.id,
                data: {
                  createdAt: new Date(Date.UTC(year, month, 15)).toISOString(),
                },
              });
            });
          });
        });
      });
    });
  });

  beforeEach(() => {
    cy.login({ email: listenerEmail, password });
  });

  it("sets up a listener profile, then sorts and publishes the grid", () => {
    cy.visit(`/profile/year/${year}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          "nomadState",
          JSON.stringify({ cookieDisclaimerRead: true })
        );
      },
    });

    cy.findByRole("heading", { name: "Create your listener profile" }).should(
      "be.visible"
    );
    cy.findByLabelText("Address").clear().type(listenerSlug);
    cy.findByRole("button", { name: "Next" }).click();

    cy.findByRole("heading", { name: "Add a picture" }).should("be.visible");
    cy.findByRole("button", { name: "Start my year" }).click();

    cy.findByRole("heading", { name: `Your ${year} in music` }).should(
      "be.visible"
    );
    cy.findByRole("button", { name: "Keep everything" }).click();
    cy.findByText("2 of 30 kept").should("be.visible");

    cy.findByRole("button", { name: /2\. Sort/ }).click();
    cy.findByRole("button", { name: "Most recent" }).click();
    cy.findAllByRole("button", { name: /^Move / })
      .first()
      .should("have.attr", "aria-label", "Move Late Album");
    cy.findByRole("button", { name: "First found" }).click();
    cy.findAllByRole("button", { name: /^Move / })
      .first()
      .should("have.attr", "aria-label", "Move Early Album");

    cy.findByRole("button", { name: /3\. Sum it up/ }).click();
    cy.findByRole("button", { name: "Publish" }).click();
    cy.findByRole("link", { name: "See it" }).should("be.visible");
  });

  it("shows the published grid on the public page", () => {
    cy.visit(`/${listenerSlug}/${year}`);

    cy.findByText(`My ${year} in music`).should("be.visible");
    cy.findAllByRole("link", { name: / by Tide Pool$/ }).then((tiles) => {
      expect(tiles.toArray().map((tile) => tile.textContent)).to.eql([
        `Early Album by ${artistName}`,
        `Late Album by ${artistName}`,
      ]);
    });
  });
});
