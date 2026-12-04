"use client";

/**
 * A radio whose input covers its whole row, so the hit area is the row (44 px), not the 16 px dot.
 * Put it first inside a `relative` label; it reaches over the label's border so the target is the full row. The dot is drawn from the input's state.
 */
export function ChoiceRadio({ tone = "primary", ...props }: React.ComponentProps<"input"> & { tone?: "primary" | "destructive" }) {
  return (
    <>
      <input
        type="radio"
        {...props}
        className="peer absolute -inset-px cursor-pointer appearance-none rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none mt-0.5 inline-block size-4 shrink-0 rounded-full border-2 border-input transition-[border-width,border-color] duration-150 ease-paper-quick peer-checked:border-[5px] ${
          tone === "destructive" ? "peer-checked:border-destructive" : "peer-checked:border-primary"
        }`}
      />
    </>
  );
}
