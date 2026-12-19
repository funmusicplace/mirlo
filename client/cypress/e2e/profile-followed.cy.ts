const followerEmail = "follower@example.com";
const password = "test1234";
const followArtistName = "Follow Me Band";
const subscribeArtistName = "Subscribe Me Band";
const paidTierName = "Gold tier";

describe("/profile/followed", () => {
  beforeEach(() => {
    cy.task("clearTables");
    cy.task("createClient", { key: "test" });

    cy.task("createUser", {
      email: followerEmail,
      password,
      emailConfirmationToken: null,
    }).then((result: any) => {
      const followerId = result.user.id;

      cy.task("createUser", { email: "artista@example.com", password }).then(
        (a: any) => {
          cy.task("createArtist", {
            userId: a.user.id,
            name: followArtistName,
          }).then((artist: any) => {
            cy.task("createTier", {
              artistId: artist.id,
              name: "Default",
              isDefaultTier: true,
            }).then((tier: any) => {
              cy.task("createSubscription", {
                userId: followerId,
                tierId: tier.id,
                amount: 0,
              });
            });
          });
        }
      );

      cy.task("createUser", { email: "artistb@example.com", password }).then(
        (b: any) => {
          cy.task("createArtist", {
            userId: b.user.id,
            name: subscribeArtistName,
          }).then((artist: any) => {
            cy.task("createTier", {
              artistId: artist.id,
              name: paidTierName,
              minAmount: 500,
              isDefaultTier: false,
            }).then((tier: any) => {
              cy.task("createSubscription", {
                userId: followerId,
                tierId: tier.id,
                amount: 500,
              });
            });
          });
        }
      );
    });
  });

  it("redirects /profile to /profile/followed when logged in", () => {
    cy.login({ email: followerEmail, password });
    cy.visit("/profile");
    cy.location("pathname").should("eq", "/profile/followed");
  });

  it("shows both followed and subscribed artists by default", () => {
    cy.login({ email: followerEmail, password });
    cy.visit("/profile/followed");

    cy.findByRole("heading", { level: 1, name: "Profiles you follow" }).should(
      "be.visible"
    );
    cy.findByText(followArtistName).should("be.visible");
    cy.findByText(subscribeArtistName).should("be.visible");
    cy.findByText(paidTierName).should("be.visible");
  });

  it("filters to subscriptions only when Subscriptions is selected", () => {
    cy.login({ email: followerEmail, password });
    cy.visit("/profile/followed");

    // The radio input is visually hidden (sr-only) behind its pill label
    cy.findByRole("radio", { name: "Subscriptions" }).check({ force: true });

    cy.findByText(subscribeArtistName).should("be.visible");
    cy.findByText(paidTierName).should("be.visible");
    cy.findByText(followArtistName).should("not.exist");
  });

  it("filters to follows only when Following is selected", () => {
    cy.login({ email: followerEmail, password });
    cy.visit("/profile/followed");

    // The radio input is visually hidden (sr-only) behind its pill label
    cy.findByRole("radio", { name: "Following" }).check({ force: true });

    cy.findByText(followArtistName).should("be.visible");
    cy.findByText(subscribeArtistName).should("not.exist");
    cy.findByText(paidTierName).should("not.exist");
  });
});
