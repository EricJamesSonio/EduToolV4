"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAsyncQuery, useMutationWithInvalidation } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { toast } from "sonner";
import { programApi } from "@/api/admin/program.api";
import { schoolYearApi } from "@/api/admin/school-year.api";
import { usePrograms } from "@/hooks/admin/usePrograms";
import { useProgramDeletionCheck } from "@/hooks/admin/useProgramDeletionCheck";
import type { Program } from "@/types/admin/program.types";
import { PageHeader } from "@/components/shared/PageHeader";
import { HelpGuide } from "@/components/shared/help-guide/HelpGuide";
import { DeleteEntityDialog } from "@/components/shared/DeleteEntityDialog";
import { AsyncListState } from "@/components/shared/AsyncListState";
import { CardGrid } from "@/components/shared/CardGrid";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, BookOpen, CalendarDays } from "lucide-react";
import { SchoolYearSelector } from "@/components/shared/SchoolYearSelector";
import { CreateProgramDialog } from "@/components/admin/program/CreateProgramDialog";
import { ProgramCard } from "@/components/admin/program/ProgramCard";
import { useOrganizationGuard } from "@/context/OrganizationGuardContext";
import type { AxiosError } from "axios";

export default function ProgramsPage(): React.JSX.Element {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { ensureOrganization } = useOrganizationGuard();

  const [selectedSchoolYearId, setSelectedSchoolYearId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Program | null>(null);
  const openedOnArrival = useRef(false);

  const { data: schoolYears = [], isLoading: syLoading } = useAsyncQuery(
    queryKeys.admin.schoolYears.list(),
    schoolYearApi.getAll,
  );

  // Auto-select active or first school year once;
  // respect ?schoolYearId search param if present and valid
  useEffect(() => {
    if (!schoolYears.length || selectedSchoolYearId) return;
    const urlId = searchParams.get("schoolYearId");
    if (urlId && schoolYears.some((sy) => sy.id === urlId)) {
      setSelectedSchoolYearId(urlId);
      return;
    }
    const active = schoolYears.find((sy) => sy.status === "active");
    setSelectedSchoolYearId(active?.id ?? schoolYears[0].id);
  }, [schoolYears, searchParams]);

  // Auto-open the create-program modal when arriving via ?create=1
  // (e.g. the "Create Program" button on the school year detail page).
  // Opens once the school year is selected, but only once (never reopen on
  // later selection changes), and clears the param so a refresh won't reopen.
  useEffect(() => {
    if (openedOnArrival.current) return;
    if (!selectedSchoolYearId || searchParams.get("create") !== "1") return;
    openedOnArrival.current = true;
    setCreateOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("create");
    router.replace(url.pathname + url.search, { scroll: false });
  }, [selectedSchoolYearId, searchParams, router]);

  const {
    data: programs,
    isLoading: programsLoading,
    isError: programsError,
  } = usePrograms(selectedSchoolYearId ?? undefined);

  const deleteMutation = useMutationWithInvalidation(
    (id: string) => programApi.delete(id),
    {
      invalidateKeys: [
        queryKeys.admin.programs.all,
        queryKeys.admin.schoolYears.readiness(),
      ],
      onSuccess: () => {
        toast.success("Department deleted.");
        if (selectedSchoolYearId) {
          queryClient.invalidateQueries({ queryKey: queryKeys.admin.programs.list({ schoolYearId: selectedSchoolYearId }) });
        }
        setDeleteTarget(null);
      },
      onError: (err: AxiosError<{ message: string }>) => {
        toast.error(err?.response?.data?.message ?? "Failed to delete department.");
        setDeleteTarget(null);
      },
    },
  );

  const deletionCheckQuery = useProgramDeletionCheck(deleteTarget?.id, !!deleteTarget);
  const deletionCheckError = deletionCheckQuery.error as AxiosError<{ message: string }> | null;

  const noSchoolYears = !syLoading && schoolYears.length === 0;

  if (noSchoolYears) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <PageHeader
          title="Departments"
          actions={<HelpGuide slug="admin_programs" />}
        />
        <EmptyState
          icon={CalendarDays}
          title="No school years found"
          description="Create a school year first before managing departments."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Departments"
        actions={
          <div className="flex items-center gap-2">
            <HelpGuide slug="admin_programs" />
            <SchoolYearSelector
              schoolYears={schoolYears}
              isLoading={syLoading}
              selectedId={selectedSchoolYearId}
              onSelect={setSelectedSchoolYearId}
            />
          </div>
        }
      />

      {selectedSchoolYearId && (
        <div className="flex items-center justify-end gap-2">
          <Button
            onClick={() => ensureOrganization(() => setCreateOpen(true))}
            size="sm"
            className="h-11 w-full sm:h-7 sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Department
          </Button>
        </div>
      )}

      <AsyncListState
        isLoading={programsLoading}
        isError={programsError}
        isEmpty={!programsLoading && !programsError && !programs?.length}
        empty={{
          icon: BookOpen,
          title: "No departments for this school year",
          description:
            "Add a department manually or run the data seeder from the Organization page.",
        }}
        loading={
          <CardGrid className="xl:grid-cols-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-32 w-full rounded-lg" />
            ))}
          </CardGrid>
        }
      >
        <CardGrid className="xl:grid-cols-3">
          {programs?.map((program) => (
            <ProgramCard key={program.id} program={program} onDelete={setDeleteTarget} />
          ))}
        </CardGrid>
      </AsyncListState>

      {selectedSchoolYearId && (
        <CreateProgramDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          schoolYearId={selectedSchoolYearId}
        />
      )}

      {deleteTarget && (
        <DeleteEntityDialog
          open
          onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
          entityLabel="department"
          entityName={deleteTarget.name}
          check={{
            data: deletionCheckQuery.data,
            isLoading: deletionCheckQuery.isLoading,
            isError: deletionCheckQuery.isError,
            errorMessage: deletionCheckError?.response?.data?.message,
          }}
          isDeleting={deleteMutation.isPending}
          onConfirmDelete={() => deleteMutation.mutate(deleteTarget.id)}
          confirmLabel="Delete Department"
          willDeleteNote={`"${deleteTarget.name}" and everything under it will be permanently deleted.`}
        />
      )}
    </div>
  );
}