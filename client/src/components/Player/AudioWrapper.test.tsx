vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));

vi.mock("hls.js", () => ({
  default: {
    Events: { MANIFEST_PARSED: "hlsManifestParsed" },
    ErrorDetails: { MANIFEST_LOAD_ERROR: "manifestLoadError" },
  },
}));

vi.mock("services/api", () => ({
  default: {
    get: vi.fn(),
    streamUrl: (track: Track) => `/stream/${track.id}/playlist.m3u8`,
  },
}));

vi.mock("state/GlobalState", () => ({ useGlobalStateContext: vi.fn() }));

vi.mock("state/SnackbarContext", () => ({
  useSnackbar: () => vi.fn(),
}));

vi.mock("utils/tracks", () => ({ trackArtwork: () => undefined }));

vi.mock("utils/useReleaseArtistName", () => ({
  useReleaseArtistName: () => ({ trackArtistLine: () => "" }),
}));

vi.mock("../common/SongTimeDisplay", () => ({ default: () => null }));

vi.mock("./BuyTrackModal", () => ({
  default: ({
    showBuyModal,
    setShowBuyModal,
  }: {
    showBuyModal: boolean;
    setShowBuyModal: (show: boolean) => void;
  }) =>
    showBuyModal ? (
      <button data-testid="buy-modal" onClick={() => setShowBuyModal(false)} />
    ) : null,
}));

const fakePlayer = {
  play: vi.fn(() => Promise.resolve()),
  pause: vi.fn(),
  playsInline: false,
  volume: 1,
};
type HlsPlayerProps = {
  playerRef: { current: unknown };
  onError: (event: unknown, data: unknown) => void;
};
let hlsPlayerProps: HlsPlayerProps | undefined;

vi.mock("@mirlo/react-hls-player", () => ({
  default: (props: HlsPlayerProps) => {
    hlsPlayerProps = props;
    props.playerRef.current = fakePlayer;
    return null;
  },
}));

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useGlobalStateContext } from "state/GlobalState";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AudioWrapper } from "./AudioWrapper";

// ---- fixtures ---------------------------------------------------------------

const makeTrack = (id: number) =>
  ({ id, title: `Track ${id}`, trackGroupId: 10 }) as unknown as Track;

const trackA = makeTrack(1);
const trackB = makeTrack(2);

// ---- helpers ----------------------------------------------------------------

const playerQueueIds = [trackA.id, trackB.id];
const dispatch = vi.fn();

const setQueuePosition = (currentlyPlayingIndex: number) => {
  const context = {
    state: { playerQueueIds, currentlyPlayingIndex, playing: true },
    dispatch,
  };
  vi.mocked(useGlobalStateContext).mockImplementation(
    () => context as unknown as ReturnType<typeof useGlobalStateContext>
  );
};

const renderWrapper = (track: Track) => (
  <AudioWrapper
    currentTrack={track}
    position="absolute"
    setCurrentSeconds={vi.fn()}
    currentSeconds={0}
  />
);

const hitPlayLimit = () =>
  act(() => {
    hlsPlayerProps?.onError(null, {
      details: "manifestLoadError",
      networkDetails: { status: 402, responseText: "" },
    });
  });

// ---- tests ------------------------------------------------------------------

describe("AudioWrapper play limit", () => {
  beforeEach(() => {
    hlsPlayerProps = undefined;
    setQueuePosition(0);
  });

  it("shows the buy modal when the track's play limit is hit", async () => {
    render(renderWrapper(trackA));
    await waitFor(() => expect(hlsPlayerProps).toBeDefined());

    hitPlayLimit();

    expect(screen.getByTestId("buy-modal")).toBeInTheDocument();
  });

  it("doesn't show the buy modal for the next track", async () => {
    const { rerender } = render(renderWrapper(trackA));
    await waitFor(() => expect(hlsPlayerProps).toBeDefined());

    hitPlayLimit();
    const modal = screen.queryByTestId("buy-modal");
    if (modal) {
      fireEvent.click(modal);
    }

    setQueuePosition(1);
    rerender(renderWrapper(trackB));

    expect(screen.queryByTestId("buy-modal")).not.toBeInTheDocument();
  });
});
