"use client";

import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { useState, useEffect, useCallback, useRef } from "react";
import { Calendar } from "@/features/admin/schedule/components/Calendar";
import { Statistics } from "@/features/admin/schedule/components/Statistics";
import { SessionModal } from "@/features/admin/schedule/components/SessionModal";
import { StudentTabs } from "@/features/admin/schedule/components/StudentTabs";
import { Overview } from "@/features/admin/schedule/components/Overview";
import { AddStudentModal } from "@/features/admin/schedule/components/AddStudentModal";
import { StudentSettingsModal } from "@/features/admin/schedule/components/StudentSettingsModal";
import { getSessionsByMonth, addSession, deleteSessionsByDate } from "@/features/admin/schedule/lib/teachingService";
import { getStudents, addStudent, updateStudent, deleteStudent } from "@/features/admin/schedule/lib/studentService";
import { exportToImage } from "@/features/admin/schedule/utils/exportUtils";
import { formatDate, getMonthName } from "@/features/admin/schedule/utils/dateUtils";
import { Download, Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { TeachingSession, Subject, Student } from "@/features/admin/schedule/lib/database.types";

export function ScheduleApp() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [sessions, setSessions] = useState<TeachingSession[]>([]);
  const [sessionsQueryKey, setSessionsQueryKey] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedTab, setSelectedTab] = useState<"overview" | "student">("overview");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [showStudentSettingsModal, setShowStudentSettingsModal] = useState(false);
  const [overviewRefreshKey, setOverviewRefreshKey] = useState(0);
  const { addToast } = useToast();

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;
  const activeSessionsQueryKey = selectedStudentId
    ? `${selectedStudentId}:${year}-${month}`
    : null;
  const activeSessionsQueryKeyRef = useRef(activeSessionsQueryKey);
  const sessionsRequestIdRef = useRef(0);
  activeSessionsQueryKeyRef.current = activeSessionsQueryKey;

  useEffect(() => {
    const loadStudents = async () => {
      try {
        const data = await getStudents();
        setStudents(data);
        if (data.length > 0 && !selectedStudentId) {
          setSelectedStudentId(data[0].id);
        }
      } catch (error) {
        console.error("Error loading students:", error);
      } finally {
        setIsLoading(false);
      }
    };

    loadStudents();
  }, [selectedStudentId]);

  const loadSessions = useCallback(async () => {
    if (!selectedStudentId) return;
    const requestKey = `${selectedStudentId}:${year}-${month}`;
    if (requestKey !== activeSessionsQueryKeyRef.current) return;

    const requestId = ++sessionsRequestIdRef.current;
    setIsLoading(true);
    try {
      const data = await getSessionsByMonth(year, month, selectedStudentId);
      if (
        requestId === sessionsRequestIdRef.current &&
        requestKey === activeSessionsQueryKeyRef.current
      ) {
        setSessions(data);
        setSessionsQueryKey(requestKey);
      }
    } catch (error) {
      if (
        requestId === sessionsRequestIdRef.current &&
        requestKey === activeSessionsQueryKeyRef.current
      ) {
        console.error("Error loading sessions:", error);
      }
    } finally {
      if (
        requestId === sessionsRequestIdRef.current &&
        requestKey === activeSessionsQueryKeyRef.current
      ) {
        setIsLoading(false);
      }
    }
  }, [year, month, selectedStudentId]);

  useEffect(() => {
    if (selectedTab === "student" && selectedStudentId) {
      loadSessions();
    } else if (selectedTab === "student" && !selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
    }
  }, [year, month, selectedStudentId, selectedTab, loadSessions, students]);

  const handleMonthChange = (newYear: number, newMonth: number) => {
    setCurrentDate(new Date(newYear, newMonth - 1, 1));
  };

  const handleDayClick = (date: Date) => {
    setSelectedDate(date);
  };

  const handleAddSession = async (subject: Subject) => {
    if (!selectedDate || !selectedStudentId) return;
    try {
      await addSession(formatDate(selectedDate), subject, selectedStudentId);
      await loadSessions();
      setSelectedDate(null);
      setOverviewRefreshKey((prev) => prev + 1);
      addToast({
        title: "Đã thêm buổi dạy",
        description: `Đã lưu buổi học ngày ${formatDate(selectedDate)}`,
        variant: "success",
      });
    } catch (error) {
      console.error("Error adding session:", error);
      addToast({
        title: "Lỗi thêm buổi dạy",
        description: "Không thể lưu thông tin buổi dạy",
        variant: "error",
      });
    }
  };

  const handleDeleteSession = async () => {
    if (!selectedDate || !selectedStudentId) return;
    try {
      await deleteSessionsByDate(formatDate(selectedDate), selectedStudentId);
      await loadSessions();
      setSelectedDate(null);
      setOverviewRefreshKey((prev) => prev + 1);
      addToast({
        title: "Đã xóa buổi dạy",
        description: `Đã xóa các buổi dạy ngày ${formatDate(selectedDate)}`,
        variant: "info",
      });
    } catch (error) {
      console.error("Error deleting sessions:", error);
      addToast({
        title: "Lỗi xóa buổi dạy",
        description: "Có lỗi xảy ra khi xóa buổi dạy",
        variant: "error",
      });
    }
  };

  const handleExport = async () => {
    try {
      const student = students.find((s) => s.id === selectedStudentId);
      const filename = `thong-ke-${student?.name?.toLowerCase().replace(/\s+/g, "-") || "default"}-${getMonthName(month)
        .toLowerCase()
        .replace(" ", "-")}-${year}.png`;
      await exportToImage("export-container", filename);
      addToast({
        title: "Đã xuất phiếu học phí!",
        description: "Hóa đơn học phí đã được lưu dưới dạng hình ảnh",
        variant: "success",
      });
    } catch (error) {
      console.error("Error exporting image:", error);
      addToast({
        title: "Lỗi xuất ảnh",
        description: "Có lỗi xảy ra khi tạo phiếu học phí hình ảnh",
        variant: "error",
      });
    }
  };

  const handleAddStudent = async (name: string, salary: number, color?: string) => {
    try {
      const newStudent = await addStudent(name, salary, color);
      setStudents([...students, newStudent]);
      setSelectedStudentId(newStudent.id);
      setSelectedTab("student");
      setShowAddStudentModal(false);
      setOverviewRefreshKey((prev) => prev + 1);
      addToast({
        title: "Thêm học sinh thành công",
        description: `Đã tạo tài khoản theo dõi cho ${name}`,
        variant: "success",
      });
    } catch (error) {
      console.error("Error adding student:", error);
      addToast({
        title: "Lỗi thêm học sinh",
        description: "Có lỗi xảy ra khi tạo tài khoản học sinh mới",
        variant: "error",
      });
    }
  };

  const handleUpdateStudent = async (id: string, updates: Partial<Pick<Student, "name" | "salary_per_session">>) => {
    try {
      const updatedStudent = await updateStudent(id, updates);
      setStudents((prev) => prev.map((student) => (student.id === id ? updatedStudent : student)));
      setOverviewRefreshKey((prev) => prev + 1);
      addToast({
        title: "Đã cập nhật",
        description: "Thông tin học sinh đã được lưu lại thành công",
        variant: "success",
      });
    } catch (error) {
      console.error("Error updating student:", error);
      addToast({
        title: "Lỗi cập nhật",
        description: "Có lỗi xảy ra khi lưu thông tin học sinh",
        variant: "error",
      });
    }
  };

  const handleDeleteStudent = async (id: string) => {
    try {
      await deleteStudent(id);
      const remainingStudents = students.filter((student) => student.id !== id);
      setStudents(remainingStudents);
      if (selectedStudentId === id) {
        const nextStudentId = remainingStudents[0]?.id || null;
        setSelectedStudentId(nextStudentId);
        setSessions([]);
        if (!nextStudentId) {
          setSelectedTab("overview");
        }
      }
      setOverviewRefreshKey((prev) => prev + 1);
      setShowStudentSettingsModal(false);
      addToast({
        title: "Đã xóa học sinh",
        description: "Đã xóa hồ sơ và toàn bộ dữ liệu liên quan",
        variant: "info",
      });
    } catch (error) {
      console.error("Error deleting student:", error);
      addToast({
        title: "Lỗi xóa học sinh",
        description: "Có lỗi xảy ra khi xóa dữ liệu học sinh",
        variant: "error",
      });
    }
  };

  const currentStudent = students.find((s) => s.id === selectedStudentId);
  const visibleSessions =
    sessionsQueryKey === activeSessionsQueryKey ? sessions : [];

  const selectedDateSessions = selectedDate
    ? visibleSessions.filter((s) => s.teaching_date === formatDate(selectedDate))
    : [];

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title={selectedTab === "overview" ? "Lịch dạy và học phí" : currentStudent?.name ?? "Lịch dạy"}
        description={selectedTab === "overview" ? "Theo dõi buổi dạy thực tế và học phí." : `Điểm danh tháng ${month}/${year}.`}
        actions={<>
          <Button variant="outline" onClick={() => setShowStudentSettingsModal(true)}><Settings className="size-4" /> Cấu hình học sinh</Button>
          {selectedTab === "student" && currentStudent && (
            <Button variant="brand" disabled={sessionsQueryKey !== activeSessionsQueryKey} onClick={handleExport}><Download className="size-4" /> Xuất phiếu học phí</Button>
          )}
          <Button variant={selectedTab === "overview" ? "brand" : "outline"} onClick={() => setShowAddStudentModal(true)}><Plus className="size-4" /> Thêm học sinh</Button>
        </>} />

      {/* Student Selector Tabs */}
      <StudentTabs
        students={students}
        selectedStudentId={selectedStudentId}
        selectedTab={selectedTab}
        onSelectOverview={() => setSelectedTab("overview")}
        onSelectStudent={(id) => {
          setSelectedStudentId(id);
          setSelectedTab("student");
        }}
      />

      {/* Content Section */}
      <div key={selectedTab} className="animate-slide-up w-full">
        {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-[#0066cc] border-t-transparent" />
        </div>
      ) : selectedTab === "overview" ? (
        <Overview
          refreshKey={overviewRefreshKey}
          onOpenSettings={() => setShowStudentSettingsModal(true)}
        />
      ) : (
        <div id="export-container" className="grid grid-cols-1 lg:grid-cols-3 gap-6 export-stats-grid">
          <div className="lg:col-span-2 export-col-calendar">
            <Calendar
              year={year}
              month={month}
              sessions={visibleSessions}
              onMonthChange={handleMonthChange}
              onDayClick={handleDayClick}
              studentColor={currentStudent?.color}
              studentName={currentStudent?.name}
            />
          </div>

          <div className="lg:col-span-1 export-col-stats">
            <Statistics
              key={selectedStudentId}
              sessions={visibleSessions}
              onExport={handleExport}
              salaryPerSession={currentStudent?.salary_per_session}
              studentName={currentStudent?.name}
              studentId={currentStudent?.id}
              month={month}
              year={year}
            />
          </div>
        </div>
      )}
      </div>

      {/* Modals */}
      {selectedDate && currentStudent && (
        <SessionModal
          date={selectedDate}
          existingSessions={selectedDateSessions}
          onAdd={handleAddSession}
          onDelete={handleDeleteSession}
          onClose={() => setSelectedDate(null)}
          studentName={currentStudent.name}
          studentColor={currentStudent.color}
        />
      )}

      {showAddStudentModal && (
        <AddStudentModal
          onAdd={handleAddStudent}
          onClose={() => setShowAddStudentModal(false)}
        />
      )}

      {showStudentSettingsModal && (
        <StudentSettingsModal
          students={students}
          onClose={() => setShowStudentSettingsModal(false)}
          onUpdate={handleUpdateStudent}
          onDelete={handleDeleteStudent}
        />
      )}
    </div>
  );
}
