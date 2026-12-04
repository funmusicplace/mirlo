import { render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, test, vi } from "vitest";

import LookBackStep from "./LookBackStep";
import type { Candidate } from "./yearGridCandidates";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "pt_BR", resolvedLanguage: "pt_BR" },
  }),
}));

const candidate = {
  id: 1,
  name: "Tidal Hours",
  item: {},
  paid: true,
  sources: ["purchase"],
  plays: 0,
  firstAt: "2026-03-04T00:00:00Z",
  lastAt: "2026-03-04T00:00:00Z",
} as unknown as Candidate;

describe("LookBackStep", () => {
  test("names months for locales stored with an underscore", () => {
    render(
      <LookBackStep
        year={2026}
        candidates={[candidate]}
        kept={[]}
        onToggle={vi.fn()}
        onKeepAll={vi.fn()}
      />
    );
    expect(screen.getByRole("heading", { name: "março" })).toBeInTheDocument();
  });
});
