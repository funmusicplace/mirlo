import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { describe, expect, test, vi } from "vitest";

import InlineEditCell from "./InlineEditCell";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const errorHandler = vi.fn();
vi.mock("services/useErrorHandler", () => ({
  default: () => errorHandler,
}));

vi.mock("components/Artist/ArtistButtons", () => ({
  ArtistButton: ({
    children,
    onlyIcon: _onlyIcon,
    startIcon: _startIcon,
    isLoading: _isLoading,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    onlyIcon?: boolean;
    startIcon?: React.ReactNode;
    isLoading?: boolean;
  }) => <button {...props}>{children}</button>,
}));

describe("InlineEditCell", () => {
  test("saves the edited value on Enter", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(
      <InlineEditCell
        label="Catalog number"
        initialValue="CAT-1"
        display="CAT-1"
        onSave={onSave}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "edit" }));
    const input = screen.getByRole("textbox", { name: "Catalog number" });
    expect(input).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, "CAT-2{Enter}");

    expect(onSave).toHaveBeenCalledWith("CAT-2");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "edit" })).toBeInTheDocument()
    );
  });

  test("Escape cancels without saving", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(
      <InlineEditCell
        label="Catalog number"
        initialValue="CAT-1"
        display="CAT-1"
        onSave={onSave}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "edit" }));
    await userEvent.type(screen.getByRole("textbox"), "X{Escape}");

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("shows the validation error and keeps editing", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(
      <InlineEditCell
        label="Price"
        type="number"
        initialValue="5"
        display="$5"
        validate={(value) => (Number(value) < 0 ? "too low" : null)}
        onSave={onSave}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "edit" }));
    const input = screen.getByRole("spinbutton", { name: "Price" });
    await userEvent.clear(input);
    await userEvent.type(input, "-1{Enter}");

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("too low");
  });

  test("a select only saves once confirmed", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(
      <InlineEditCell
        label="Visibility"
        type="select"
        options={[
          { value: "public", label: "Public" },
          { value: "private", label: "Private" },
        ]}
        initialValue="private"
        display="Private"
        onSave={onSave}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "edit" }));
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Visibility" }),
      "public"
    );
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "save" }));
    expect(onSave).toHaveBeenCalledWith("public");
  });

  test("read-only shows the value without an edit button", () => {
    render(
      <InlineEditCell
        label="Catalog number"
        initialValue="CAT-1"
        display="CAT-1"
        onSave={vi.fn()}
        readOnly
      />
    );

    expect(screen.getByText("CAT-1")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
