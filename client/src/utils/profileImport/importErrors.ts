import { APIResponseError, LoginExpiredError } from "services/api";

export type RunStopReason =
  | "connectionLost"
  | "loggedOut"
  | "serverBusy"
  | "filesUnreadable"
  | "other";

const LOGGED_OUT_STATUSES = [401];
const SERVER_BUSY_STATUSES = [408, 429, 502, 503, 504];
const LOST_CONNECTION_MESSAGES = /NetworkError|Failed to fetch|Load failed/i;
const LOST_FILE_ERRORS = ["NotFoundError", "NotReadableError"];

export const runStopReason = (error: unknown): RunStopReason => {
  if (error instanceof LoginExpiredError) {
    return "loggedOut";
  }
  if (error instanceof APIResponseError) {
    if (LOGGED_OUT_STATUSES.includes(error.status)) {
      return "loggedOut";
    }
    return SERVER_BUSY_STATUSES.includes(error.status) ? "serverBusy" : "other";
  }
  if (error instanceof DOMException && LOST_FILE_ERRORS.includes(error.name)) {
    return "filesUnreadable";
  }
  if (!(error instanceof Error)) {
    return "other";
  }
  return LOST_CONNECTION_MESSAGES.test(error.message)
    ? "connectionLost"
    : "other";
};

export const rethrowRunError = (error: unknown) => {
  if (runStopReason(error) !== "other") {
    throw error;
  }
  console.error(error);
};
