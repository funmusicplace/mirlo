import prisma from "@mirlo/prisma";
import { Prisma, ProfileType } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { TokenExpiredError } from "jsonwebtoken";
import passport from "passport";
import passportJWT, { JwtFromRequestFunction } from "passport-jwt";

import logger from "../logger";
import {
  canUserEditProfile,
  findProfileIdForURLSlug,
  whereForAllProfilesUserCanAddReleasesFor,
  whereForAllProfilesUserCanEdit,
} from "../utils/artist";
import { AppError } from "../utils/error";
import { isAdminSecondFactorRequired } from "../utils/mfa/requirement";
import { isSecondFactorFresh } from "../utils/mfa/session";
import {
  doesMerchBelongToUser,
  doesMerchPurchaseBelongToUser,
  doesTrackGroupBelongToUser,
} from "../utils/ownership";
import {
  assertProfileHasCapability,
  ProfileCapability,
} from "../utils/profileCapabilities";
import { getSiteSettings } from "../utils/settings";

import { assertLoggedIn } from "./getLoggedInUser";
import { hasScope, rejectBearer, resolveBearer } from "./oauth";

const JWTStrategy = passportJWT.Strategy;

const secret = process.env.JWT_SECRET;

const LAST_SEEN_RESOLUTION_MS = 60 * 60 * 1000;

const cookieExtractor: JwtFromRequestFunction = (req) => {
  let jwt = null;

  if (req && req.cookies) {
    jwt = req.cookies["jwt"];
  }

  return jwt;
};

passport.use(
  "jwt",
  new JWTStrategy(
    {
      jwtFromRequest: cookieExtractor,
      secretOrKey: secret ?? "",
    },
    async (jwtPayload, done) => {
      const { expiration, email, id } = jwtPayload;

      if (Date.now() > expiration) {
        logger.info("token expired");
        return done("Unauthorized", false);
      }
      if (!email || !id) {
        return done(null, false);
      }
      const foundUser = await prisma.user.findFirst({
        where: {
          id,
          email,
        },
      });

      if (
        !foundUser ||
        foundUser.disabledAt ||
        (jwtPayload.tokenVersion ?? 0) !== foundUser.tokenVersion
      ) {
        return done(null, false);
      }
      if (
        !foundUser.lastSeenAt ||
        Date.now() - foundUser.lastSeenAt.getTime() > LAST_SEEN_RESOLUTION_MS
      ) {
        await prisma.user.update({
          where: { id: foundUser.id },
          data: { lastSeenAt: new Date() },
        });
      }
      return done(null, {
        ...jwtPayload,
        isAdmin:
          foundUser.isAdmin &&
          (isSecondFactorFresh(jwtPayload.mfaAt) ||
            !(await isAdminSecondFactorRequired())),
        isLabelAccount: foundUser?.isLabelAccount,
        canCreateArtists: foundUser?.canCreateArtists,
        featureFlags: foundUser.featureFlags,
        language: foundUser?.language,
      });
    }
  )
);

export const cookieUserLoggedInWithoutRedirect = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  passport.authenticate(
    "jwt",
    { session: false },
    (err?: unknown, user?: Express.User, info?: any) => {
      if (err instanceof TokenExpiredError) {
        return res.status(401).json({ error: info.message });
      }
      if (err) {
        return next(err);
      }
      if (!user) {
        return next();
      }
      req.user = user;
      return next();
    }
  )(req, res, next);
};

const cookieUserAuthenticated = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  passport.authenticate(
    "jwt",
    { session: false },
    (err?: unknown, user?: Express.User, info?: any) => {
      if (err instanceof TokenExpiredError) {
        return res.status(401).json({ error: info.message });
      }
      if (err) {
        logger.info(`failed user authentication check ${err}`);
        return res.status(401).json({ error: "Unauthorized" });
      }
      if (!user) {
        logger.info(`user not authenticated`);
        return res.status(401).json({ error: "Unauthorized" });
      }
      req.user = user;
      return next();
    }
  )(req, res, next);
};

const withBearer =
  (
    cookieMiddleware: (req: Request, res: Response, next: NextFunction) => void,
    {
      required,
      apps,
      scope = "api",
    }: { required: boolean; apps: "reads" | "all" | "none"; scope?: string }
  ) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const bearer = await resolveBearer(req);
      if (bearer.status === "none") {
        return cookieMiddleware(req, res, next);
      }
      if (bearer.status === "invalid") {
        return rejectBearer(res, next, "invalid_token");
      }
      req.oauth = bearer.oauth;
      const isRead = ["GET", "HEAD"].includes(req.method);
      if (apps === "none" || (apps === "reads" && !isRead)) {
        throw new AppError({
          httpCode: 403,
          description: "This can only be done while signed in on the site",
        });
      }
      if (!hasScope(req, scope)) {
        return required
          ? rejectBearer(res, next, "insufficient_scope", scope)
          : next();
      }
      req.user = bearer.user;
      return next();
    } catch (e) {
      next(e);
    }
  };

export const userLoggedInWithoutRedirect = withBearer(
  cookieUserLoggedInWithoutRedirect,
  { required: false, apps: "reads" }
);

export const userOrAppLoggedInWithoutRedirect = withBearer(
  cookieUserLoggedInWithoutRedirect,
  { required: false, apps: "all" }
);

export const userAuthenticated = withBearer(cookieUserAuthenticated, {
  required: true,
  apps: "reads",
});

export const userOrAppAuthenticated = withBearer(cookieUserAuthenticated, {
  required: true,
  apps: "all",
});

export const siteUserAuthenticated = withBearer(cookieUserAuthenticated, {
  required: true,
  apps: "none",
});

export const userAuthenticatedWithScope = (scope: string) =>
  withBearer(cookieUserAuthenticated, { required: true, apps: "all", scope });

export const userHasPermission = (role: "admin" | "owner") => {
  return (req: Request, res: Response, next: NextFunction) => {
    const { userId } = req.params as unknown as { userId: string };
    const loggedInUser = req.user;
    if (!loggedInUser) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    // FIXME: this just checks that the user id in the url belongs to the user
    //
    if (
      role === "owner" &&
      Number(userId) !== loggedInUser.id &&
      !loggedInUser.isAdmin
    ) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (role === "admin" && !loggedInUser.isAdmin) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    return next();
  };
};

type CreationRights = Pick<
  Express.User,
  "canCreateArtists" | "isAdmin" | "isLabelAccount"
>;

const DEFCON_SIGNUP_CLOSED = "This server has temporarily closed sign-ups";
const DEFCON_PUBLISHING_PAUSED =
  "Publishing is temporarily paused on this server.";
const ARTIST_SIGNUP_INVITE_ONLY =
  "Your instance administrator needs to invite you to become an artist.";

const hasCreationRights = (user: CreationRights) =>
  !!(user.canCreateArtists || user.isAdmin || user.isLabelAccount);

const needsArtistSignup = (profileType?: ProfileType) =>
  profileType !== "LISTENER";

export const creationBlockedReason = async (
  user: CreationRights
): Promise<string | null> => {
  if (hasCreationRights(user)) {
    return null;
  }

  const settings = await getSiteSettings();
  if (settings.defconLevel === 2) {
    return DEFCON_SIGNUP_CLOSED;
  }

  if (settings.isClosedToPublicArtistSignup) {
    return ARTIST_SIGNUP_INVITE_ONLY;
  }
  return null;
};

const publishingBlockedReason = async (
  user: CreationRights,
  profileType?: ProfileType
): Promise<string | null> => {
  if (hasCreationRights(user)) {
    return null;
  }

  const settings = await getSiteSettings();
  if (settings.defconLevel === 2) {
    return DEFCON_PUBLISHING_PAUSED;
  }

  if (settings.isClosedToPublicArtistSignup && needsArtistSignup(profileType)) {
    return ARTIST_SIGNUP_INVITE_ONLY;
  }
  return null;
};

export const canUserCreateProfiles = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const loggedInUser = req.user;

  if (!loggedInUser) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const blocked = await creationBlockedReason(loggedInUser);
  if (blocked) {
    return res.status(403).json({ error: blocked });
  }
  return next();
};

const profileIdParam = (req: Request) =>
  (req.params as { profileId?: string; artistId?: string }).profileId ??
  req.params.artistId;

export const PUBLISHING_RIGHTS_PROFILE_SELECT = {
  type: true,
  user: {
    select: {
      canCreateArtists: true,
      isAdmin: true,
      isLabelAccount: true,
    },
  },
} satisfies Prisma.ProfileSelect;

const findProfileForCapabilityCheck = async (slug?: string) => {
  if (!slug) {
    return null;
  }
  const profileId = await findProfileIdForURLSlug(slug);
  if (!profileId) {
    return null;
  }
  return prisma.profile.findFirst({
    where: { id: profileId },
    select: PUBLISHING_RIGHTS_PROFILE_SELECT,
  });
};

export const assertPublishingAllowed = async (
  user: CreationRights,
  profile: { type: ProfileType; user: CreationRights } | null
) => {
  const blocked = await publishingBlockedReason(user, profile?.type);
  if (!blocked) {
    return;
  }
  if (profile && !(await publishingBlockedReason(profile.user, profile.type))) {
    return;
  }
  throw new AppError({ httpCode: 403, description: blocked });
};

export const requireProfileCapability =
  (capability: ProfileCapability) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    const profile = await findProfileForCapabilityCheck(profileIdParam(req));
    if (profile) {
      assertProfileHasCapability(profile.type, capability);
    }
    next();
  };

export const canUserPublish = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  assertLoggedIn(req);
  const profile = await findProfileForCapabilityCheck(profileIdParam(req));
  await assertPublishingAllowed(req.user, profile);
  next();
};

export const canUserEditPublishedPost = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  assertLoggedIn(req);
  const post = await prisma.post.findFirst({
    where: { id: Number(req.params.postId) },
    select: {
      isDraft: true,
      profile: { select: PUBLISHING_RIGHTS_PROFILE_SELECT },
    },
  });
  if (post && !post.isDraft) {
    await assertPublishingAllowed(req.user, post.profile);
  }
  next();
};

export const profileEditableByUser = async (
  profileId: string | number,
  user: Express.User
) => {
  try {
    if (!profileId) {
      throw new AppError({
        description: "Artist ID is required",
        httpCode: 400,
      });
    }
    const castProfileId = await findProfileIdForURLSlug(profileId);
    const loggedInUser = user;

    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      const canEdit = await canUserEditProfile(
        Number(castProfileId),
        loggedInUser
      );

      if (!canEdit) {
        throw new AppError({
          description:
            "Artist not found or user does not have permission to edit",
          httpCode: 404,
        });
      }
    }
    return true;
  } catch (e) {
    throw e;
  }
};

export const profileBelongsToLoggedInUser = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const profileId = profileIdParam(req);

  const profileEditableByUserResult = await profileEditableByUser(
    profileId,
    req.user as Express.User
  );

  if (profileEditableByUserResult) {
    return next();
  }
  throw new AppError({
    description: "Artist not found or user does not have permission to edit",
    httpCode: 404,
  });
};

export const profileOwnedByLoggedInUser = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const profileId = profileIdParam(req);
  const loggedInUser = req.user;

  if (!loggedInUser) {
    throw new AppError({ description: "Not logged in user", httpCode: 401 });
  }

  const castProfileId = await findProfileIdForURLSlug(profileId);
  const profile = castProfileId
    ? await prisma.profile.findFirst({
        where: { id: castProfileId },
        select: { userId: true },
      })
    : null;

  if (!profile) {
    throw new AppError({ description: "Artist not found", httpCode: 404 });
  }

  if (profile.userId !== loggedInUser.id && !loggedInUser.isAdmin) {
    throw new AppError({
      description: "Only the owner of this artist can do this",
      httpCode: 403,
    });
  }

  return next();
};

export const fundraiserBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { fundraiserId } = req.params as unknown as {
    fundraiserId: string;
  };

  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      const fundraiser = await prisma.fundraiser.findFirst({
        where: {
          id: Number(fundraiserId),
        },
        select: { profileId: true },
      });
      if (
        !fundraiser ||
        !(await canUserEditProfile(fundraiser.profileId, loggedInUser))
      ) {
        throw new AppError({
          description: "Fundraiser does not exist",
          httpCode: 404,
        });
      }
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export const trackGroupBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { trackGroupId } = req.params as unknown as {
    trackGroupId: string;
  };

  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      await doesTrackGroupBelongToUser(Number(trackGroupId), loggedInUser);
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export const contentBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      if (loggedInUser.isAdmin) {
        return next();
      }
      const content = await prisma.downloadableContent.findFirst({
        where: {
          id: req.params.contentId,
        },
        include: {
          trackGroups: {
            where: {
              trackGroup: {
                profile: whereForAllProfilesUserCanEdit(loggedInUser.id),
              },
            },
          },
          merch: {
            where: {
              merch: {
                profile: whereForAllProfilesUserCanEdit(loggedInUser.id),
              },
            },
          },
        },
      });
      if (!content) {
        throw new AppError({
          description: "Content does not exist",
          httpCode: 404,
        });
      }
      if (content.trackGroups.length === 0 && content.merch.length === 0) {
        throw new AppError({
          description: "Content does not belong to user",
          httpCode: 403,
        });
      }
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export const merchBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { merchId } = req.params as unknown as {
    merchId: string;
  };

  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      await doesMerchBelongToUser(merchId, loggedInUser);
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export const merchPurchaseBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { purchaseId } = req.params as unknown as {
    purchaseId: string;
  };

  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      await doesMerchPurchaseBelongToUser(purchaseId, loggedInUser);
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export const trackBelongsToLoggedInUser = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { trackId } = req.params as unknown as {
    trackId: string;
  };

  const loggedInUser = req.user;

  try {
    if (!loggedInUser) {
      throw new AppError({
        description: "Not logged in user",
        httpCode: 401,
      });
    } else {
      if (loggedInUser.isAdmin) {
        return next();
      }
      const track = await prisma.track.findFirst({
        where: {
          trackGroup: {
            profile: whereForAllProfilesUserCanAddReleasesFor(loggedInUser.id),
          },
          id: Number(trackId),
        },
      });

      if (!track) {
        throw new AppError({
          description: "Track does not exist or does not belong to user",
          httpCode: 400,
        });
      }
    }
  } catch (e) {
    return next(e);
  }
  return next();
};

export default passport;
