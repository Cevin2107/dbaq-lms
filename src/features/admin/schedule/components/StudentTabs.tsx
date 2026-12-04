import type { Student } from "@/features/admin/schedule/lib/database.types";

interface StudentTabsProps {
  students: Student[];
  selectedStudentId: string | null;
  selectedTab: "overview" | "student";
  onSelectOverview: () => void;
  onSelectStudent: (studentId: string) => void;
}

export function StudentTabs({ students, selectedStudentId, selectedTab, onSelectOverview, onSelectStudent }: StudentTabsProps) {
  const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#1d1d1f]">
      <label htmlFor="teaching-student" className="text-sm font-semibold">Xem lịch</label>
      <select id="teaching-student" value={selectedTab === "student" ? selectedStudentId ?? "" : ""}
        onChange={(event) => {
          if (event.target.value) onSelectStudent(event.target.value);
          else onSelectOverview();
        }} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#232326] sm:max-w-xs">
        <option value="">Tổng quan</option>
        {sorted.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
      </select>
    </div>
  );
}
