import styled from "@emotion/styled";
import { useFormContext } from "react-hook-form";

import { InputEl } from "./Input";

export const CheckBoxLabel = styled.label`
  display: flex;
  gap: 0.5rem;
  padding: 0.25rem 0;
  align-items: flex-start;
  font-size: 1rem;
  line-height: 1.5rem;
  input[type="checkbox"] {
    flex-shrink: 0;
    width: 1rem;
    height: 1rem;
    margin: 0.25rem 0 0;
  }
`;

const FormCheckbox: React.FC<{
  idPrefix?: string;
  keyName: string;
  description: string | React.ReactNode;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
}> = ({ keyName, description, hint, disabled, idPrefix = "", required }) => {
  const { register } = useFormContext();
  const hintId = `hint-${idPrefix}${keyName}`;

  return (
    <div>
      <CheckBoxLabel htmlFor={idPrefix + keyName}>
        <InputEl
          id={idPrefix + keyName}
          type="checkbox"
          {...register(keyName)}
          disabled={disabled}
          required={required}
          aria-describedby={hint ? hintId : undefined}
        />
        {description}
      </CheckBoxLabel>
      {hint && (
        <small
          id={hintId}
          className="block text-(--mi-secondary-text-color) mt-1 ml-6"
        >
          {hint}
        </small>
      )}
    </div>
  );
};

export default FormCheckbox;
