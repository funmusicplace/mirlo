import ContentPolicyConfirmationText from "components/common/ContentPolicyConfirmationText";
import FormCheckbox from "components/common/FormCheckbox";
import FormComponent from "components/common/FormComponent";
import React from "react";

const ContentPolicyCheckbox: React.FC<{ disabled?: boolean }> = ({
  disabled,
}) => {
  return (
    <FormComponent>
      <FormCheckbox
        keyName="confirmContentPolicy"
        description={
          <span>
            <ContentPolicyConfirmationText />
          </span>
        }
        disabled={disabled}
        required
      />
    </FormComponent>
  );
};

export default ContentPolicyCheckbox;
