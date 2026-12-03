import styled from "@emotion/styled";

import { bp } from "../../constants";

const FormSection = styled.div`
  padding: 2.5rem 0;
  border-bottom: 1px solid var(--mi-tint-x-color);

  & > :last-child,
  & > :last-child > :last-child {
    margin-bottom: 0;
  }

  @media (max-width: ${bp.medium}px) {
    padding: 2rem 0;
  }
`;

export default FormSection;
