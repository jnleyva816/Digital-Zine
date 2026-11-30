// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

describe("Input (DESIGN.md)", () => {
  it("is named by its label", () => {
    render(
      <>
        <label htmlFor="title">Zine title</label>
        <Input id="title" />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Zine title" })).toBeTruthy();
  });

  it("takes keyboard focus and typing", async () => {
    render(<Input aria-label="Zine title" />);
    const user = userEvent.setup();
    await user.tab();
    const input = screen.getByRole("textbox", { name: "Zine title" });
    expect(document.activeElement).toBe(input);
    await user.keyboard("Harbor");
    expect((input as HTMLInputElement).value).toBe("Harbor");
  });

  it("ignores typing and is skipped by Tab when disabled", async () => {
    render(
      <>
        <Input aria-label="Zine title" disabled />
        <Input aria-label="Caption" />
      </>,
    );
    const user = userEvent.setup();
    const title = screen.getByRole("textbox", { name: "Zine title" }) as HTMLInputElement;
    expect(title.disabled).toBe(true);
    await user.type(title, "x");
    expect(title.value).toBe("");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Caption" }));
  });

  it("is 44 px high with the control radius and the edge border", () => {
    render(<Input aria-label="Zine title" />);
    const classes = screen.getByRole("textbox").className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-11", "rounded-control", "border-input", "bg-card"]));
    expect(classes).not.toContain("outline-none");
  });
});
