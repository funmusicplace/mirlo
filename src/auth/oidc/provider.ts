import prisma from "@mirlo/prisma";
import type { NextFunction, Request, Response } from "express";
import Provider, { type ErrorOut, interactionPolicy } from "oidc-provider";

import logger from "../../logger";
import { AppError } from "../../utils/error";
import { getClient } from "../../utils/getClient";

import { adapterFor } from "./adapter";
import {
  allowMetadataDocumentClient,
  allowMetadataDocumentFetch,
} from "./approval";
import { metadataForClientRow } from "./clients";
import { loadKeys } from "./keys";
import { OAUTH_SCOPES } from "./scopes";

const DAY = 24 * 60 * 60;

export const OIDC_MOUNT_PATH = "/auth/oidc";

export const issuer = () => process.env.API_DOMAIN ?? "http://localhost:3000";

const clientRoot = async () =>
  (await getClient()).applicationUrl.replace(/\/+$/, "");

export const interactionUrl = async (uid: string) =>
  `${await clientRoot()}/auth/oauth/${uid}`;

const errorPageUrl = async (out: ErrorOut) => {
  const url = new URL(`${await clientRoot()}/auth/oauth/error`);
  url.searchParams.set("error", out.error);
  if (out.error_description) {
    url.searchParams.set("error_description", out.error_description);
  }
  return url.href;
};

const policy = () => {
  const base = interactionPolicy.base();
  base
    .get("login")
    ?.checks.add(
      new interactionPolicy.Check(
        "mirlo_session",
        "the Mirlo session is checked on every authorization",
        "login_required",
        (ctx) => !ctx.oidc.result?.login
      )
    );
  return base;
};

const findAccount = async (_ctx: unknown, sub: string) => {
  const id = Number(sub);
  if (!Number.isInteger(id)) {
    return undefined;
  }
  const user = await prisma.user.findFirst({
    where: { id },
    select: {
      name: true,
      email: true,
      disabledAt: true,
      emailConfirmationToken: true,
    },
  });
  if (!user || user.disabledAt) {
    return undefined;
  }
  return {
    accountId: sub,
    claims: () => ({
      sub,
      name: user.name ?? undefined,
      email: user.email,
      email_verified: !user.emailConfirmationToken,
    }),
  };
};

const buildProvider = async () => {
  const { jwks, cookieKeys } = await loadKeys();

  const provider = new Provider(issuer(), {
    adapter: adapterFor,
    findAccount,
    jwks,
    cookies: { keys: cookieKeys },
    claims: {
      openid: ["sub"],
      profile: ["name"],
      email: ["email", "email_verified"],
    },
    scopes: OAUTH_SCOPES,
    responseTypes: ["code"],
    pkce: { required: () => true },
    features: {
      devInteractions: { enabled: false },
      revocation: { enabled: true },
      rpInitiatedLogout: { enabled: false },
      clientIdMetadataDocument: {
        enabled: true,
        ack: "draft-02",
        allowFetch: allowMetadataDocumentFetch,
        allowClient: allowMetadataDocumentClient,
      },
    },
    interactions: {
      url: (_ctx, interaction) => interactionUrl(interaction.uid),
      policy: policy(),
    },
    renderError: async (ctx, out) => {
      ctx.status = 303;
      ctx.redirect(await errorPageUrl(out));
    },
    ttl: {
      AccessToken: 60 * 60,
      AuthorizationCode: 60,
      IdToken: 60 * 60,
      Interaction: 60 * 60,
      Session: 14 * DAY,
      Grant: 365 * DAY,
      RefreshToken: 30 * DAY,
    },
  });
  provider.proxy = true;
  provider.on("server_error", (_ctx, error) => {
    logger.error(`oidc-provider server error: ${error}`);
  });
  provider.on("grant.error", (ctx, error) => {
    logger.warn(
      `oidc-provider ${ctx.oidc.params?.grant_type} grant for ${ctx.oidc.client?.clientId} failed: ${error.message} (${(error as { error_detail?: string }).error_detail})`
    );
  });
  return provider;
};

let providerPromise: Promise<Provider> | undefined;

export const getProvider = () => {
  providerPromise ??= buildProvider().catch((e) => {
    providerPromise = undefined;
    throw e;
  });
  return providerPromise;
};

let callback: ReturnType<Provider["callback"]> | undefined;

export const oidcHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    callback ??= (await getProvider()).callback();
    callback(req, res);
  } catch (e) {
    next(e);
  }
};

export const discoveryAlias = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  req.url = "/.well-known/openid-configuration";
  req.originalUrl = `${OIDC_MOUNT_PATH}${req.url}`;
  return oidcHandler(req, res, next);
};

export const validateClientSettings = async (
  client: Parameters<typeof metadataForClientRow>[0] & {
    clientIdUrl: string | null;
  }
) => {
  if (client.clientIdUrl || client.redirectUris.length === 0) {
    return;
  }
  const metadata = metadataForClientRow(client);
  if (!metadata) {
    throw new AppError({
      httpCode: 400,
      description: "A client that keeps its key on a server needs a key",
    });
  }
  try {
    await (await getProvider()).Client.validate(metadata);
  } catch (e) {
    throw new AppError({
      httpCode: 400,
      description:
        (e as { error_description?: string }).error_description ??
        "Invalid OAuth settings",
    });
  }
};
