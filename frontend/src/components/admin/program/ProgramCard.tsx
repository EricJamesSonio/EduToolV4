"use client";

import { useRouter } from "next/navigation";
import { Eye, Trash2, GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  ListItemCardAction,
  listItemCardClass,
  listItemIconClass,
  listItemTitleClass,
} from "@/components/shared/ListItemCard";
import { cn } from "@/lib/utils";
import { PROGRAM_TYPE_LABELS, PROGRAM_TYPE_COLORS } from "@/types/admin/program.types";
import type { Program } from "@/types/admin/program.types";

interface ProgramCardProps {
  program: Program;
  onDelete: (program: Program) => void;
}

export function ProgramCard({ program, onDelete }: ProgramCardProps): React.JSX.Element {
  const router = useRouter();
  const courseCount = program.courses?.length ?? 0;
  const strandCount = program.strands?.length ?? 0;

  const label = PROGRAM_TYPE_LABELS[program.type as keyof typeof PROGRAM_TYPE_LABELS];
  const color = PROGRAM_TYPE_COLORS[program.type as keyof typeof PROGRAM_TYPE_COLORS]
    ?? "badge-muted";

  return (
    <div className={listItemCardClass}>
      <div className="flex items-start gap-3">
        <div className={cn(listItemIconClass, color, "mt-0.5")}>
          <GraduationCap className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className={cn(listItemTitleClass, "not-interactive break-words")}>{program.name}</h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge
              variant="outline"
              className={cn("text-xs border px-2 py-0.5", color)}
            >
              {label}
            </Badge>
            {courseCount > 0 && (
              <span className="text-xs text-muted-foreground not-interactive">
                {courseCount} {courseCount === 1 ? "course" : "courses"}
              </span>
            )}
            {strandCount > 0 && (
              <span className="text-xs text-muted-foreground not-interactive">
                {strandCount} {strandCount === 1 ? "strand" : "strands"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ListItemCardAction
          icon={Eye}
          label="View"
          className="flex-1 sm:flex-none"
          onClick={() => router.push(`/admin/programs/${program.id}`)}
        />
        <ListItemCardAction
          icon={Trash2}
          label="Delete"
          className="flex-1 border-destructive/20 text-destructive hover:bg-destructive/10 sm:flex-none"
          onClick={() => onDelete(program)}
        />
      </div>
    </div>
  );
}