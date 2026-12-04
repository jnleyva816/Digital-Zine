import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

// DESIGN.md, Components: pill buttons, 44 px touch targets, UI sans 600 at `small`. Focus is the
// global 2 px vermilion outline from globals.css, so no variant sets outline-none or a ring.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-pill border border-transparent text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,filter,transform] duration-150 ease-paper-quick select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Primary. Hover darkens one step without adding a color.
        default: "bg-primary text-primary-foreground hover:brightness-90",
        // The control edge (3:1), no fill.
        secondary: "border-input bg-transparent text-foreground hover:bg-muted",
        // No border until hover.
        ghost: "bg-transparent text-foreground hover:bg-muted",
        link: "bg-transparent text-primary underline-offset-4 hover:underline",
        destructive: "bg-destructive text-background hover:brightness-90",
      },
      size: {
        default: "h-11 px-6",
        // 40 px, for desktop-only toolbars; the hit area still reaches 44 px.
        sm: "touch-target h-10 px-4",
        icon: "size-11",
        "icon-sm": "touch-target size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
