import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";
import ManageReleasesPage from "pages/manage/artists/{artistId}/releases/Index";

import { artistHandlers } from "../../../.storybook/handlers";
import {
  layoutHandlers,
  manageArtistPage,
} from "../../showcase/shared/AppFrame";
import {
  COVERS,
  RELEASES,
  SHOWCASE_ARTIST_WITH_RELEASES,
} from "../../showcase/shared/fixtures";

const daysFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
};

const makeReleases = (): TrackGroup[] => [
  {
    ...RELEASES.tidal,
    catalogNumber: "DRIFT-004",
    isPublic: true,
  },
  {
    ...RELEASES.moss,
    publishedAt: "2025-04-02T00:00:00Z",
    catalogNumber: "DRIFT-003",
    isPublic: true,
  },
  {
    ...RELEASES.ember,
    publishedAt: "2024-11-20T00:00:00Z",
    catalogNumber: undefined,
    isPublic: false,
  },
  {
    ...RELEASES.dusk,
    id: 75,
    title: "Low Tide Sessions",
    urlSlug: "low-tide-sessions",
    cover: COVERS.dusk,
    publishedAt: daysFromNow(21),
    releaseDate: daysFromNow(21),
    catalogNumber: "DRIFT-005",
    isPublic: true,
  },
  {
    ...RELEASES.dusk,
    id: 76,
    title: "",
    urlSlug: "mi-temp-slug-76",
    cover: undefined,
    publishedAt: undefined,
    releaseDate: undefined,
    catalogNumber: undefined,
    minPrice: 0,
    isPublic: false,
    tracks: [],
  },
];

let releases: TrackGroup[] = makeReleases();

const releasesHandlers = [
  http.get("*/v1/manage/artists/:artistId/trackGroups", () =>
    HttpResponse.json({ results: releases })
  ),
  http.put("*/v1/manage/trackGroups/:id", async ({ params, request }) => {
    const body = (await request.json()) as Partial<TrackGroup>;
    releases = releases.map((r) =>
      String(r.id) === params.id ? { ...r, ...body } : r
    );
    return HttpResponse.json({
      result: releases.find((r) => String(r.id) === params.id),
    });
  }),
];

/**
 * The artist's releases at /manage/artists/:artistId/releases, listed in
 * unpublished (a scheduled release and an untitled draft) and published
 * sections. Dates, catalog number, price and visibility edit inline.
 */
const meta = {
  title: "Features/Releases/ManageReleases",
  component: ManageReleasesPage,
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: {
        artist: artistHandlers(SHOWCASE_ARTIST_WITH_RELEASES),
        layout: layoutHandlers,
        releases: releasesHandlers,
      },
    },
    reactRouter: manageArtistPage("releases"),
  },
  beforeEach: () => {
    releases = makeReleases();
  },
} satisfies Meta<typeof ManageReleasesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("Unpublished releases (2)");
    await expect(canvas.getByText("Published releases (3)")).toBeVisible();
    await expect(canvas.getByText("Untitled release")).toBeVisible();
  },
};

export const EditCatalogNumber: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first] = await canvas.findAllByRole("button", {
      name: "Edit Catalog number",
    });
    await userEvent.click(first);
    const input = canvas.getByRole("textbox", { name: "Catalog number" });
    await userEvent.clear(input);
    await userEvent.type(input, "DRIFT-005-LP{Enter}");
    await waitFor(() => expect(canvas.getByText("DRIFT-005-LP")).toBeVisible());
  },
};

export const EditPrice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = await canvas.findAllByRole("button", {
      name: "Edit Price",
    });
    await userEvent.click(buttons[buttons.length - 1]);
    const input = canvas.getByRole("spinbutton", { name: "Price" });
    await userEvent.clear(input);
    await userEvent.type(input, "12{Enter}");
    await waitFor(() => expect(canvas.getByText("$12")).toBeVisible());
  },
};

export const ScheduleDraft: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [, draftPublished] = await canvas.findAllByRole("button", {
      name: "Edit Published",
    });
    await userEvent.click(draftPublished);
    await expect(
      canvas.getByLabelText("Published")
    ).toHaveAccessibleDescription(/Pick a future date to schedule publication/);
  },
};

export const ChangeVisibility: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = await canvas.findAllByRole("button", {
      name: "Edit Visibility",
    });
    await userEvent.click(buttons[buttons.length - 1]);
    await expect(
      canvas.getByRole("combobox", { name: "Visibility" })
    ).toHaveAccessibleDescription(
      /Your followers will also receive a notification/
    );
  },
};
