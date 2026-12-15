import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within } from "@storybook/test";
import { http, HttpResponse } from "msw";
import FollowedPage from "pages/profile/followed/Index";
import ProfileLayout from "pages/profile/Layout";
import UnsubscribePage from "pages/{artistId}/unsubscribe/Index";
import {
  reactRouterParameters,
  type RouterRoute,
} from "storybook-addon-remix-react-router";

import {
  paymentsEnabled,
  publicArtistHandlers,
} from "../artistPage/artistPageData";
import { AppFrame, appRouting, artistPageRoutes } from "../shared/AppFrame";
import { pause, recordingViewport } from "../shared/helpers";

import {
  FAN,
  FOLLOWING_FAN,
  LUMEN_TIDE,
  NEW_FAN,
  followOf,
} from "./followingFixtures";

const [artistRoute] = artistPageRoutes;

/** The artist pages, the email unsubscribe page and the profile pages */
const followingRoutes: RouterRoute[] = [
  {
    ...artistRoute,
    children: [
      ...(artistRoute.children ?? []),
      { path: "unsubscribe", element: <UnsubscribePage /> },
    ],
  },
  {
    path: "profile",
    element: <ProfileLayout />,
    children: [{ path: "followed", element: <FollowedPage /> }],
  },
];

const at = (path: string) => appRouting(path, followingRoutes);

// --- Mutable mock server state, reset before each story --------------------

let currentUser: LoggedInUser | null = NEW_FAN;

const loggedInAs = (user: LoggedInUser | null) => () => {
  currentUser = user;
};

const setSubscriptions = (
  update: (subs: ArtistUserSubscription[]) => ArtistUserSubscription[]
) => {
  if (currentUser) {
    currentUser = {
      ...currentUser,
      artistUserSubscriptions: update(
        currentUser.artistUserSubscriptions ?? []
      ),
    };
  }
};

const forArtist =
  (artistId: string | readonly string[] | undefined) =>
  (s: ArtistUserSubscription) =>
    s.artistSubscriptionTier.artistId === Number(artistId);

const handlers = {
  auth: [
    http.get("*/auth/profile", () =>
      currentUser
        ? HttpResponse.json({ result: currentUser })
        : new HttpResponse(null, { status: 401 })
    ),
    http.post("*/auth/refresh", () =>
      currentUser
        ? HttpResponse.json({})
        : new HttpResponse(null, { status: 401 })
    ),
  ],
  instanceArtist: http.get("*/v1/settings/instanceArtist", () =>
    HttpResponse.json({ result: null })
  ),
  unreadCount: http.get("*/v1/users/:userId/notifications/unreadCount", () =>
    HttpResponse.json({ result: 0 })
  ),
  stripe: paymentsEnabled,
  language: http.put("*/v1/users/:userId", () => HttpResponse.json({})),
  managedArtists: http.get("*/v1/manage/artists", () =>
    HttpResponse.json({ results: [] })
  ),
  follow: [
    http.post("*/v1/artists/:artistId/follow", () => {
      setSubscriptions((subs) => [...subs, followOf(LUMEN_TIDE)]);
      return HttpResponse.json({ results: [] });
    }),
    http.put("*/v1/artists/:artistId/follow", async ({ params, request }) => {
      const { receiveEmail } = (await request.json()) as {
        receiveEmail: boolean;
      };
      setSubscriptions((subs) =>
        subs.map((s) =>
          forArtist(params.artistId)(s) ? { ...s, receiveEmail } : s
        )
      );
      return HttpResponse.json({ results: [] });
    }),
    http.post(
      "*/v1/artists/:artistId/unfollow",
      async ({ params, request }) => {
        const { emailsOnly } = (await request.json()) as {
          emailsOnly?: boolean;
        };
        const ofArtist = forArtist(params.artistId);
        setSubscriptions((subs) =>
          emailsOnly
            ? subs.map((s) => (ofArtist(s) ? { ...s, receiveEmail: false } : s))
            : subs.filter((s) => !ofArtist(s))
        );
        return HttpResponse.json({ message: "success" });
      }
    ),
  ],
  artist: publicArtistHandlers(LUMEN_TIDE),
};

/**
 * Following an artist: their posts show up in your feed, and emails are your
 * choice, per artist. Every page is the real routed page with mocked API
 * calls, so links between them work while recording.
 */
const meta = {
  title: "Showcase/Following",
  component: AppFrame,
  parameters: {
    layout: "fullscreen",
    ...recordingViewport,
    msw: { handlers },
  },
  beforeEach: loggedInAs(NEW_FAN),
} satisfies Meta<typeof AppFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A fan follows Lumen Tide from their page. The dialog confirms the follow,
 * says posts will show up in their feed, and offers "Email me updates",
 * which this story turns off. Record it hands-free, then click the toggle
 * back on to show it saves either way.
 */
export const FollowAnArtist: Story = {
  parameters: { reactRouter: at("/lumen-tide") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const [follow] = await canvas.findAllByRole("button", {
      name: /^follow$/i,
    });
    await pause(1200);
    await userEvent.click(follow);
    const emails = await body.findByRole("switch", {
      name: "Email me updates",
    });
    await pause(1500);
    await userEvent.click(emails);
  },
};

/**
 * Everyone the fan follows: Lumen Tide by email, Moss Choir in the feed only,
 * and Ember Rooms as a paying supporter. The email switches are in the list
 * view. Record: switch to the list and turn Lumen Tide's emails off.
 */
export const ArtistsYouFollow: Story = {
  beforeEach: loggedInAs(FOLLOWING_FAN),
  parameters: { reactRouter: at("/profile/followed") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pause(1200);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Show as list" })
    );
    const toggles = await canvas.findAllByRole("switch", {
      name: "Email me updates",
    });
    await pause(1500);
    await userEvent.click(toggles[0]);
  },
};

/**
 * Where the "stop receiving emails" link in a post email lands. Stopping
 * emails keeps the follow, and the page says so. Record: click "Stop emails
 * from Lumen Tide" and land back on their page, still following.
 */
export const StopEmailsFromALink: Story = {
  beforeEach: loggedInAs(FOLLOWING_FAN),
  parameters: {
    reactRouter: reactRouterParameters({
      location: {
        path: "/lumen-tide/unsubscribe",
        searchParams: { email: FAN.email, token: "demo" },
      },
      routing: { path: "/", useStoryElement: true, children: followingRoutes },
    }),
  },
};
