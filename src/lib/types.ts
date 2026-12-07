export type AssignmentStatus = "not_started" | "completed" | "overdue";

export interface PointRange {
  fromQuestion: number;
  toQuestion: number;
  totalPoints: number;
}

export interface QuizConfig {
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  instantFeedback?: boolean;
  autoAdvance?: boolean;
  autoAdvanceSeconds?: number;
  allowRetry?: boolean;
}

export type AssignmentType = "ASSIGNMENT" | "QUIZ";

export interface Assignment {
  id: string;
  title: string;
  subject: string;
  grade: string;
  dueAt: string;
  durationMinutes?: number;
  totalScore: number;
  isHidden?: boolean;
  hideScore?: boolean;
  pointRanges?: PointRange[];
  status: AssignmentStatus;
  latestSubmission?: SubmissionSummary | null;
  type?: AssignmentType;
  quizConfig?: QuizConfig;
}

export interface SubQuestion {
  id: string;
  content: string;
  answerKey?: string;
  order: number;
}

export interface Question {
  id: string;
  assignmentId: string;
  order: number;
  type: "mcq" | "essay" | "section" | "short_answer" | "true_false";
  content: string;
  choices?: string[];
  answerKey?: string;
  points: number;
  imageUrl?: string;
  subQuestions?: SubQuestion[];
  importMetadata?: {
    external_id: string;
    explanation: string | null;
    source: string | null;
    requires_image: boolean;
    needs_review: boolean;
    reviewed: boolean;
  };
}

export interface SubmissionSummary {
  id: string;
  assignmentId: string;
  submittedAt: string;
  score: number;
  status: "pending" | "scored";
}

export type DocumentFileType = "pdf" | "image" | "office";

export interface LmsDocument {
  id: string;
  title: string;
  fileUrl: string;
  thumbnailUrl?: string | null;
  fileType: DocumentFileType;
  fileExtension: string;
  mimeType?: string | null;
  fileSizeBytes: number;
  grade: string;
  subject: string;
  uploaderId?: string | null;
  uploaderName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentReadingProgress {
  id: string;
  userId: string;
  documentId: string;
  lastPage: number;
  lastScrollPosition: number;
  updatedAt: string;
}

export interface StudentScheduleItem {
  registrationId: string;
  availableScheduleId: string;
  dayOfWeek: number; // 2: Thứ 2, ..., 8: Chủ nhật
  shiftId: string;
  shiftName: string;
  startTime: string;
  endTime: string;
}
