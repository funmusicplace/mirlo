import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";

import { LISTENER, releaseGrid } from "./yearGridFixtures";
import YearGridShareActions from "./YearGridShareActions";

const STORY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const share = fn(async (_data: ShareData) => {});
const clickLink = fn();

const mockBrowser = (canShareFiles: boolean) => () => {
  share.mockClear();
  clickLink.mockClear();
  Object.defineProperty(navigator, "canShare", {
    configurable: true,
    value: () => canShareFiles,
  });
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: share,
  });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    clickLink(this.download);
  };
  return () => {
    delete (navigator as Partial<Navigator>).canShare;
    delete (navigator as Partial<Navigator>).share;
    HTMLAnchorElement.prototype.click = click;
  };
};

/**
 * Sharing a published year grid as a picture. Phones get the share sheet
 * with the story image and a line of text; every browser can download it.
 * Nothing shows until the server has made the image.
 */
const meta = {
  title: "Features/ListenerProfile/YearGridShareActions",
  component: YearGridShareActions,
  parameters: { layout: "centered" },
  args: {
    profileSlug: LISTENER.urlSlug,
    grid: {
      ...releaseGrid(7),
      description: "Mostly tapes, honestly",
      storyImageUrl: STORY_PNG,
    },
  },
  render: (args) => (
    <div className="flex gap-2">
      <YearGridShareActions {...args} />
    </div>
  ),
} satisfies Meta<typeof YearGridShareActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On a phone: the image and the description go to the share sheet */
export const ShareImage: Story = {
  beforeEach: mockBrowser(true),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Share image" })
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [data] = share.mock.calls[0];
    await expect(data.files?.[0].name).toBe("robin-2026.png");
    await expect(data.files?.[0].type).toBe("image/png");
    await expect(data.text).toMatch(
      /^Mostly tapes, honestly http.*\/robin\/2026$/
    );
  },
};

/** Where files can't be shared, only the download is offered */
export const DownloadOnly: Story = {
  beforeEach: mockBrowser(false),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: "Share image" })
    ).not.toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "Download image" })
    );
    await waitFor(() =>
      expect(clickLink).toHaveBeenCalledWith("robin-2026.png")
    );
  },
};

/** Right after publishing, before the image exists */
export const NoImageYet: Story = {
  args: { grid: releaseGrid(7) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("button")).toBeNull();
  },
};
