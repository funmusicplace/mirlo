import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  test("keeps at most 30", async () => {
    const candidates = Array.from({ length: 40 }, (_, i) => ({
      ...candidate,
      id: i + 1,
    }));
    const onKeepAll = vi.fn();
    render(
      <LookBackStep
        year={2026}
        candidates={candidates}
        kept={candidates.slice(0, 30).map((c) => c.id)}
        onToggle={vi.fn()}
        onKeepAll={onKeepAll}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: "keepEverything" })
    );
    expect(onKeepAll.mock.calls[0][0]).toHaveLength(30);
    expect(
      screen
        .getAllByRole("button", { pressed: false })
        .every((b) => b.hasAttribute("disabled"))
    ).toBe(true);
  });
});
