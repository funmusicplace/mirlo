import AdminPageContainer from "components/Admin/AdminPageContainer";
import Box from "components/common/Box";
import Button from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { SelectEl } from "components/common/Select";
import TextEditor from "components/common/TextEditor";
import React from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";
import { useConfirm } from "utils/useConfirm";

interface FormData {
  content: string;
  title: string;
  sendToOption: "emails" | "allArtists";
  sendTo: string;
}

const Index = () => {
  const { ask } = useConfirm();

  const snackbar = useSnackbar();
  const methods = useForm<FormData>();
  const { register, watch, reset, formState } = methods;
  const isSending = React.useRef(false);
  const [sent, setSent] = React.useState<{
    count: number;
    title: string;
  } | null>(null);

  const sendToOption = watch("sendToOption");

  const updateSettings = React.useCallback(
    async (data: FormData) => {
      if (isSending.current) {
        return;
      }
      isSending.current = true;
      try {
        const ok = await ask(
          "Are you sure you want to send this to these users? With great power comes great responsibility."
        );
        if (!ok) {
          return;
        }
        const { result } = await api.post<
          FormData,
          { result: { sentTo: number } }
        >("admin/send-email", data);
        setSent({ count: result.sentTo, title: data.title });
        reset();
        snackbar(`Sent email to ${result.sentTo} users!`, { type: "success" });
      } catch (e) {
        console.error(e);
        snackbar("Oops something went wrong", { type: "warning" });
      } finally {
        isSending.current = false;
      }
    },
    [ask, reset, snackbar]
  );

  if (sent) {
    return (
      <AdminPageContainer variant="medium">
        <h2>Send Email</h2>
        <Box variant="success">
          <p>
            {sent.title ? `"${sent.title}" was` : "The email was"} queued for{" "}
            {sent.count} users.
          </p>
        </Box>
        <Button className="mt-4" onClick={() => setSent(null)}>
          Write another email
        </Button>
      </AdminPageContainer>
    );
  }

  return (
    <AdminPageContainer variant="medium">
      <h2>Send Email</h2>
      <FormProvider {...methods}>
        <FormComponent>
          <label>Send to</label>
          <SelectEl {...register("sendToOption")}>
            <option value="emails">Individual Emails</option>
            <option value="allArtists">All artists</option>
          </SelectEl>
        </FormComponent>
        {sendToOption === "emails" && (
          <FormComponent>
            <label>Emails:</label>
            <InputEl {...register("sendTo")} />
          </FormComponent>
        )}
        <FormComponent>
          <label>Title</label>
          <InputEl {...register("title")} />
        </FormComponent>
        <form onSubmit={methods.handleSubmit(updateSettings)}>
          <Controller
            name="content"
            render={({ field: { onChange, value } }) => {
              return (
                <TextEditor
                  onChange={(val: any) => {
                    onChange(val);
                  }}
                  value={value}
                />
              );
            }}
          />
          <Button
            type="submit"
            className="mt-4"
            isLoading={formState.isSubmitting}
            disabled={formState.isSubmitting}
          >
            {formState.isSubmitting ? "Sending…" : "Send email"}
          </Button>
        </form>
      </FormProvider>
    </AdminPageContainer>
  );
};

export default Index;
