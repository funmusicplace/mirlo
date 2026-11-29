import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

const { trackGroup } = vi.hoisted(() => ({
  trackGroup: { current: undefined as unknown },
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQuery: () => ({ data: trackGroup.current }),
}));
vi.mock("queries", () => ({ queryManagedTrackGroup: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: () => null,
}));
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: 1 } }),
}));
vi.mock("state/SnackbarContext", () => ({ useSnackbar: () => vi.fn() }));
vi.mock("utils/useJobStatusCheck", () => ({
  default: () => ({ uploadJobs: [], setUploadJobs: vi.fn() }),
}));
vi.mock("utils/useReleaseArtistName", () => ({
  useReleaseArtistName: () => ({ releaseArtistName: () => "" }),
}));
vi.mock("utils/useActiveSection", () => ({
  useActiveSection: () => ({ activeId: undefined }),
}));
vi.mock("../TrackArtistFormFields", () => ({ default: () => null }));
vi.mock("../ManageTrackLicense", () => ({ default: () => null }));
vi.mock("./ReplaceTrackAudioInput", () => ({ default: () => null }));
vi.mock("./ShowRawID3Data", () => ({ default: () => null }));
vi.mock("./TrackImageField", () => ({ default: () => null }));

import EditTrackRow from "./EditTrackRow";

const track = { id: 3, title: "Song", trackArtists: [] } as unknown as Track;

const renderRow = (tracks: Partial<Track>[]) => {
  trackGroup.current = { id: 1, tracks };
  render(
    <MemoryRouter initialEntries={["/manage/1"]}>
      <Routes>
        <Route
          path="/manage/:trackGroupId"
          element={
            <table>
              <tbody>
                <EditTrackRow
                  track={track}
                  onCancelEditing={vi.fn()}
                  reload={vi.fn()}
                />
              </tbody>
            </table>
          }
        />
      </Routes>
    </MemoryRouter>
  );
};

describe("EditTrackRow", () => {
  test("offers a track image on a multi-track release", () => {
    renderRow([track, { id: 4 }]);

    expect(screen.getAllByText("trackImage").length).toBeGreaterThan(0);
  });

  test("offers no track image on a single-track release", () => {
    renderRow([track]);

    expect(screen.queryByText("trackImage")).not.toBeInTheDocument();
    expect(screen.queryByText("trackImageHint")).not.toBeInTheDocument();
  });
});
