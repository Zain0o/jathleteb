import type { ReactNode } from "react";
import { HouseIcon } from "@phosphor-icons/react/dist/csr/House";
import { BooksIcon } from "@phosphor-icons/react/dist/csr/Books";
import { BarbellIcon } from "@phosphor-icons/react/dist/csr/Barbell";
import { TrendUpIcon } from "@phosphor-icons/react/dist/csr/TrendUp";
import { ChatCircleTextIcon } from "@phosphor-icons/react/dist/csr/ChatCircleText";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import type { User } from "./types";
import { BrandMark } from "../components/BrandMark";
export function Shell({
  children,
  path,
  user,
  demo,
  onExit,
}: {
  children: ReactNode;
  path: string;
  user: User | null;
  demo: boolean;
  onExit: () => void;
}) {
  const links = [
    ["", "Dashboard", HouseIcon],
    ["/courses", "My courses", BooksIcon],
    ["/workouts", "Workout log", BarbellIcon],
    ["/progress", "Progress", TrendUpIcon],
    ["/checkins", "Coach check-ins", ChatCircleTextIcon],
    ["/account", "Account", UserCircleIcon],
  ] as const;
  const prefix = demo ? "/learn/demo" : "/learn";
  return (
    <div className="academy">
      <a className="skip-link" href="#academy-main">
        Skip to learning content
      </a>
      <aside className="academy-rail">
        <a className="academy-brand" href="/" aria-label="Jathleteb home">
          <BrandMark />
        </a>
        <nav aria-label="Learning navigation">
          {links.map(([href, label, Icon]) => (
            <a
              key={label}
              href={`${prefix}${href}`}
              aria-current={path === `${prefix}${href}` ? "page" : undefined}
            >
              <Icon size={21} />
              <span>{label}</span>
            </a>
          ))}
          {user?.role === "coach" && (
            <a
              href="/learn/admin"
              aria-current={
                path.startsWith("/learn/admin") ? "page" : undefined
              }
            >
              <SlidersHorizontalIcon size={21} />
              Coach studio
            </a>
          )}
        </nav>
        <div className="academy-rail-bottom">
          <p>BUILT BY THE BASICS.</p>
          <a href="/">Back to the website ↗</a>
        </div>
      </aside>
      <div className="academy-body">
        <header className="academy-top">
          <span>
            Learning <span aria-hidden="true"> / </span>{" "}
            {path.includes("/course/")
              ? "Course player"
              : path.split("/").filter(Boolean).at(-1) === "demo" ||
                  path === "/learn"
                ? "Dashboard"
                : path.split("/").at(-1)?.replace("checkins", "Check-ins")}
          </span>
          <div>
            {demo ? (
              <a href="/learn/register">Create an account ↗</a>
            ) : user ? (
              <>
                <span className="academy-avatar" aria-hidden="true">
                  {user.name.slice(0, 1)}
                </span>
                <span>{user.name}</span>
                <button className="academy-quiet" onClick={onExit}>
                  Sign out
                </button>
              </>
            ) : (
              <a href="/learn/login">Sign in ↗</a>
            )}
          </div>
        </header>
        <main id="academy-main" className="academy-main" tabIndex={-1}>
          <p className="academy-notice">
            {demo
              ? "Sample workspace · no real purchases · changes last until you leave this preview."
              : "Platform preview · sample programmes · live sales are disabled."}
          </p>
          {children}
        </main>
        <footer className="academy-footer">
          Sample lessons demonstrate the platform. Josh’s programme content will
          be added before launch.
        </footer>
      </div>
    </div>
  );
}
