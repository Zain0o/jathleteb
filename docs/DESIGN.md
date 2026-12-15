# Design specification

Internal layout references: `design/hero-concept.png`, `story-concept.png`, `programmes-concept.png`, `training-concept.png`, `contact-concept.png`. Generated with the built-in image tool; excluded from the production build and Git upload. Original photographs of Josh replace all concept likenesses in production.

## Course branch visual update

The campaign uses Josh’s original portrait with a separate textured court graphic in `public/images/court-print.svg`. Its unpainted area follows the 2:3 photograph. Keep both on the same frame when adjusting crops. The two additional shots load only on selection. The training gallery retains its colour photography.

The italic wordmark and campaign headings use Barlow Condensed. Shared controls use sentence-case Manrope, a 6px radius and a minimum 44px target. Keep price and sample descriptions outside the action, connected with `aria-describedby`. The two Josh links use a portrait detail that changes from monochrome to colour on hover. Phone navigation uses a labelled two-line menu icon. The earlier design notes below describe the original campaign.

## Original system

Charcoal #121412 background, #f1f1eb text, #c2ed60 accent, #1b1e1b secondary surfaces, #b0b5aa secondary text. Barlow Condensed 800 for display and controls; Manrope 400/600 for body. Self-hosted fonts. No rounded content cards; native square buttons and media frames. The user selected the dark-only design; there is no light mode or theme toggle.

Page gutters 22-72px. Main sections 68-116px vertical spacing. Header 76-90px. Maximum page width 1720px. Page has five major visual compositions: hero, athlete story, offers, training gallery, FAQ/contact.

## Above-fold copy lock

JATHLETEB. / The athlete / Programmes / Training / Train with Josh / BUILT BY / THE BASICS. / Build strength. Own your bodyweight. / Calisthenics coaching and programmes with Josh. / Find your programme / Meet Josh.

An accessible mobile navigation control is an intentional interface addition. No fake counts, testimonials, credentials or hero badges.

## Motion

The headline enters in sequence to establish hierarchy. Original hero media has a restrained scroll parallax. Sections reveal once to guide reading. Programme tab underline and control feedback make the selected state visible. Transforms and opacity handle animated content. Primary buttons use a CSS-only press scale of 0.98 with a small opacity change over 120ms, without moving layout. Hover-only motion is gated by pointer capability. Reduced motion disables position changes, automatic entry motion, press scaling, parallax and smooth scrolling. Native dialogs manage focus, Escape and modal semantics.

## Intentional reference deviations

- Original photos are used as-is rather than generating a synthetic client likeness or training pose. Story uses the actual handstand image from the advanced course; hero uses the original arms-crossed portrait.
- The programme concept introduced an unsolicited planche photo; it is omitted because it was not part of the brief and the verified offer is the focus.
- Programme details are expanded to distinguish coaching and PDF entry requirements and to support selecting all six verified products. Video lesson counts are from the course pages.
- The level finder is a required functional navigation aid. Its three inputs map only to published coaching thresholds and do not collect/store a visitor profile.
- Phone layouts adapt the design system. Mobile photos appear above headings with a background edge fade to keep text readable. Light mode was removed at the user's request.
- The contact concept contained an incorrect 2024 footer date; the implementation uses the current year.

## Icon family

Phosphor outline arrows for navigation and external links, checks for included items, plus for disclosure and list/X for menus. No custom cursor, fake playback control or loading spinner.

## Visual comparison ledger

Concepts were inspected alongside browser renders. The hero concept's native dimensions are 1505 by 1045; its composition is also checked at 1440 by 1000.

| Comparison          | Result                                                                                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading typography  | Increased desktop headline height and condensed its width to match the two-line campaign composition. Phone headline stays on two lines down to 320px.                  |
| Palette             | Charcoal, off-white and chartreuse retained throughout. User requested dark-only mode; toggle and preference storage removed.                                           |
| Portrait treatment  | Tightened the original portrait's CSS framing and matched the left-edge background fade. Original client likeness intentionally replaces the synthetic concept subject. |
| Offers              | Matching asymmetric two-offer layout; added verified inclusion details and distinct PDF versus coaching criteria for all three levels.                                  |
| Gallery             | Original photos retain natural colour and sharp frames. The requested React Bits FlexCarousel now presents eight photographs with captions and explicit controls.       |
| Navigation and copy | Above-fold wording matches the allowed list. Phosphor arrows are consistent. Mobile menu is a functional responsive adaptation.                                         |
| Responsive layout   | Corrected a social-link overflow at 320px and preserved readable programme buttons.                                                                                     |

The concept composition, palette, copy, media framing and responsive interpretation have been visually verified. Differences in original photography, expanded factual product details and the level finder are intentional and documented above.

## Requested motion and gallery revision

The supplied React Bits FlexCarousel uses the liquid preset, rise intro, 0.5 card height, 12px gap and 0.2 squeeze. Drag, arrow keys, visible previous/next buttons and click-to-expand work alongside normal vertical page scrolling. Autoplay is disabled. Its renderer is loaded only near the gallery; reduced motion, unavailable WebGL and context loss use an ordinary horizontal photo gallery with a native image dialog. Original source attribution and license are retained in `src/components/react-bits/`.

| Before                      | After                                                                     | Why                                                                                       |
| --------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Three fixed training photos | Eight original photos in an interactive liquid rail                       | Shows more of Josh's training while keeping the section focused on photography.           |
| Static navigation labels    | Sticky header, active section underline, 260ms rolling hover labels       | Makes location and navigation feedback visible. Hover motion is limited to fine pointers. |
| Separate headline fades     | Masked headline rise, portrait entrance and short staggered header reveal | Establishes campaign hierarchy once, without a blocking loading screen.                   |
| Social channel text         | Accessible platform logos in the training rail and footer                 | Implements the requested compact social treatment without losing link names.              |
| Generic missing page        | Branded “Lost your form?” page with oversized 404 and home/training links | Recovers navigation within the existing visual language.                                  |

Motion review verdict: ready. Entry animations use transform/opacity, UI feedback stays under 300ms, reduced motion uses static content, page scrolling remains native, and observers/listeners are cleaned up. The WebGL rail sleeps outside the viewport and when settled. This revision keeps the selected dark-only palette.

The 404 direction was selected after browsing [404s.design](https://www.404s.design/), particularly the [UPCLOSE example](https://www.404s.design/sites/upclose): dark, oversized typography suits this site's condensed type and restrained palette. The implementation uses original copy and composition.

## Responsive sizing

The viewport fills the display while content respects the browser's four safe-area insets. Shared gutter and header variables keep section anchors, navigation, dialogs and the footer clear of cutouts and home indicators. On laptops, hero typography responds to available height as well as width; the portrait, text and primary action remain balanced. Phones use a shorter portrait introduction, and short landscape/cover-screen windows switch to a compact side-by-side hero and menu. Long coaching button labels wrap within their panels. Gallery height follows the viewport, with a larger central photo on tall narrow screens. Resizing the viewport updates the gallery and navigation without reloading the page.

Device coverage uses browser CSS viewports, not raw hardware pixels. Recent foldable screen shapes were checked against [Apple's iPhone Duo specifications](https://www.apple.com/iphone-duo/specs/) and [Samsung's Fold8/Flip8 specifications](https://news.samsung.com/us/samsung-galaxy-z-fold8-ultra-fold8-flip8-foldables-perfected-every-way-of-living/). Browser chrome, display scaling and user settings can change the available viewport, so layouts respond continuously between named device sizes.

## Mobile navigation revision

The phone header now uses a labelled MENU control with a chartreuse plus, replacing the hamburger icon. It opens a native full-screen dialog with numbered, oversized links, a current-section highlight, a CLOSE control and the coaching action. Tall screens also show the outlined J. mark and campaign copy; short screens keep the compact links and action. The dialog respects safe areas and supports Escape, trapped focus, explicit focus return, immediate anchor navigation and reduced motion. Entry takes 260ms, link reveals are staggered by 30ms, and dismissal takes 160ms.

The visual direction draws from the accumulated slab-navigation reference and Emil Design Engineering motion guidance, plus [React Bits' Staggered Menu](https://reactbits.dev/components/staggered-menu) and [Codrops' typographic reveal study](https://tympanus.net/codrops/2021/07/28/layout-with-reveal-animations-and-content-preview/). This is an original CSS/native-dialog implementation; it adds no animation dependency.
