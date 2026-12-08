import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";
import EmailConfirmation from "pages/email-confirmation/Index";
import Signup from "pages/signup/Index";
import { Outlet } from "react-router-dom";
import { reactRouterParameters } from "storybook-addon-remix-react-router";

import { authAs } from "../../showcase/shared/helpers";

import Login from "./Index";

const REDIRECT = "/profile/year/2026";

const routes = [
  { path: "login", element: <Login /> },
  { path: "signup", element: <Signup /> },
  { path: "email-confirmation", element: <EmailConfirmation /> },
  { path: "profile/year/:year", element: <p>Year grid editor</p> },
  { path: "profile/collection", element: <p>Collection</p> },
];

const at = (path: string, searchParams: Record<string, string>) =>
  reactRouterParameters({
    location: { path, searchParams },
    routing: { path: "/", useStoryElement: true, children: routes },
  });

let signupBody: Record<string, unknown> | undefined;

/**
 * Logging in, signing up and confirming the email address all keep
 * `?redirect=`, so someone sent to log in lands back where they started,
 * even when they make a new account on the way.
 */
const meta = {
  title: "Pages/Login",
  component: Outlet,
  parameters: {
    msw: {
      handlers: {
        auth: authAs(null),
        signup: [
          http.post("*/signup", async ({ request }) => {
            signupBody = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ result: {} });
          }),
        ],
        confirm: [
          http.post("*/confirm-email-token", () =>
            HttpResponse.json({ message: "Email confirmed successfully" })
          ),
        ],
      },
    },
  },
} satisfies Meta<typeof Outlet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** "Sign up" on the login page passes the redirect on, and back */
export const SignUpKeepsRedirect: Story = {
  parameters: { reactRouter: at("/login", { redirect: REDIRECT }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("link", { name: /Sign up/ }));
    await expect(
      await canvas.findByRole("link", { name: /Log in/ })
    ).toHaveAttribute(
      "href",
      `/login?redirect=${encodeURIComponent(REDIRECT)}`
    );
  },
};

/** The redirect goes to the API, which puts it in the confirmation email */
export const SignupSendsRedirect: Story = {
  parameters: { reactRouter: at("/signup", { redirect: REDIRECT }) },
  beforeEach: () => {
    signupBody = undefined;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByLabelText("Email"),
      "new@example.com"
    );
    await userEvent.type(canvas.getByLabelText("Password"), "password");
    await userEvent.click(canvas.getByRole("button", { name: "Sign up" }));
    await waitFor(() => expect(signupBody?.redirect).toBe(REDIRECT));
  },
};

/** Confirming the email address goes to the redirect */
export const ConfirmationFollowsRedirect: Story = {
  parameters: {
    reactRouter: at("/email-confirmation", {
      token: "token",
      id: "1",
      client: "1",
      accountType: "listener",
      redirect: REDIRECT,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Year grid editor", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  },
};

/** A redirect to another site is ignored */
export const ConfirmationIgnoresOtherSites: Story = {
  parameters: {
    reactRouter: at("/email-confirmation", {
      token: "token",
      id: "1",
      client: "1",
      accountType: "listener",
      redirect: "//evil.example/",
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Collection", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  },
};
