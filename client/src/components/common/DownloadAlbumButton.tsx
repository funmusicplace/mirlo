import { ArtistButton } from "components/Artist/ArtistButtons";
import React from "react";
import { useTranslation } from "react-i18next";
import { RiDownloadLine } from "react-icons/ri";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { useSnackbar } from "state/SnackbarContext";
import { useReleaseArtistName } from "utils/useReleaseArtistName";

import { DropdownMenuItemButton } from "./DropdownMenuItem";
import { FixedButton } from "./FixedButton";
import LoadingSpinner from "./LoadingSpinner";
import Modal from "./Modal";

const formats = [
  "flac",
  "alac",
  "wav",
  "128.opus",
  "320.mp3",
  "256.mp3",
  "128.mp3",
];
export const formatsDisplay: { [format: string]: string } = {
  "": "",
  flac: "FLAC",
  alac: "ALAC (Apple Lossless)",
  wav: "WAV",
  "128.opus": "OPUS 128kbps",
  "320.mp3": "MP3 320kbps",
  "256.mp3": "MP3 256kbps",
  "128.mp3": "MP3 128kbps",
};

const DownloadAlbumButton: React.FC<{
  trackGroup: TrackGroup;
  onlyIcon?: boolean;
  token?: string;
  email?: string;
  track?: Track;
  fixed?: boolean;
  dropdownItem?: boolean;
  labelTarget?: "track" | "album";
}> = ({
  trackGroup,
  onlyIcon,
  email,
  token,
  track,
  fixed,
  dropdownItem,
  labelTarget,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "trackGroupCard" });
  const { releaseArtistName } = useReleaseArtistName();
  const artistName = releaseArtistName(trackGroup);
  const [chosenFormat, setChosenFormat] = React.useState("");
  const [generating, setGenerating] = React.useState<{
    jobId: string;
    format: string;
  } | null>(null);
  const [isCheckingGeneration, setIsCheckingGeneration] = React.useState(false);
  const [isPopupOpen, setIsPopupOpen] = React.useState(false);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [readyFormats, setReadyFormats] = React.useState<Set<string>>(
    new Set()
  );
  const errorHandler = useErrorHandler();

  const prefix = track ? `tracks/${track.id}` : `trackGroups/${trackGroup.id}`;
  const snackbar = useSnackbar();

  const downloadFile = React.useCallback(async () => {
    const queryParams = new URLSearchParams();
    queryParams.append("format", chosenFormat);
    if (email) {
      queryParams.append("email", email);
    }
    if (token) {
      queryParams.append("token", token);
    }
    const endpoint = `${prefix}/download?${queryParams.toString()}`;
    const fallbackName = `${artistName || "album"} - ${
      trackGroup.title ?? "album"
    }.zip`;

    setIsDownloading(true);
    try {
      const result = await api.downloadFile(endpoint, { fallbackName });
      if (!result.ok) {
        setReadyFormats((prev) => {
          const next = new Set(prev);
          next.delete(chosenFormat);
          return next;
        });
        snackbar(result.error || t("downloadFailed"), { type: "warning" });
        return;
      }
      setChosenFormat("");
      setIsPopupOpen(false);
    } catch (e) {
      console.error("[DownloadAlbumButton] downloadFile threw", e);
      errorHandler(e);
    } finally {
      setIsDownloading(false);
    }
  }, [
    chosenFormat,
    email,
    errorHandler,
    prefix,
    snackbar,
    t,
    token,
    artistName,
    trackGroup.title,
  ]);

  const generateAlbum = React.useCallback(
    async (format: string) => {
      setIsCheckingGeneration(true);
      try {
        const queryParams = new URLSearchParams();
        queryParams.append("format", format);
        const resp = await api.generateDownload(
          `${prefix}/generate?${queryParams.toString()}`
        );
        if ((resp as any).result.jobId) {
          setGenerating({ jobId: String((resp as any).result.jobId), format });
        } else if ((resp as any).result === true) {
          setGenerating(null);
          setReadyFormats((prev) => new Set(prev).add(format));
        }
      } catch (e) {
        errorHandler(e);
      } finally {
        setIsCheckingGeneration(false);
      }
    },
    [chosenFormat, trackGroup.id, t, prefix, errorHandler]
  );

  React.useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (generating) {
      interval = setInterval(async () => {
        let result;
        try {
          result = await api.getMany<{ jobStatus: string }>(
            `jobs?queue=generateAlbum&ids=${encodeURIComponent(generating.jobId)}`
          );
        } catch (e) {
          return;
        }
        const jobStatus = result.results[0]?.jobStatus;
        if (jobStatus === "completed") {
          setIsDownloading(false);
          setGenerating(null);
          setReadyFormats((prev) => new Set(prev).add(generating.format));
          interval && clearInterval(interval);
        } else if (jobStatus === "failed" || jobStatus === "unknown") {
          setGenerating(null);
          setChosenFormat((current) =>
            current === generating.format ? "" : current
          );
          snackbar(t("downloadFailed"), { type: "warning" });
          interval && clearInterval(interval);
        }
      }, 4000);
    }
    return () => (interval ? clearInterval(interval) : undefined);
  }, [generating, snackbar, t]);

  if (!trackGroup) {
    return null;
  }

  return (
    <>
      <Modal
        title={`${t("download")} ${formatsDisplay[chosenFormat]}`}
        open={isPopupOpen}
        size="small"
        onClose={() => setIsPopupOpen(false)}
      >
        <div className="flex flex-col text-center">
          {!chosenFormat && !isDownloading ? (
            <>
              <p>{t("downloadFiletypeQuery")}</p>
              <ul className="list-none">
                {formats.map((format) => (
                  <li key={format}>
                    <ArtistButton
                      size="compact"
                      className="text-xl w-1/2 bg-transparent my-2 mx-auto"
                      onClick={async () => {
                        setChosenFormat(format);
                        if (!readyFormats.has(format)) {
                          await generateAlbum(format);
                        }
                      }}
                    >
                      {formatsDisplay[format]}
                    </ArtistButton>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              {isCheckingGeneration || generating?.format === chosenFormat ? (
                <p className="flex flex-col items-center gap-2">
                  <LoadingSpinner size="small" />
                  {t("downloadButtonGenerating")}
                </p>
              ) : (
                <ArtistButton
                  size="compact"
                  className="mt-2 text-xl bg-transparent"
                  isLoading={isDownloading}
                  disabled={isDownloading}
                  onClick={downloadFile}
                >
                  {t("download")}
                </ArtistButton>
              )}
              <p>
                <ArtistButton
                  className="my-4 mx-auto"
                  onClick={() => setChosenFormat("")}
                >
                  {t("chooseAnotherFormat")}
                </ArtistButton>
              </p>
            </>
          )}
        </div>
      </Modal>
      {fixed ? (
        <FixedButton
          data-testid="download-button"
          rounded
          size="compact"
          variant="dashed"
          endIcon={<RiDownloadLine />}
          onClick={() => {
            setChosenFormat("");
            setIsPopupOpen(true);
          }}
        >
          {t("download")}
        </FixedButton>
      ) : dropdownItem ? (
        <DropdownMenuItemButton
          data-testid="download-button"
          startIcon={<RiDownloadLine />}
          onClick={(e) => {
            e.stopPropagation();
            setChosenFormat("");
            setIsPopupOpen(true);
          }}
        >
          {t("download")}
        </DropdownMenuItemButton>
      ) : (
        <ArtistButton
          onlyIcon={onlyIcon}
          aria-label={onlyIcon ? t("download") : undefined}
          data-testid="download-button"
          variant={onlyIcon ? undefined : "outlined"}
          className={
            onlyIcon
              ? "mt-0 text-xl bg-transparent text-(--mi-button-color)"
              : "mt-0 px-8!"
          }
          startIcon={<RiDownloadLine />}
          onClick={() => {
            setChosenFormat("");
            setIsPopupOpen(true);
          }}
        >
          {onlyIcon
            ? ""
            : t(
                labelTarget === "track"
                  ? "downloadTrack"
                  : labelTarget === "album"
                    ? "downloadAlbum"
                    : "download"
              )}
        </ArtistButton>
      )}
    </>
  );
};

export default DownloadAlbumButton;
