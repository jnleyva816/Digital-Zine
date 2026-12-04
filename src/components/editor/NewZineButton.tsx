"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { BoardSummary } from "@/lib/board/boards";
import { useWideScreen } from "@/components/layout/useWideScreen";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { NewZineForm } from "./NewZineForm";

const DESCRIPTION = "Pick a board and a title. Nothing is public until you publish.";

/**
 * "New zine" (DIG-132): the form in a dialog on desktop and a bottom sheet on phones (DIG-159).
 * At the plan limit it is an upgrade link instead, so the limit shows before anything is filled in.
 * `openOnLoad` opens it at once, for `/editor?new=1` from a board's "Make a zine from it".
 */
export function NewZineButton({
  boards,
  limitReached,
  initialBoardId,
  openOnLoad = false,
}: {
  boards: BoardSummary[];
  limitReached: string | null;
  initialBoardId?: string;
  openOnLoad?: boolean;
}) {
  const wide = useWideScreen();
  const [open, setOpen] = useState(openOnLoad);

  if (limitReached) {
    return (
      <Link href="/billing" className={buttonVariants()}>
        Upgrade to make more zines
      </Link>
    );
  }

  const form = <NewZineForm boards={boards} initialBoardId={initialBoardId} limitReached={null} onCancel={() => setOpen(false)} />;

  return (
    <>
      <Button aria-label="New zine" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        <span>
          New<span className="hidden lg:inline"> zine</span>
        </span>
      </Button>
      {/* The server cannot know the width, so nothing opens until the browser has picked a layout. */}
      {wide === null ? null : wide ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>New zine</DialogTitle>
              <DialogDescription>{DESCRIPTION}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[70vh] overflow-y-auto">{form}</div>
          </DialogContent>
        </Dialog>
      ) : (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>New zine</DrawerTitle>
              <DrawerDescription>{DESCRIPTION}</DrawerDescription>
            </DrawerHeader>
            <div className="overflow-y-auto px-6 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{form}</div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
