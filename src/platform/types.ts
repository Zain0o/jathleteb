export type User = {
  id: string;
  email: string;
  name: string;
  role: "student" | "coach";
  verified: boolean;
  mfa?: { required: boolean; enabled: boolean; verified: boolean };
};
export type Course = {
  id: string;
  title: string;
  level: string;
  description?: string;
  image: string;
  sample: boolean;
  coaching?: boolean;
  lesson_count?: number;
  enrolled?: boolean;
  total?: number;
  completed?: number;
  published?: boolean;
  price_id?: string | null;
  programme_key?: string | null;
  product?: "course" | "programme" | "routine" | "customised";
  outline?: { id: string; title: string; completed?: boolean }[];
  programme?: ProgrammeSummary | null;
};
export type ProgrammeSummary = {
  key: string;
  level: string;
  days: 3 | 5;
  weighted: boolean;
};
export type ProgrammeRow = {
  name: string;
  prescription: string;
  rest?: string;
  locked?: boolean;
};
export type ProgrammeSection = {
  columns: string[];
  notes: string[];
  rows: ProgrammeRow[];
};
export type ProgrammeDay = {
  day: string;
  focus: string;
  notes: string[];
  sections: ProgrammeSection[];
};
export type ProgrammePhase = {
  label: string;
  from: number;
  to: number;
  notes: string[];
  days: ProgrammeDay[];
};
export type Programme = ProgrammeSummary & {
  trial?: boolean;
  subtitle: string;
  overview: { phases: string[]; days: { day: string; cells: string[] }[] };
  guidance: { heading: string; items: string[] }[];
  phases: ProgrammePhase[];
};
export type Lesson = {
  id: string;
  course_id: string;
  title: string;
  position: number;
  body: string;
  video_id: string | null;
  resource_id: string | null;
  completed: boolean;
};
export type Exercise = { name: string; sets: number; reps: number };
export type Workout = {
  id: string;
  title: string;
  day: string;
  exercises: Exercise[];
  notes: string;
};
export type Skill = {
  id: string;
  name: string;
  value: number;
  unit: string;
  day: string;
};
export type Checkin = {
  id: string;
  week: string;
  message: string;
  feedback: string;
  name?: string;
  user_id?: string;
  late_notice_at?: string | null;
  replied_at?: string | null;
};
export type Order = {
  id: string;
  course_id: string;
  status: string;
  amount: number | null;
  currency: string | null;
  created_at: string;
  name?: string;
  title?: string;
  product?: string;
  first_opened_at?: string | null;
  plan_downloaded_at?: string | null;
  plan_sent_at?: string | null;
  user_id?: string;
  current_course_id?: string | null;
  current_title?: string | null;
};
export type Dashboard = {
  courses: Course[];
  workouts: Workout[];
  skills: Skill[];
  checkins: Checkin[];
  orders: Order[];
};
export const emptyDashboard: Dashboard = {
  courses: [],
  workouts: [],
  skills: [],
  checkins: [],
  orders: [],
};
export const today = () => new Date().toLocaleDateString("en-CA");
/** Monday of the current local week as YYYY-MM-DD. */
export const weekStart = () => {
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday.toLocaleDateString("en-CA");
};
// Calendar dates (workout days, check-in weeks) arrive as YYYY-MM-DD and are
// shown as written; only real timestamps are converted to the viewer's zone.
export const displayDate = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : undefined,
  }).format(new Date(value));
