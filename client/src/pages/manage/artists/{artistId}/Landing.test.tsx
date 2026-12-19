import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  ARTIST_CAPABILITIES,
  LABEL_CAPABILITIES,
  LISTENER_CAPABILITIES,
} from "../../../../../test/mocks";

import ManageProfileLanding from "./Landing";

const managedArtist: {
  data?: Pick<Artist, "capabilities" | "properties">;
} = {};
vi.mock("utils/useManagedArtistQuery", () => ({
  default: () => managedArtist,
}));

const Page = () => {
  const { page } = useParams();
  return <p data-testid="landing-page">{page}</p>;
};

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={["/manage/artists/1"]}>
      <Routes>
        <Route
          path="/manage/artists/:artistId"
          element={<ManageProfileLanding />}
        />
        <Route path="/manage/artists/:artistId/:page" element={<Page />} />
      </Routes>
    </MemoryRouter>
  );

describe("ManageProfileLanding", () => {
  beforeEach(() => {
    managedArtist.data = undefined;
  });

  test("lands an artist on releases", () => {
    managedArtist.data = { capabilities: ARTIST_CAPABILITIES };
    renderLanding();
    expect(screen.getByTestId("landing-page").textContent).toBe("releases");
  });

  test("lands a label on its roster", () => {
    managedArtist.data = { capabilities: LABEL_CAPABILITIES };
    renderLanding();
    expect(screen.getByTestId("landing-page").textContent).toBe("roster");
  });

  test("lands on the first tab of the profile's tab order", () => {
    managedArtist.data = {
      capabilities: ARTIST_CAPABILITIES,
      properties: { tabOrder: ["support", "posts", "releases"] },
    };
    renderLanding();
    expect(screen.getByTestId("landing-page").textContent).toBe("tiers");
  });

  test("lands a listener on posts", () => {
    managedArtist.data = { capabilities: LISTENER_CAPABILITIES };
    renderLanding();
    expect(screen.getByTestId("landing-page").textContent).toBe("posts");
  });

  test("lands a profile without content capabilities on customize", () => {
    managedArtist.data = { capabilities: ["yearGrid"] };
    renderLanding();
    expect(screen.getByTestId("landing-page").textContent).toBe("customize");
  });

  test("renders nothing while the profile loads", () => {
    const { container } = renderLanding();
    expect(container.textContent).toBe("");
  });
});
