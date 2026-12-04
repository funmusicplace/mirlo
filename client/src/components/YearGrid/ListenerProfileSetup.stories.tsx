import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import { authAs } from "../../showcase/shared/helpers";
import { FAN } from "../../showcase/subscriptions/subscriptionsFixtures";

import ListenerProfileSetup from "./ListenerProfileSetup";
import { LISTENER } from "./yearGridFixtures";

const NEW_PROFILE: Artist = {
  ...LISTENER,
  avatar: undefined,
  background: undefined,
};

let createdBodies: { urlSlug: string }[] = [];

const handlers = ({ taken = [] as string[] } = {}) => {
  let saved = NEW_PROFILE;
  return {
    auth: authAs(FAN),
    setup: [
      http.get("*/v1/artists/testExistence", ({ request }) =>
        HttpResponse.json({
          result: {
            exists: taken.includes(
              new URL(request.url).searchParams.get("urlSlug") ?? ""
            ),
          },
        })
      ),
      http.post("*/v1/manage/listenerProfile", async ({ request }) => {
        const body = (await request.json()) as { urlSlug: string };
        createdBodies.push(body);
        saved = { ...NEW_PROFILE, ...body };
        return HttpResponse.json({ result: saved });
      }),
      http.put("*/v1/manage/artists/:artistId/avatar", () => {
        saved = { ...saved, avatar: LISTENER.avatar };
        return HttpResponse.json({ result: {} });
      }),
      http.put("*/v1/manage/artists/:artistId/background", () => {
        saved = { ...saved, background: LISTENER.background };
        return HttpResponse.json({ result: {} });
      }),
      http.get("*/v1/manage/artists/:artistId", () =>
        HttpResponse.json({ result: saved })
      ),
      http.get("*/v1/artists/:artistSlug", () =>
        HttpResponse.json({ result: saved })
      ),
    ],
  };
};

const createProfile = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "Use it" }));
  await userEvent.click(canvas.getByRole("checkbox"));
  await userEvent.click(canvas.getByRole("button", { name: "Next" }));
  await expect(
    await canvas.findByRole("heading", { name: "Add a picture" })
  ).toBeInTheDocument();
  return canvas;
};

const imageFile = (name: string) =>
  new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

/**
 * What a listener without a profile goes through before making their year:
 * choose the address of their profile page and agree to the content policy,
 * then add a profile picture and a background, or skip them.
 */
const meta = {
  title: "Features/ListenerProfile/Setup",
  component: ListenerProfileSetup,
  args: { currentName: "Robin Ashe", onDone: fn() },
  parameters: {
    layout: "padded",
    msw: { handlers: handlers() },
  },
  beforeEach: () => {
    createdBodies = [];
  },
} satisfies Meta<typeof ListenerProfileSetup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Step 1: the user's name is offered as an address */
export const Address: Story = {};

/** Nothing is created until the content policy is agreed to */
export const NeedsContentPolicy: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Use it" }));
    await userEvent.click(canvas.getByRole("button", { name: "Next" }));
    await expect(canvas.getByRole("checkbox")).toBeInvalid();
    await expect(createdBodies).toEqual([]);
  },
};

/** An address someone already has is refused before anything is created */
export const Taken: Story = {
  parameters: { msw: { handlers: handlers({ taken: ["robin"] }) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Address"), "robin");
    await userEvent.click(canvas.getByRole("checkbox"));
    await userEvent.click(canvas.getByRole("button", { name: "Next" }));
    await expect(
      await canvas.findByText("This URL is taken, try something else.")
    ).toBeInTheDocument();
    await expect(createdBodies).toEqual([]);
  },
};

/** Step 2: the profile exists, and the picture and background are empty */
export const Pictures: Story = {
  play: async ({ canvasElement }) => {
    await createProfile(canvasElement);
    await expect(createdBodies).toEqual([{ urlSlug: "robin-ashe" }]);
  },
};

/** Uploading a picture and a background, then moving on to the year */
export const WithPictures: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = await createProfile(canvasElement);
    await userEvent.upload(
      canvas.getByLabelText("Profile picture"),
      imageFile("me.png")
    );
    await userEvent.upload(
      canvas.getByLabelText("Background image"),
      imageFile("sea.png")
    );
    await waitFor(() =>
      expect(canvas.getByRole("img", { name: "avatar" })).toHaveAttribute(
        "src",
        expect.stringContaining("avatar.jpg")
      )
    );
    await waitFor(() =>
      expect(canvas.getByRole("img", { name: "background" })).toHaveAttribute(
        "src",
        expect.stringContaining("banner.svg")
      )
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Start my year" })
    );
    await expect(args.onDone).toHaveBeenCalled();
  },
};
