import { css } from "@emotion/css";
import styled from "@emotion/styled";
import checkmark from "animations/lotties/checkmark.json";
import Box from "components/common/Box";
import Button from "components/common/Button";
import Checkbox from "components/common/FormCheckbox";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { useSpamChallenge } from "components/common/SpamChallenge";
import WidthContainer from "components/common/WidthContainer";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import api, { APIResponseError } from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { useSnackbar } from "state/SnackbarContext";
import { safeRedirect, withRedirect } from "utils/safeRedirect";

import { CLIENT_ROOT } from "../../constants";

const Lottie = React.lazy(() => import("lottie-react"));

type SignupInputs = {
  email: string;
  name: string;
  password: string;
  receiveMailingList: boolean;
  emailInvited: string;
  accountType: "listener" | "artist" | "label";
  promoCode: string;
  inviteToken: string;
};

type SignupErrorResponse = {
  requiresEmailVerification?: boolean;
  emailConfirmationExpired?: boolean;
  emailConfirmationExpiresAt?: string | null;
};

type PendingVerificationState = {
  email: string;
  accountType: SignupInputs["accountType"];
  emailConfirmationExpired: boolean;
  emailConfirmationExpiresAt: string | null;
};

type ResendVerificationResponse = {
  message: string;
  emailConfirmationExpiresAt: string | null;
};

const ArtistToggle = styled(FormComponent)`
  margin-top: 0rem;
  display: flex;
  flex-direction: row;
  align-items: stretch;

  input {
    border: 0;
    clip: rect(0 0 0 0);
    height: 1px;
    margin: -1px;
    overflow: hidden;
    padding: 0;
    position: absolute;
    width: 1px;
  }

  div {
    width: 50%;
    margin: 0 0.5rem 0 0;
    border: 1px solid var(--mi-lighten-x-background-color);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  input:checked + label {
    background-color: var(--mi-info-background-color);
  }

  label {
    text-align: center;
    display: block;
    padding: 0.75rem;
    transition: 0.5s background-color;
    display: flex;
    align-items: center;
    height: 100%;
    cursor: pointer;
    border: 2px solid var(--mi-white);
  }

  input:focus-visible + label {
    outline: 5px auto Highlight;
    outline: 5px auto -webkit-focus-ring-color;
  }
`;

function Index() {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "signUp" });
  const [search] = useSearchParams();
  const snackbar = useSnackbar();
  const { isClosedToPublicArtistSignup } = useInstanceSettings();
  const errorHandler = useErrorHandler();
  const invitedBy = search.get("invitedBy");
  const accountType = search.get("accountType");
  const redirect = safeRedirect(search.get("redirect"));
  const [hasRegistered, setHasRegistered] = React.useState(false);
  const [accountIncomplete, setAccountIncomplete] = React.useState(false);
  const {
    challenge: spamChallenge,
    token: cfTurnstile,
    reset: resetSpamChallenge,
  } = useSpamChallenge("mb-4");
  const methods = useForm<SignupInputs>({
    defaultValues: {
      email: search.get("email") ?? "",
      inviteToken: search.get("inviteToken") ?? "",
      accountType:
        accountType === "artist"
          ? "artist"
          : accountType === "label"
            ? "label"
            : "listener",
      promoCode: search.get("promo") ?? "",
      emailInvited: search.get("email") ?? "",
    },
  });
  const [isLoading, setIsLoading] = React.useState(false);
  const [pendingVerification, setPendingVerification] =
    React.useState<PendingVerificationState | null>(null);
  const [isResendingVerification, setIsResendingVerification] =
    React.useState(false);
  const formattedVerificationExpiration = React.useMemo(() => {
    if (!pendingVerification?.emailConfirmationExpiresAt) {
      return null;
    }

    const date = new Date(pendingVerification.emailConfirmationExpiresAt);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }, [pendingVerification?.emailConfirmationExpiresAt]);
  const { register, handleSubmit } = methods;

  const onSubmit = React.useCallback(
    async (data: SignupInputs) => {
      setIsLoading(true);
      try {
        setPendingVerification(null);
        await api.post(
          "signup",
          {
            ...data,
            receiveMailingList: !!data.receiveMailingList,
            client: CLIENT_ROOT,
            cfTurnstile: cfTurnstile.current,
            language: i18n.resolvedLanguage,
            redirect,
          },
          {
            credentials: undefined,
          }
        );
        setHasRegistered(true);
        snackbar(t("success"), { type: "success" });
      } catch (e) {
        resetSpamChallenge();
        if (e instanceof APIResponseError) {
          const errorBody = e.body as SignupErrorResponse | undefined;
          if (errorBody?.requiresEmailVerification) {
            setPendingVerification({
              email: data.email,
              accountType: data.accountType,
              emailConfirmationExpired:
                errorBody.emailConfirmationExpired ?? false,
              emailConfirmationExpiresAt:
                errorBody.emailConfirmationExpiresAt ?? null,
            });
            snackbar(t("pendingVerificationSnackbar", { email: data.email }), {
              type: "warning",
            });
            return;
          }
        }
        if ((e as Error).message.includes("incomplete")) {
          await api.post("password-reset/initiate", {
            ...data,
            accountIncomplete: true,
            redirectClient: CLIENT_ROOT + "/password-reset",
          });
          snackbar(t("checkEmailContinueSignup"), {
            type: "success",
          });
          setAccountIncomplete(true);
          setHasRegistered(true);
        } else {
          errorHandler(e);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [errorHandler, snackbar, t, i18n, resetSpamChallenge, redirect, cfTurnstile]
  );

  const handleResendVerification = React.useCallback(async () => {
    if (!pendingVerification) {
      return;
    }

    setIsResendingVerification(true);
    try {
      const response = await api.post<
        {
          email: string;
          client: string;
          accountType: SignupInputs["accountType"];
          redirect?: string;
        },
        ResendVerificationResponse
      >("resend-verification-email", {
        email: pendingVerification.email,
        client: CLIENT_ROOT,
        accountType: pendingVerification.accountType,
        redirect,
      });
      snackbar(
        t("pendingVerificationResent", { email: pendingVerification.email }),
        {
          type: "success",
        }
      );
      setPendingVerification((prev) =>
        prev
          ? {
              ...prev,
              emailConfirmationExpired: false,
              emailConfirmationExpiresAt:
                response.emailConfirmationExpiresAt ?? null,
            }
          : prev
      );
    } catch (error) {
      errorHandler(error);
    } finally {
      setIsResendingVerification(false);
    }
  }, [errorHandler, pendingVerification, snackbar, t, redirect]);

  if (accountIncomplete) {
    return (
      <Box
        className={css`
          margin: 0 auto;
          max-width: 320px;
          text-align: center;
        `}
      >
        <p>{t("accountIncomplete")}</p>
      </Box>
    );
  }

  if (hasRegistered) {
    return (
      <Box
        className={css`
          margin: 2rem auto;
          max-width: 320px;
          text-align: center;
          font-size: 1rem;
          display: flex;
          justify-content: center;
          align-items: center;
          flex-direction: column;
          gap: 1rem;
        `}
      >
        <React.Suspense fallback={null}>
          <Lottie
            animationData={checkmark}
            loop={false}
            width={100}
            style={{ width: 100, height: 100 }}
            height={100}
          />
        </React.Suspense>
        <p>{t("hasRegistered")}</p>
      </Box>
    );
  }

  return (
    <FormProvider {...methods}>
      <WidthContainer variant="small">
        <form
          className={css`
            max-width: 320px;
            margin: 2rem auto;
            display: flex;
            text-align: left;
            flex-direction: column;
          `}
          onSubmit={handleSubmit(onSubmit)}
        >
          <h1>{t("register")}</h1>
          {invitedBy && (
            <Box
              className={css`
                margin: 0.75rem auto 1rem;
                max-width: 320px;
                text-align: center;
              `}
              variant="info"
            >
              {t(
                accountType === "artist"
                  ? "invitedByAsArtist"
                  : "invitedByAsListener",
                {
                  name: invitedBy,
                }
              )}
            </Box>
          )}
          {pendingVerification && (
            <Box
              variant={
                pendingVerification.emailConfirmationExpired
                  ? "warning"
                  : "info"
              }
              className={css`
                display: flex;
                flex-direction: column;
                gap: 0.75rem;
              `}
            >
              <div>
                <p>
                  {t("pendingVerificationMessage", {
                    email: pendingVerification.email,
                  })}
                </p>
                <p>{t("pendingVerificationInstructions")}</p>
                {pendingVerification.emailConfirmationExpired ? (
                  <p>{t("pendingVerificationExpired")}</p>
                ) : formattedVerificationExpiration ? (
                  <p>
                    {t("pendingVerificationExpiresAt", {
                      date: formattedVerificationExpiration,
                    })}
                  </p>
                ) : null}
              </div>
              <Button
                onClick={handleResendVerification}
                disabled={isResendingVerification}
                isLoading={isResendingVerification}
              >
                {t("pendingVerificationResendButton")}
              </Button>
            </Box>
          )}
          <FormComponent>
            <label htmlFor="input-email">{t("email")}</label>
            <InputEl
              autoComplete="true"
              id="input-email"
              required
              type="email"
              {...register("email")}
            />
          </FormComponent>
          <FormComponent>
            <label htmlFor="input-password">{t("password")}</label>
            <InputEl
              id="input-password"
              required
              type="password"
              {...register("password")}
            />
          </FormComponent>

          {!isClosedToPublicArtistSignup && (
            <>
              <fieldset>
                <legend className="font-bold mbe-[1rem]">{t("howUse")}</legend>
                <ArtistToggle>
                  <div>
                    <input
                      aria-describedby="hint-account-type"
                      id="input-account-type-listener"
                      required
                      type="radio"
                      value="listener"
                      {...register("accountType")}
                    />
                    <label htmlFor="input-account-type-listener">
                      {t("imJustHereToListen")}
                    </label>
                  </div>
                  <div>
                    <input
                      aria-describedby="hint-account-type"
                      id="input-account-type-artist"
                      required
                      type="radio"
                      value="artist"
                      {...register("accountType")}
                    />
                    <label htmlFor="input-account-type-artist">
                      {t("shareMyMusic")}
                    </label>
                  </div>
                </ArtistToggle>
              </fieldset>

              <small
                className={css`
                  margin-bottom: 1rem;
                `}
                id="hint-account-type"
              >
                {t("alwaysCreateLater")}
              </small>
            </>
          )}

          <FormComponent>
            <Checkbox
              keyName="receiveMailingList"
              description={t("receiveMailingList")}
            />
          </FormComponent>
          <InputEl type="hidden" {...register("promoCode")} />
          <InputEl type="hidden" {...register("inviteToken")} />
          <InputEl type="hidden" {...register("emailInvited")} />

          <div
            className={css`
              margin-bottom: 0.5rem;
            `}
          >
            <Trans
              t={t}
              i18nKey="termsAndPrivacy"
              components={{
                terms: <Link to="/pages/terms"></Link>,
                privacy: <Link to="/pages/privacy"></Link>,
                cookie: <Link to="/pages/cookie-policy"></Link>,
              }}
            />{" "}
          </div>
          {spamChallenge}
          <Button
            className={css`
              margin-top: 1rem;
            `}
            type="submit"
            isLoading={isLoading}
          >
            {t("signUpButton")}
          </Button>
        </form>
        <Link
          to={withRedirect("/login", redirect)}
          className={css`
            margin: 0 auto;
            display: inline-block;
            margin-top: 1rem;
          `}
        >
          {t("logIn")}
        </Link>
        <img
          alt=""
          src="/static/images/blackbird.png"
          className={css`
            width: 100%;
            padding: 4rem 0;
          `}
        />
      </WidthContainer>
    </FormProvider>
  );
}

export default Index;
