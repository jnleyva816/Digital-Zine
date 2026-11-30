// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonVariants } from "./button";

const VARIANTS = ["default", "secondary", "ghost", "link", "destructive"] as const;
const SIZES = ["default", "sm", "icon", "icon-sm"] as const;

describe("Button (DESIGN.md)", () => {
  it("is named by its label, or by aria-label when it shows only an icon", () => {
    render(
      <>
        <Button>Publish</Button>
        <Button size="icon" aria-label="Close">
          <svg aria-hidden="true" />
        </Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Publish" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("does nothing and is skipped by Tab when disabled", async () => {
    const onClick = vi.fn();
    render(
      <>
        <Button disabled onClick={onClick}>
          Publish
        </Button>
        <Button>Next</Button>
      </>,
    );
    const user = userEvent.setup();
    const publish = screen.getByRole("button", { name: "Publish" });
    expect((publish as HTMLButtonElement).disabled).toBe(true);
    await user.click(publish);
    expect(onClick).not.toHaveBeenCalled();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Next" }));
  });

  it("takes keyboard focus and activates with Enter and Space", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Publish</Button>);
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Publish" }));
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("is a pill in every variant and never removes the focus outline", () => {
    for (const variant of VARIANTS) {
      const classes = buttonVariants({ variant }).split(" ");
      expect(classes, variant).toContain("rounded-pill");
      expect(classes.some((c) => /(^|:)outline-none$/.test(c) || /(^|:)ring-/.test(c)), variant).toBe(false);
    }
  });

  it("gives every size a touch target of at least 44 px", () => {
    for (const size of SIZES) {
      const classes = buttonVariants({ size }).split(" ");
      const tall = classes.includes("h-11") || classes.includes("size-11");
      expect(tall || classes.includes("touch-target"), size).toBe(true);
    }
  });

  it("primary fills with the accent; secondary has the control edge and no fill", () => {
    expect(buttonVariants({ variant: "default" }).split(" ")).toEqual(
      expect.arrayContaining(["bg-primary", "text-primary-foreground"]),
    );
    const secondary = buttonVariants({ variant: "secondary" }).split(" ");
    expect(secondary).toEqual(expect.arrayContaining(["border-input", "bg-transparent"]));
  });
});
