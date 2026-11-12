import type { ReactNode } from "react";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import type { User } from "./types";
import { BrandMark } from "../components/BrandMark";
import { workspacePages } from "./ui/navigation";
import { NavigationSearch } from "./ui/NavigationSearch";
import { MobileNavigation } from "./ui/MobileNavigation";
import { PolicyLinks } from "../legal/PolicyLinks";
import "./workspace.css";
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
  const prefix = demo ? "/learn/demo" : "/learn";
  const current =
    workspacePages.find((page) => path === prefix + page.path)?.label ??
    (path.includes("/course/")
      ? "Course player"
      : path.includes("/admin")
        ? "Coach studio"
        : "Workspace");
  return (
    <div className="academy workspace-shell">
      <a className="skip-link" href="#academy-main">
        Skip to learning content
      </a>
      <aside className="academy-rail" aria-label="Training navigation">
        <a className="academy-brand" href="/" aria-label="Jathleteb home">
          <BrandMark symbol={false} />
        </a>
        <nav className="workspace-desktop-nav" aria-label="Learning navigation">
          {workspacePages.map((page) => {
            const Icon = page.icon;
            const selected =
              path === prefix + page.path ||
              (page.path === "/courses" &&
                path.startsWith(prefix + "/course/"));
            return (
              <a
                key={page.path}
                href={prefix + page.path}
                aria-current={selected ? "page" : undefined}
              >
                <Icon size={21} aria-hidden="true" />
                <span>{page.label}</span>
              </a>
            );
          })}
          {user?.role === "coach" && (
            <a
              href="/learn/admin"
              aria-current={
                path.startsWith("/learn/admin") ? "page" : undefined
              }
            >
              <SlidersHorizontalIcon size={21} aria-hidden="true" />
              Coach studio
            </a>
          )}
        </nav>
        <div className="academy-rail-bottom">
          <p>BUILT BY THE BASICS.</p>
          <a href="/">Back to the website</a>
        </div>
      </aside>
      <div className="academy-body">
        <header className="academy-top">
          <nav aria-label="Breadcrumb" className="workspace-breadcrumb">
            <a href={prefix}>Learning</a>
            <CaretRightIcon size={13} aria-hidden="true" />
            <span aria-current="page">{current}</span>
          </nav>
          <div className="workspace-top-actions">
            <NavigationSearch prefix={prefix} />
            <div className="workspace-user-actions">
              {demo ? (
                <a href="/learn/register">Create an account</a>
              ) : user ? (
                <>
                  <span className="academy-avatar" aria-hidden="true">
                    {user.name.slice(0, 1)}
                  </span>
                  <span className="workspace-user-name">{user.name}</span>
                  <button className="academy-quiet" onClick={onExit}>
                    Sign out
                  </button>
                </>
              ) : (
                <a href="/learn/login">Sign in</a>
              )}
            </div>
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
          <a
            href="/"
            className="academy-footer-brand"
            aria-label="Jathleteb home"
          >
            <BrandMark />
          </a>
          <p>
            Sample lessons demonstrate the platform. Josh’s programme content
            will be added before launch.
          </p>
          <PolicyLinks />
        </footer>
      </div>
      <MobileNavigation
        prefix={prefix}
        path={path}
        coach={user?.role === "coach"}
      />
    </div>
  );
}
