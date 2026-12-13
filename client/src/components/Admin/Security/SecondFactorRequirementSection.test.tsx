import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

const ask = vi.fn();
vi.mock("utils/useConfirm", () => ({
  useConfirm: () => ({ ask }),
}));

import SecondFactorRequirementSection from "./SecondFactorRequirementSection";

describe("SecondFactorRequirementSection", () => {
  test("describes what the switch shows while asking to confirm", async () => {
    ask.mockReturnValue(new Promise(() => {}));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SecondFactorRequirementSection required={false} />
      </QueryClientProvider>
    );

    expect(screen.getByText("requirementOff")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch"));

    expect(ask).toHaveBeenCalledWith("confirmTurnOnRequirement");
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByText("requirementOn")).toBeInTheDocument();
  });
});
