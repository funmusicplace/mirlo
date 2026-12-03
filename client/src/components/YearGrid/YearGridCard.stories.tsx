import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import {
  ARTIST_THEME_PROFILE,
  deriveThemeVariables,
} from "utils/themeVariables";

import { THEMES } from "../../showcase/artistPage/artistPageData";
import { SHOWCASE_ARTIST } from "../../showcase/shared/fixtures";

import YearGridCard from "./YearGridCard";
import { LISTENER, releaseGrid as grid } from "./yearGridFixtures";

type Args = React.ComponentProps<typeof YearGridCard> & {
  colors?: ArtistColors;
};

/**
 * A listener's year on Mirlo: the releases or artists they supported, as
 * square tiles that fill a 9:16 card in their profile's colours. The server
 * picks the rows so every tile stays square.
 */
const meta = {
  title: "Features/ListenerProfile/YearGridCard",
  component: YearGridCard,
  parameters: { layout: "centered" },
  args: { profile: LISTENER, grid: grid(7, [2, 2, 3]) },
  render: ({ colors, ...props }) => (
    <div
      className="w-[360px]"
      style={
        deriveThemeVariables(
          colors ?? THEMES.tide,
          ARTIST_THEME_PROFILE
        ) as React.CSSProperties
      }
    >
      <YearGridCard {...props} />
    </div>
  ),
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneTile: Story = { args: { grid: grid(1, [1]) } };

export const ThreeTiles: Story = { args: { grid: grid(3, [1, 2]) } };

export const SevenTiles: Story = {
  play: async ({ canvasElement }) => {
    const tiles = within(canvasElement).getAllByRole("link");
    await expect(tiles).toHaveLength(7);
    await expect(
      within(canvasElement).getByText("My 2026 in music")
    ).toBeInTheDocument();
  },
};

export const ThirtyTiles: Story = {
  args: { grid: grid(30, [5, 5, 5, 5, 5, 5]) },
};

export const Headline: Story = {
  args: {
    grid: { ...grid(5, [2, 3]), headline: "Tapes, tides and a lot of moss" },
  },
};

export const DarkColours: Story = {
  args: { grid: grid(7, [2, 2, 3]), colors: THEMES.ember },
};

export const Artists: Story = {
  args: {
    grid: {
      year: 2026,
      kind: "ARTISTS",
      headline: null,
      rows: [1, 2],
      items: [
        SHOWCASE_ARTIST,
        { ...SHOWCASE_ARTIST, id: 8, name: "Ada Rivers", avatar: undefined },
        { ...SHOWCASE_ARTIST, id: 9, name: "Theo Marsh" },
      ],
    },
  },
};
