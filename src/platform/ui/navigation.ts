import { HouseIcon } from "@phosphor-icons/react/dist/csr/House";
import { BooksIcon } from "@phosphor-icons/react/dist/csr/Books";
import { BarbellIcon } from "@phosphor-icons/react/dist/csr/Barbell";
import { TrendUpIcon } from "@phosphor-icons/react/dist/csr/TrendUp";
import { ChatCircleTextIcon } from "@phosphor-icons/react/dist/csr/ChatCircleText";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";
export const workspacePages = [
  {
    path: "",
    label: "Dashboard",
    short: "Home",
    hint: "Your next lesson and weekly training",
    icon: HouseIcon,
  },
  {
    path: "/courses",
    label: "My courses",
    short: "Courses",
    hint: "Find a programme or continue learning",
    icon: BooksIcon,
  },
  {
    path: "/workouts",
    label: "Workout log",
    short: "Log",
    hint: "Record a session, sets and repetitions",
    icon: BarbellIcon,
  },
  {
    path: "/progress",
    label: "Progress",
    short: "Progress",
    hint: "Track your skills and training records",
    icon: TrendUpIcon,
  },
  {
    path: "/checkins",
    label: "Coach check-ins",
    short: "Check-ins",
    hint: "Reflect on your week with Josh",
    icon: ChatCircleTextIcon,
  },
  {
    path: "/account",
    label: "Account",
    short: "Account",
    hint: "Profile, course purchases and coaching support",
    icon: UserCircleIcon,
  },
] as const;
