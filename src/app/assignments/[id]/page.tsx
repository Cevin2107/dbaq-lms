import { notFound, redirect } from "next/navigation";
import { AssignmentTaking } from "@/components/AssignmentTaking";
import { QuizTaking } from "@/components/QuizTaking";
import { fetchAssignmentById, fetchQuestions, fetchQuizQuestions } from "@/lib/supabaseHelpers";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Disable caching để luôn hiển thị dữ liệu mới nhất
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AssignmentPage({ params }: { 
  params: Promise<{ id: string }>
}) {
  const { id } = await params;
  
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          // Ignore
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  const assignment = await fetchAssignmentById(id);
  if (!assignment) return notFound();

  const questions = await (assignment.type === "QUIZ" ? fetchQuizQuestions(assignment) : fetchQuestions(assignment.id));
  const studentName = user?.user_metadata?.full_name || 'Học sinh';

  if (assignment.type === "QUIZ") {
    return <QuizTaking assignment={assignment} questions={questions} initialStudentName={studentName} />;
  }

  return <AssignmentTaking assignment={assignment} questions={questions} initialStudentName={studentName} />;
}
