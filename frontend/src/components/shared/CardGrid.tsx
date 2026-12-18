import * as React from "react";
import { cn, cardGridClass, cardListGridClass } from "@/lib/utils";

interface CardGridProps extends React.ComponentProps<"div"> {
  /**
   * When provided, the grid sizes itself to the number of items:
   * 1 → full width, 2–3 → 1/2/3-up, 4+ → 1/2/3/4-up.
   * When omitted, the generic list recipe (1-up → 2-up at sm → 3-up at lg) is used.
   */
  count?: number;
}

/**
 * Responsive card-list grid. One column on phones so cards keep readable
 * titles and full-size touch buttons, scaling up at sm/lg/xl. Override via
 * `className` (e.g. add `xl:grid-cols-4`) when a list needs a denser
 * desktop layout.
 */
export function CardGrid({ className, count, ...props }: CardGridProps): React.JSX.Element {
  return (
    <div
      className={cn("grid", count != null ? cardGridClass(count) : cardListGridClass(), className)}
      {...props}
    />
  );
}