import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { LucideIcon } from "lucide-react";

/**
 * Responsive recipe for list-item cards (School Year, Program, Meeting,
 * Class, Lesson, ...).
 *
 * Phones get a single full-width column, so cards use comfortable padding,
 * a readable title and labelled, touch-sized action buttons. From sm upward
 * the spacing steps back to the original values, so desktop (>=1024px)
 * renders as before.
 *
 * Exported as raw class tokens (so a whole-card <Link> can reuse them)
 * plus a small `ListItemCard` wrapper for the common div case.
 */

export const listItemCardClass =
  "rounded-xl border bg-card p-4 space-y-3 sm:p-5 sm:space-y-4 lg:p-6";

export const listItemTitleClass =
  "font-semibold leading-tight text-base sm:text-lg";

export const listItemIconClass =
  "flex h-10 w-10 items-center justify-center rounded-lg shrink-0 lg:h-12 lg:w-12";

export const listItemMetaClass = "text-sm text-muted-foreground";

export const listItemActionsClass = "flex flex-wrap items-center gap-2";

export function ListItemCard({
  className,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return <div className={cn(listItemCardClass, className)} {...props} />;
}

interface ListItemCardActionProps
  extends React.ComponentProps<typeof Button> {
  /** Icon shown before the label. */
  icon?: LucideIcon;
  /** Action label. Also used as the aria-label when icon-only. */
  label: string;
  /** Deprecated: cards are single-column on phones now, so the full label always fits. */
  mobileLabel?: string;
  /** Render only the icon (the label becomes the aria-label). */
  iconOnly?: boolean;
}

/**
 * Card action button: icon + label at every size (40px tall on phones,
 * compact from `sm` up). Pass `iconOnly` for a square icon button.
 */
export function ListItemCardAction({
  icon: Icon,
  label,
  mobileLabel: _mobileLabel,
  iconOnly,
  className,
  variant = "outline",
  ...props
}: ListItemCardActionProps): React.ReactElement {
  void _mobileLabel;
  return (
    <Button
      variant={variant}
      size={iconOnly ? "icon" : "default"}
      aria-label={label}
      {...props}
      className={cn(
        iconOnly ? "" : "sm:h-7 sm:px-2.5 sm:text-[0.8rem]",
        className
      )}
    >
      {Icon && <Icon className="size-4" />}
      {!iconOnly && <span>{label}</span>}
    </Button>
  );
}