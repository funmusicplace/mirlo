import Button from "components/common/Button";
import ProfileUrlField from "components/ProfileSetup/ProfileUrlField";
import { useCreateListenerProfileMutation } from "queries";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import useErrorHandler from "services/useErrorHandler";

const ListenerSlugForm: React.FC<{
  id: string;
  label: string;
  submitLabel: string;
  submitIcon?: React.ReactElement;
  currentName?: string;
  onCreated: (profile: Artist) => void;
  children?: React.ReactNode;
}> = ({
  id,
  label,
  submitLabel,
  submitIcon,
  currentName,
  onCreated,
  children,
}) => {
  const errorHandler = useErrorHandler();
  const methods = useForm<{ urlSlug: string }>({
    defaultValues: { urlSlug: "" },
  });
  const { mutateAsync: create, isPending } = useCreateListenerProfileMutation();

  const onSubmit = methods.handleSubmit(async ({ urlSlug }) => {
    try {
      onCreated(await create({ urlSlug }));
    } catch (e) {
      errorHandler(e);
    }
  });

  return (
    <FormProvider {...methods}>
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        {children}
        <ProfileUrlField id={id} label={label} currentName={currentName} />
        <Button type="submit" isLoading={isPending} endIcon={submitIcon}>
          {submitLabel}
        </Button>
      </form>
    </FormProvider>
  );
};

export default ListenerSlugForm;
