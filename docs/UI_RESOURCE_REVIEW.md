# UI resource review and integration

Reviewed on 30 October 2026 for the existing JATHLETEB React/Vite course branch. The selected direction keeps the charcoal/chartreuse palette, original wordmark and client symbol, original photography, square content frames, the single offers section and all approved prices.

The links are a mixture of component libraries, examples and design guidance. They are not nine compatible packages to install together. The additions are original JATHLETEB components using the project's existing React, Motion and Phosphor dependencies. No upstream implementation, paid component, theme preset or remote runtime script is copied or installed. There is no Tailwind/shadcn migration or global skill installation.

## Sources considered

| Source                                                                                                                                                                                                                                                                                                         | Useful direction                                                                                                    | Applied decision                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Beautiful UI](https://www.beautifului.dev/)                                                                                                                                                                                                                                                                   | Compact navigation, explicit task status, loading and search hierarchy. Its examples primarily serve AI interfaces. | Adapt the information hierarchy to workspace navigation and status feedback. AI prompts, reasoning panels and fabricated task streams do not belong in the training product.                                |
| [beUI Motion](https://beui.dev/components/motion) and [Tabs](https://beui.dev/components/motion/tabs)                                                                                                                                                                                                          | State-aware selection indicators and controls that retain clear labels.                                             | A shared selection marker for pointer-driven programme filters, using the existing Motion package. Keyboard changes and reduced motion are immediate. Layout features load only when needed.                |
| [Transitions.dev](https://transitions.dev/library.html)                                                                                                                                                                                                                                                        | Feedback for a completed operation, transient notices and content-shaped loading.                                   | A brief save-notification entrance and explicit saving/completed lesson-button states. No confetti, perpetual decorative effects or spinning training statistics.                                           |
| [shadcn/ui components](https://ui.shadcn.com/docs/components), [Command](https://ui.shadcn.com/docs/components/base/command), [Skeleton](https://ui.shadcn.com/docs/components/base/skeleton)                                                                                                                  | Reusable command navigation, loading structure, explicit control states and empty-state composition.                | Original native-dialog workspace search, keyboard navigation and stable loading scaffolds adapted to this project's CSS and branding.                                                                       |
| [UI Skills](https://www.ui-skills.com/)                                                                                                                                                                                                                                                                        | A catalogue of guidance, including visible focus rings, readable numbers, stable media and touch targets.           | Apply the relevant checks to the new controls: 44px targets, labelled inputs, focus return, no image-induced shifts and tabular progress numbers. Treat it as reference guidance, not a shipped dependency. |
| [coss ui](https://coss.com/ui) and [Command](https://coss.com/ui/docs/components/command)                                                                                                                                                                                                                      | Clear grouped app navigation, command results and focus-managed overlays.                                           | Workspace search combines meaningful page labels and descriptions. Mobile More opens a native dialog; every destination remains a real link.                                                                |
| [Design System Checklist](https://www.designsystemchecklist.com/) and its [foundation](https://github.com/ardakaracizmeli/design-system-checklist/blob/master/src/data/designFoundations.js)/[component](https://github.com/ardakaracizmeli/design-system-checklist/blob/master/src/data/components.js) checks | Consistent tokens, breakpoints, roles, keyboard/focus relationships and loading/disabled states.                    | Keep existing design tokens and safe-area handling; verify dark contrast, focus, status semantics, keyboard operation and responsive app navigation.                                                        |
| [ReUI](https://reui.io/components) and [Tabs](https://reui.io/components/tabs)                                                                                                                                                                                                                                 | Stateful controls, counts and understandable content switching.                                                     | Programme filters show counts derived from real catalogue data, expose pressed state, support arrow/Home/End keys, and report the result count. Zero results have an explicit recovery action.              |
| [Emil Kowalski: You Don't Need Animations](https://emilkowal.ski/ui/you-dont-need-animations)                                                                                                                                                                                                                  | Motion serves feedback and hierarchy; frequent keyboard actions should be immediate.                                | Search opens immediately; arrow selection and keyboard course switching have no decorative delay. Only pointer filter changes and short notifications animate, with reduced-motion alternatives.            |

## Before and after

| Before                                                                   | After                                                                                      | Why                                                                                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile learning destinations occupy a clipped horizontal header rail     | Thumb-reachable Home, Courses, Log, Progress and More navigation                           | Keeps common destinations visible without horizontal scrolling; More exposes check-ins/account and the website link.                                          |
| Workspace location shows a raw path suffix                               | Labelled breadcrumb with readable page names                                               | Users can see their location and return to the dashboard.                                                                                                     |
| Every page change requires finding the navigation item                   | Search dialog with Cmd/Ctrl+K, results, arrows, Enter, Escape and focus return             | Gives desktop users a quick route and phone users a labelled search button. Shortcuts do not steal input from an unrelated text field or another open dialog. |
| Plain loading sentence and an empty workspace while session data arrives | Lightweight branded boot state and content-shaped workspace skeleton                       | Explains the real loading state without an artificial intro delay or invented progress.                                                                       |
| Save messages remain in the document until another operation             | Dismissible live status notification with a short entrance and automatic timeout           | Makes the result visible without permanently displacing content. Reading/focus pauses dismissal; important errors and local email links remain inline.        |
| Selected filters use an abrupt independent background                    | One pointer-driven shared marker with real result counts                                   | Makes selection legible; keyboard and reduced-motion updates remain instant.                                                                                  |
| Lesson completion is text-only feedback                                  | Clear pending/completed icon and text, plus dashboard progress from actual completion data | Confirms the action without inventing videos, milestones or customer results.                                                                                 |

## Implementation and boundaries

`src/platform/ui/` contains navigation metadata, search, mobile navigation, filters, notifications and workspace skeletons. `workspace.css` owns their token-based styling. The small initial learning boot state loads with the entry bundle. Larger layout-animation features are split into their own async chunk; no new package is required.

Native dialogs preserve browser modality and Escape behavior. Search has a labelled input/combobox and controlled option selection. Navigation is never treated as an access gate: protected lessons, paid courses, coaching entitlement, signed webhooks and the private WhatsApp release all remain server-controlled. Sample mode is still explicitly labelled and has no WhatsApp reveal action.

Course prices remain £250 each; PDFs remain from £25; online coaching remains £200/month or £500 for 12 weeks. Public coaching enquiries still use Instagram. The protected API and actual course media still require their documented production setup; these UI additions do not turn the static Vercel preview into a connected payment service.

## Action hierarchy follow-up, 2 November 2026

Preservation pass: existing athlete photography, typography and dark/lime tokens.
Design variance 6, motion intensity 3 and visual density 4 for this pass: structured
actions and brief feedback rather than a new layout or ornamental effects.

Reviewed the installed design-taste and Emil interaction guidance, plus
[Radix Button](https://www.radix-ui.com/themes/docs/components/button) for the
difference between primary, secondary and utility actions. The implementation
remains original React/native CSS with the existing Phosphor family, rather than
a Radix theme or library migration.

Primary marketing actions pair a clear label with a short explanation. Contextual
symbols distinguish the learning workspace, an email enquiry and Instagram.
Ordinary form actions keep their plain labels. Secondary links gain a brief
underline on hover or keyboard focus. Athlete principles use a single editorial
rule rather than full-width underlines that could imply links. Lesson rows show
focus/hover position with a highlighted edge and number.

The PDF card previously opened the same course illustration as the course card.
It now opens a PDF-specific email enquiry with the chosen level in the subject.
No email is sent automatically. Prices, the course preview and paid-access
controls retain their existing meanings.

The earlier October resource pass above did not copy upstream implementations.
The later Stageshow illustration has its own pinned MIT kit and provenance under
`src/components/programme-preview/kit/`; its rehearsal notes remain alongside it.

## Programme selection and mobile navigation

The programme selector pairs each level with its existing court artwork and places the level finder beside the choice. Accepting a recommendation focuses the corresponding tab. [Keyboard conventions for tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)

The mobile menu opens immediately when activated by keyboard, and Escape returns focus directly to the opener. Pointer activation keeps the existing slide and stagger when motion is enabled. On a slow homepage load, the original brand mark appears inside the pending portrait after 250 ms. The headline, programme link and navigation are available throughout. [Emil Kowalski’s animation review guidance, pinned to the reviewed revision](https://github.com/emilkowalski/skills/blob/64eb3deb9a5fbfa041faf783e0bc3fd635872e9c/skills/review-animations/SKILL.md)

## Motion timing pass (29 November)

Reviewed against the same Emil Kowalski skill set as listed on [skills.sh](https://www.skills.sh/emilkowalski/skills) and [AI for UI](https://aiforui.dev/skills), in particular the choreography and animation review guidance. No package, skill or upstream code was added.

| Before                                                                                                        | After                                                                                                      | Why                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero headline, copy and actions finished entering after about 1.2 s; portrait and header trace ran for 1.05 s | Headline 720 ms, copy and actions start at 240/320 ms and finish by about 0.9 s; portrait and trace 800 ms | Marketing entrances should stay short with small, even steps (now 80–90 ms), so the main action is usable sooner. The order and curve are unchanged. |
| Social icons pressed to `scale(0.94)` over 180 ms                                                             | `scale(0.97)` over 160 ms, matching buttons and menu controls                                              | One consistent press response across the site.                                                                                                       |

Reduced-motion visitors still receive no entrance animation.

## Animation opportunity sweep (29 November)

A pass using Emil Kowalski's [find animation opportunities](https://aiforui.dev/skills/find-animation-opportunities) skill, [pinned revision](https://github.com/emilkowalski/skills/blob/64eb3deb9a5fbfa041faf783e0bc3fd635872e9c/skills/find-animation-opportunities/SKILL.md). Each candidate had to pass frequency, purpose, speed and function. Everything uses the existing `--ease` token and stays off under reduced motion, matching the site's global reduced-motion rule.

| Location                                      | Before                                                              | Purpose                     | Frequency  | Now                                                                                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------- | --------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FAQ answers (`src/App.tsx`, `src/styles.css`) | Opened and closed in one frame                                      | State indication            | Occasional | Height eases over 260 ms where the browser supports size interpolation, and the answer fades in over 240 ms. Other browsers keep the instant height change. |
| Level finder and training photo dialogs       | Appeared in one frame, while the programme preview already faded in | Preventing a jarring change | Occasional | 200 ms fade from `scale(0.97)` with a backdrop fade. They stay centred, and closing remains immediate.                                                      |
| Level finder result                           | Appeared in one frame after submitting                              | State indication            | Rare       | 240 ms fade and 8 px rise                                                                                                                                   |

Rejected candidates:

- Mobile menu and workspace search opened from the keyboard: **keyboard-initiated and repeated navigation**, so they stay immediate. The level finder and photo dialogs keep their short entrance even when opened with Enter or Space, because each opens occasionally, from a single trigger, and is not a shortcut.
- Programme level tabs: **frequent selection**. The pointer marker already exists, and keyboard changes stay instant.
- Programme prices and catalogue counts: **information people read**, so no count-up or redraw.
- Workspace navigation and progress data: **high frequency and functional data**.
- Further section entrances: the homepage already has a hero entrance and section reveals, so adding more would hold content back.
