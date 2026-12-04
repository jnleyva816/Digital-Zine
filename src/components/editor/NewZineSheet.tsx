"use client";

import { Plus } from "lucide-react";
import { NewZineForm } from "@/components/editor/NewZineForm";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";

/**
 * "+ New" on small screens (DIG-159): the new-zine form in a bottom sheet that closes by swipe or Esc.
 * Wide screens keep the form inline on the page.
 */
export function NewZineSheet(props: React.ComponentProps<typeof NewZineForm>) {
  return (
    <Drawer>
      <DrawerTrigger render={<Button aria-label="New zine" className="lg:hidden" />}>
        <Plus aria-hidden="true" />
        New
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>New zine</DrawerTitle>
          <DrawerDescription>Pick a board and a title. Nothing is public until you publish.</DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-6 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <NewZineForm {...props} framed={false} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
