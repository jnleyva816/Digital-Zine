import type { BoardAsset } from "@/components/board/types";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { pickVariantUrl } from "@/lib/media/variant-urls";

export const labelClass = "block text-sm font-medium text-foreground";
export const textareaClass =
  "mt-1.5 w-full rounded-control border border-input bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring";

/** A small square of a photo for the strip and the reorder list. */
export function Thumb({ asset }: { asset: BoardAsset | undefined }) {
  if (!asset) return <span className="block h-full w-full bg-muted" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a thumbnail-sized copy picked by width
    <img
      src={pickVariantUrl(asset.publicUrl, 160, asset.width ?? undefined) ?? asset.publicUrl}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  );
}

/** A bottom sheet with a title, an optional description, and a scrolling body. */
export function EditorSheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
        </DrawerHeader>
        <div className="overflow-y-auto px-6 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
