import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import {
  LISTENER,
  supportedProfiles,
} from "components/YearGrid/yearGridFixtures";
import { http, HttpResponse } from "msw";
import { reactRouterParameters } from "storybook-addon-remix-react-router";

import { authAs } from "../../../../showcase/shared/helpers";
import { FAN } from "../../../../showcase/subscriptions/subscriptionsFixtures";

import YearGridEditorPage from "./Index";

const LISTENER_ROW = {
  ...LISTENER,
  userId: FAN.id,
  relationship: "owner" as const,
};

const handlers = ({
  withProfile = true,
  draft = null,
  releaseCount,
}: {
  withProfile?: boolean;
  draft?: SavedYearGrid | null;
  releaseCount?: number;
} = {}) => {
  let hasProfile = withProfile;
  let savedGrid = draft;
  return {
    auth: authAs({ ...FAN, featureFlags: ["yearGrid"] }),
    managed: [
      http.get("*/v1/manage/artists", () =>
        HttpResponse.json({ results: hasProfile ? [LISTENER_ROW] : [] })
      ),
      http.post("*/v1/manage/listenerProfile", () => {
        hasProfile = true;
        return HttpResponse.json({ result: LISTENER_ROW });
      }),
      http.get("*/v1/artists/testExistence", () =>
        HttpResponse.json({ result: { exists: false } })
      ),
    ],
    profile: [
      http.get("*/v1/artists/:artistSlug", () =>
        HttpResponse.json({ result: LISTENER })
      ),
    ],
    support: [
      http.get("*/v1/users/:userId/supportedProfiles", () =>
        HttpResponse.json({ results: supportedProfiles(releaseCount) })
      ),
    ],
    grid: [
      http.get("*/v1/manage/profiles/:profileId/grid/year/:year", () =>
        HttpResponse.json({ result: savedGrid })
      ),
      http.put(
        "*/v1/manage/profiles/:profileId/grid/year/:year",
        async ({ request }) => {
          const body = (await request.json()) as Omit<
            SavedYearGrid,
            "year" | "publishedAt"
          > & { published: boolean };
          savedGrid = {
            year: 2026,
            kind: body.kind,
            items: body.items,
            headline: body.headline,
            description: body.description,
            publishedAt: body.published ? new Date().toISOString() : null,
          };
          return HttpResponse.json({ result: savedGrid });
        }
      ),
    ],
  };
};

/**
 * Where a listener makes their year grid: look back over what they
 * supported, month by month, keep what mattered, rank it, and sum it up in a
 * line, with the card updating alongside.
 */
const meta = {
  title: "Features/ListenerProfile/Editor",
  component: YearGridEditorPage,
  parameters: {
    layout: "padded",
    msw: { handlers: handlers() },
    reactRouter: reactRouterParameters({
      location: { pathParams: { year: "2026" } },
      routing: { path: "/profile/year/:year" },
    }),
  },
} satisfies Meta<typeof YearGridEditorPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing kept yet: the listener chooses what goes on the card */
export const LookBack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("January")).toBeInTheDocument();
    await expect(canvas.getByText("0 of 30 kept")).toBeInTheDocument();
    await expect(canvas.getByText("Played 31 times")).toBeInTheDocument();
    await expect(canvas.getAllByText("Bought")[0]).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Change your colors and pictures" })
    ).toHaveAttribute("href", `/manage/artists/${LISTENER.id}/customize`);
  },
};

/** Keep everything, then sort by most played */
export const Sort: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Keep everything" })
    );
    await expect(canvas.getByText("9 of 30 kept")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /2\. Sort/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Most played" }));
    await expect(
      canvas.getAllByRole("button", { name: /^Move / })[0]
    ).toHaveAccessibleName("Move Tidal Hours 1");
  },
};

/** A big year: 30 albums kept, sorted on a full card */
export const ThirtyAlbums: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        releaseCount: 30,
        draft: {
          year: 2026,
          kind: "RELEASES",
          items: Array.from({ length: 30 }, (_, i) => 1000 + i),
          headline: null,
          description: null,
          publishedAt: null,
        },
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("30 of 30 kept");
    await expect(
      canvas.getByText(
        "That's the most a grid can hold. Remove one to add another."
      )
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /2\. Sort/ }));
    const preview = await canvas.findByRole("complementary", {
      name: "Preview",
    });
    await expect(
      within(preview).getAllByRole("button", { name: /^Move / })
    ).toHaveLength(30);
    await expect(
      canvas.getAllByRole("button", { name: /^Move / })
    ).toHaveLength(60);
  },
};

/** A draft saved earlier opens where it was left */
export const Draft: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        draft: {
          year: 2026,
          kind: "RELEASES",
          items: [1006, 1000, 1001],
          headline: "Tapes, tides and a lot of moss",
          description:
            "Mostly tapes from the coast, and one record I played every morning.",
          publishedAt: null,
        },
      }),
    },
  },
};

/** Already published: the page offers Update, Unpublish and a link to it */
export const Published: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        draft: {
          year: 2026,
          kind: "ARTISTS",
          items: [200, 201, 202],
          headline: null,
          description: null,
          publishedAt: "2026-12-01T00:00:00Z",
        },
      }),
    },
  },
};

/** No listener profile yet: pick an address first */
export const NewListener: Story = {
  parameters: { msw: { handlers: handlers({ withProfile: false }) } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("Create your listener profile")
    ).toBeInTheDocument();
  },
};
