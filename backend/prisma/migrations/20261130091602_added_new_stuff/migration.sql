-- AlterTable
ALTER TABLE "ClassAssignmentRequest" ADD COLUMN     "admin_approved_class_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "student_requested_class_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
