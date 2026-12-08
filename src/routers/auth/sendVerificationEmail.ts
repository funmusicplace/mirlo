import { sendMailQueue } from "../../queues/send-mail-queue";
import { getClient } from "../../utils/getClient";

export type VerificationAccountType = "artist" | "listener" | "label";

export interface VerificationEmailParams<UserType> {
  user: UserType;
  clientId: number;
  accountType: VerificationAccountType;
  redirect?: unknown;
}

const MAX_REDIRECT_LENGTH = 500;

export const normalizeRedirect = (value: unknown) =>
  typeof value === "string" &&
  value.length <= MAX_REDIRECT_LENGTH &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !value.includes("\\")
    ? value
    : undefined;

export const normalizeAccountType = (
  value?: string
): VerificationAccountType => {
  switch (value?.toLowerCase()) {
    case "artist":
      return "artist";
    case "label":
      return "label";
    default:
      return "listener";
  }
};

export const sendVerificationEmail = async <UserType extends { email: string }>(
  params: VerificationEmailParams<UserType>
) => {
  const { user, clientId, accountType, redirect } = params;

  const client = await getClient();

  await sendMailQueue.add("send-mail", {
    template: "new-user",
    message: {
      to: user.email,
    },
    locals: {
      accountType,
      redirect: normalizeRedirect(redirect),
      user,
      host: process.env.API_DOMAIN,
      client: clientId,
      clientDomain: client.applicationUrl,
    },
  });
};
