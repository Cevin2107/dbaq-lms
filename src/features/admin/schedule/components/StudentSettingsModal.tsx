import { useConfirmation } from "@/components/ui/Confirmation";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Settings, Trash2, Save } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { Student } from "@/features/admin/schedule/lib/database.types";

interface StudentSettingsModalProps {
  students: Student[];
  onClose: () => void;
  onUpdate: (id: string, updates: Partial<Pick<Student, "name" | "salary_per_session">>) => void;
  onDelete: (id: string) => void;
}

export function StudentSettingsModal({ students, onClose, onUpdate, onDelete }: StudentSettingsModalProps) {
  const askConfirmation = useConfirmation();
  const [mounted, setMounted] = useState(false);
  const initialStudentId = students[0]?.id || "";
  const [selectedId, setSelectedId] = useState(initialStudentId);
  const { addToast } = useToast();

  useEffect(() => {
    setMounted(true);
  }, []);
  const selectedStudent = useMemo(
    () => students.find((student) => student.id === selectedId),
    [students, selectedId]
  );

  const [name, setName] = useState(selectedStudent?.name || "");
  const [salary, setSalary] = useState(selectedStudent?.salary_per_session || 0);

  useEffect(() => {
    if (selectedStudent) {
      setName(selectedStudent.name);
      setSalary(selectedStudent.salary_per_session);
    }
  }, [selectedStudent]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedStudent) return;
    if (!name.trim()) {
      addToast({
        title: "Thiếu thông tin",
        description: "Vui lòng nhập tên học sinh",
        variant: "warning",
      });
      return;
    }
    if (salary <= 0) {
      addToast({
        title: "Thông tin không hợp lệ",
        description: "Vui lòng nhập mức lương hợp lệ lớn hơn 0",
        variant: "warning",
      });
      return;
    }
    onUpdate(selectedStudent.id, { name: name.trim(), salary_per_session: salary });
  };

  const handleDelete = async () => {
    if (!selectedStudent) return;
    if ((await askConfirmation(`Bạn có chắc muốn xóa học sinh "${selectedStudent.name}"?`))) {
      onDelete(selectedStudent.id);
    }
  };

  if (!mounted) return null;

  if (students.length === 0) {
    return createPortal(
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md" onClick={onClose} />
        <div className="relative z-10 bg-white/95 dark:bg-[#18181b]/95 backdrop-blur-2xl rounded-[2.5rem] shadow-[0_20px_60px_rgba(0,0,0,0.3)] border border-white/80 dark:border-white/10 max-w-md w-full animate-in zoom-in-95 duration-200 overflow-hidden">
          <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-white/5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-blue-500/10 text-[#0066cc] dark:text-blue-400">
                <Settings className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-[-0.01em]">Cài đặt học sinh</h3>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-slate-100 dark:hover:bg-white/10 rounded-full transition-colors duration-200"
            >
              <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <div className="p-8 text-center text-slate-400 font-semibold text-xs">
            Chưa có học sinh để chỉnh sửa.
          </div>
          <div className="p-6 pt-0">
            <button
              onClick={onClose}
              className="w-full px-6 py-3 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 rounded-full font-bold text-xs hover:bg-slate-200 dark:hover:bg-white/20 transition-all duration-200 active:scale-[0.98]"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md" onClick={onClose} />
      <div className="relative z-10 bg-white/95 dark:bg-[#18181b]/95 backdrop-blur-2xl rounded-[2.5rem] shadow-[0_20px_60px_rgba(0,0,0,0.3)] border border-white/80 dark:border-white/10 max-w-lg w-full animate-in zoom-in-95 duration-200 overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-white/5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-500/10 text-[#0066cc] dark:text-blue-400">
              <Settings className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-[-0.01em]">Cài đặt học sinh</h3>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 dark:hover:bg-white/10 rounded-full transition-colors duration-200"
          >
            <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Chọn học sinh
            </label>
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              className="w-full px-4 py-3 border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] text-slate-900 dark:text-white rounded-2xl focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none text-xs font-semibold"
            >
              {students.map((student) => (
                <option key={student.id} value={student.id} className="text-slate-900 dark:text-white dark:bg-[#18181b]">
                  {student.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Tên học sinh
            </label>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full px-4 py-3 border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] text-slate-900 dark:text-white rounded-2xl focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Mức lương mỗi buổi
            </label>
            <div className="relative">
              <input
                type="number"
                value={salary}
                onChange={(event) => setSalary(Number(event.target.value))}
                step="5000"
                className="w-full pl-4 pr-14 py-3 border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] text-slate-900 dark:text-white rounded-2xl focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none text-xs font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">
                VND
              </span>
            </div>
          </div>

          <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/30 rounded-2xl p-3.5 text-xs font-medium text-[#0066cc] dark:text-blue-300">
            Đơn giá mới chỉ áp dụng cho các buổi điểm danh sau khi lưu. Các buổi đã ghi nhận giữ nguyên học phí.
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleDelete}
              className="flex-1 px-4 py-3 bg-rose-500 text-white rounded-full font-bold text-xs hover:bg-rose-600 transition-all duration-200 flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
            >
              <Trash2 className="w-4 h-4" />
              Xóa học sinh
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-3 bg-gradient-to-r from-[#0066cc] to-sky-600 hover:from-blue-700 hover:to-sky-700 text-white rounded-full font-bold text-xs transition-all duration-200 flex items-center justify-center gap-1.5 shadow-lg shadow-blue-500/25 active:scale-[0.98]"
            >
              <Save className="w-4 h-4" />
              Lưu thay đổi
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-3 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 rounded-full font-bold text-xs hover:bg-slate-200 dark:hover:bg-white/20 transition-all duration-200 active:scale-[0.98]"
            >
              Đóng
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
