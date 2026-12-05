export type Shift = { id: string; name: string; start_time: string; end_time: string };
export type AvailableSchedule = { id: string; day_of_week: number; shift_id: string };

export type StudentRegistration = {
  registration_id: string;
  available_schedule_id: string;
  day_of_week: number;
  shift: Shift;
};

export type RegistrationMove = {
  studentId: string;
  from: StudentRegistration;
  to: StudentRegistration;
};

export type StudentLimit = {
  id: string;
  full_name: string;
  max_shifts: number;
};

export const DAYS = [
  { value: 2, label: "Thứ 2" },
  { value: 3, label: "Thứ 3" },
  { value: 4, label: "Thứ 4" },
  { value: 5, label: "Thứ 5" },
  { value: 6, label: "Thứ 6" },
  { value: 7, label: "Thứ 7" },
  { value: 8, label: "Chủ nhật" },
];
