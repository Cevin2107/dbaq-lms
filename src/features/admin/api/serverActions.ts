"use server";

import { checkAdminAuth } from "@/lib/adminAuth";
import { fetchAllAssignmentsAdmin } from "@/lib/supabaseHelpers";

export async function getAdminAssignmentsAction() {
  if (!(await checkAdminAuth())) throw new Error("Unauthorized");
  return fetchAllAssignmentsAdmin();
}
