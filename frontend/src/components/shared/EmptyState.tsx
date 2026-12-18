import { cn } from "@/lib/utils";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: {
    label: string;
    onClick: () => void;
    icon?: LucideIcon;
  };
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  className,
}: EmptyStateProps) {
  const ActionIcon = action?.icon;

  return (
    <div
      className={cn(
        "flex min-h-[240px] w-full flex-col items-center justify-center gap-3 rounded-xl border bg-card px-5 py-8 text-center sm:min-h-[360px] sm:px-6 sm:py-10 md:min-h-[400px]",
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium not-interactive">{title}</p>
        {description && (
          <p className="text-sm text-muted-foreground max-w-md mx-auto not-interactive">
            {description}
          </p>
        )}
      </div>
      {action && (
        <Button size="sm" variant="outline" onClick={action.onClick}>
          {ActionIcon && <ActionIcon className="mr-1.5 h-3.5 w-3.5" />}
          {action.label}
        </Button>
      )}
    </div>
  );
}