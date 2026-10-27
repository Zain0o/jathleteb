# Design specification

Internal layout references: `design/hero-concept.png`, `story-concept.png`, `programmes-concept.png`, `training-concept.png`, `contact-concept.png`. Generated with the built-in image tool; excluded from the production build and Git upload. Original photographs of Josh replace all concept likenesses in production.

## System

Charcoal #121412 background, #f1f1eb text, #c2ed60 accent, #1b1e1b secondary surfaces, #b0b5aa secondary text. Barlow Condensed 700/800 for display and controls; Manrope 400/500/600 for body. Self-hosted fonts. No rounded content cards; native square buttons and media frames. Light theme uses #f1f1eb, #171b14 and #4f6e16 for readable hierarchy. Default follows system preference; manual preference is saved locally.

Page gutters 22-72px. Main sections 68-116px vertical spacing. Header 76-90px. Maximum page width 1720px. Page has five major visual compositions: hero, athlete story, offers, training gallery, FAQ/contact.

## Above-fold copy lock

JATHLETEB. / The athlete / Programmes / Training / Train with Josh / BUILT BY / THE BASICS. / Build strength. Own your bodyweight. / Calisthenics coaching and programmes with Josh. / Find your programme / Meet Josh.

An accessible theme control and mobile navigation control are intentional interface additions. No fake counts, testimonials, credentials or hero badges.

## Motion

The headline enters in sequence to establish hierarchy. Original hero media has a restrained scroll parallax. Sections reveal once to guide reading. Programme tab underline and control feedback make the selected state visible. Transforms and opacity handle animated content. Hover-only motion is gated by pointer capability. Reduced motion disables position changes, automatic entry motion, parallax and smooth scrolling. Native dialogs manage focus, Escape and modal semantics.

## Intentional reference deviations

- Original photos are used as-is rather than generating a synthetic client likeness or training pose. Story uses the actual handstand image from the advanced course; hero uses the original arms-crossed portrait.
- The programme concept introduced an unsolicited planche photo; it is omitted because it was not part of the brief and the verified offer is the focus.
- Programme details are expanded to distinguish coaching and PDF entry requirements and to support selecting all six verified products. Video lesson counts are from the course pages.
- The level finder is a required functional navigation aid. Its three inputs map only to published coaching thresholds and do not collect/store a visitor profile.
- Light mode and phone layouts adapt the design system. Mobile photos appear above headings with a background edge fade to keep text readable.
- The contact concept contained an incorrect 2024 footer date; the implementation uses the current year.

## Icon family

Phosphor outline arrows for navigation and external links, checks for included items, plus for disclosure, sun/moon for theme and list/X for menus. No custom cursor, fake playback control or loading spinner.
