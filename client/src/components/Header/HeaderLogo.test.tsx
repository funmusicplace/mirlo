import { fireEvent, render } from "@testing-library/react";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import HeaderLogo from "./HeaderLogo";

vi.mock("queries/instanceSettings", () => ({
  useInstanceSettings: vi.fn(),
}));

const logo = { url: "/main.svg", width: 120, height: 40 };
const mobileLogo = { url: "/compact.png", width: 40, height: 40 };

const renderHeader = (settings: Partial<InstanceSettings> = {}) => {
  vi.mocked(useInstanceSettings, { partial: true }).mockReturnValue({
    name: "Nightjar",
    logo,
    mobileLogo,
    ...settings,
  });
  const { container } = render(
    <MemoryRouter>
      <HeaderLogo />
    </MemoryRouter>
  );
  return () => container.querySelector('[class~="md:hidden"]');
};

describe("HeaderLogo", () => {
  test("uses the compact logo on small screens by default", () => {
    const mobile = renderHeader();
    expect(mobile()).toHaveAttribute("src", mobileLogo.url);
  });

  test("uses the main logo and its fallback when the compact logo is favicon-only", () => {
    const mobile = renderHeader({ mobileLogoFaviconOnly: true });
    expect(mobile()).toHaveAttribute("src", logo.url);

    fireEvent.error(mobile()!);
    expect(mobile()).toHaveTextContent("Nightjar");
  });
});
