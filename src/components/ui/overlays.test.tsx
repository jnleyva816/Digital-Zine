// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "./drawer";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "./sheet";
import { Input } from "./input";

type Props = { disabled?: boolean };

/** The same content in each overlay: a title, a description, and one field, so focus has somewhere to go. */
const body = (Title: (p: { children: ReactNode }) => ReactNode, Description: (p: { children: ReactNode }) => ReactNode) => (
  <>
    <Title>Zine settings</Title>
    <Description>Title, page size, and sharing.</Description>
    <Input aria-label="Zine title" />
  </>
);

const overlays: [string, (p: Props) => ReactNode][] = [
  [
    "Dialog",
    ({ disabled }) => (
      <Dialog>
        <DialogTrigger disabled={disabled}>Settings</DialogTrigger>
        <DialogContent>{body(DialogTitle, DialogDescription)}</DialogContent>
      </Dialog>
    ),
  ],
  [
    "Sheet",
    ({ disabled }) => (
      <Sheet>
        <SheetTrigger disabled={disabled}>Settings</SheetTrigger>
        <SheetContent>{body(SheetTitle, SheetDescription)}</SheetContent>
      </Sheet>
    ),
  ],
  [
    "Drawer",
    ({ disabled }) => (
      <Drawer>
        <DrawerTrigger disabled={disabled}>Settings</DrawerTrigger>
        <DrawerContent>{body(DrawerTitle, DrawerDescription)}</DrawerContent>
      </Drawer>
    ),
  ],
];

describe.each(overlays)("%s (DESIGN.md)", (_name, Overlay) => {
  it("opens as a dialog named by its title and described by its description", async () => {
    render(<Overlay />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const dialog = await screen.findByRole("dialog", { name: "Zine settings" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Title, page size, and sharing.",
    );
  });

  it("keeps keyboard focus inside while open", async () => {
    render(<Overlay />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const dialog = await screen.findByRole("dialog", { name: "Zine settings" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    for (let i = 0; i < 4; i++) {
      await user.tab();
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    }
  });

  it("has a Close button, closes with Esc, and gives focus back to the trigger", async () => {
    render(<Overlay />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Settings" });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Zine settings" });
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(dialog.className.split(" ")).toEqual(expect.arrayContaining(["shadow-modal"]));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("does not open from a disabled trigger", async () => {
    render(<Overlay disabled />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
