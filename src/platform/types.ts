export type User = {
  id: string;
  email: string;
  name: string;
  role: "student" | "coach";
  verified: boolean;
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
  outline?: { id: string; title: string }[];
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
export const displayDate = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
