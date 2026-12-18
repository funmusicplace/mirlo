import { ArtistButton } from "components/Artist/ArtistButtons";
import Button from "components/common/Button";
import { FixedButton } from "components/common/FixedButton";
import LogInForm from "components/common/LogInForm";
import Modal from "components/common/Modal";
import React from "react";
import { useTranslation } from "react-i18next";
import { IoIosHeart, IoIosHeartEmpty } from "react-icons/io";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";

const WishlistToggle: React.FC<{
  endpoint: string;
  bodyKey: "favorite" | "wishlist";
  isWishlisted: (user: LoggedInUser) => boolean;
  addLabel: string;
  removeLabel: string;
  collapse?: boolean;
  variant?: "compact" | "artist" | "fixed" | "icon";
}> = ({
  endpoint,
  bodyKey,
  isWishlisted,
  addLabel,
  removeLabel,
  collapse,
  variant = "compact",
}) => {
  const { user, refreshLoggedInUser } = useAuthContext();
  const errorHandler = useErrorHandler();
  const { t: tLogIn } = useTranslation("translation", { keyPrefix: "logIn" });

  const [isInWishlist, setIsInWishlist] = React.useState(
    !!user && isWishlisted(user)
  );
  const [isLogInModalOpen, setIsLogInModalOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (user === undefined) {
      return;
    }

    setIsInWishlist(!!user && isWishlisted(user));
  }, [isWishlisted, user]);

  const openLoginModal = React.useCallback(() => {
    setIsLogInModalOpen(true);
  }, []);

  const closeLoginModal = React.useCallback(() => {
    setIsLogInModalOpen(false);
  }, []);

  const onClick = React.useCallback(async () => {
    if (user === undefined || isSubmitting) {
      return;
    }

    if (!user) {
      openLoginModal();
      return;
    }

    const nextState = !isInWishlist;

    try {
      setIsSubmitting(true);
      await api.post(endpoint, { [bodyKey]: nextState });
      setIsInWishlist(nextState);
      refreshLoggedInUser();
    } catch (error) {
      errorHandler(error);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    bodyKey,
    endpoint,
    errorHandler,
    isInWishlist,
    isSubmitting,
    openLoginModal,
    refreshLoggedInUser,
    user,
  ]);

  const buttonLabel = isInWishlist ? removeLabel : addLabel;

  const icon = isInWishlist ? <IoIosHeart /> : <IoIosHeartEmpty />;
  const commonProps = {
    onClick,
    "aria-label": buttonLabel,
    title: buttonLabel,
    disabled: user === undefined || isSubmitting,
  };
  const buttonProps = {
    ...commonProps,
    className: "wishlist",
    startIcon: icon,
  };

  return (
    <>
      {variant === "artist" && <ArtistButton {...buttonProps} />}
      {variant === "icon" && <Button {...buttonProps} />}
      {variant === "fixed" && (
        <FixedButton
          {...commonProps}
          className="wishlist max-md:justify-center!"
          endIcon={icon}
          rounded
          size="compact"
        />
      )}
      {variant === "compact" && (
        <Button size="compact" variant="transparent" {...buttonProps}>
          {!collapse && buttonLabel}
        </Button>
      )}

      {!user && (
        <Modal
          open={isLogInModalOpen}
          onClose={closeLoginModal}
          size="small"
          title={tLogIn("logIn") ?? ""}
        >
          <LogInForm afterLogIn={closeLoginModal} />
        </Modal>
      )}
    </>
  );
};

export default WishlistToggle;
