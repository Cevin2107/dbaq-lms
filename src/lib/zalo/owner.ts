import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { db, run } from "./server";

// Never infer grade ownership from an unverified name or a client-provided ID.
export async function attachOwner(submissionId: string, submittedAt: string, name: string) {
  try {
    const jar = await cookies();
    const client = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: { getAll: () => jar.getAll(), setAll: () => {} },
      },
    );
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return;
    const profile = await run(db().from("student_profiles").select("full_name").eq("id", user.id).maybeSingle());
    if (profile?.full_name?.trim().toLowerCase() !== name.trim().toLowerCase()) return;
    await run(
      db()
        .from("zalo_owners")
        .upsert({ student_id: user.id, submission_id: submissionId, submitted_at: submittedAt }),
    );
  } catch {
    console.warn("Không thể xác minh chủ bài nộp cho Zalo");
  }
}
