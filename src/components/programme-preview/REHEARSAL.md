# Rehearsal: programme preview

Gold: Stageshow `static-card` at upstream commit
`802057409787133703c56001080169e347305572`.
Kept the cropped window, a single progress detail over its sidebar, Stage fitting,
Window chrome and Row anatomy. Changed the colours, fonts, content and symbols
to JATHLETEB; compact uses a course panel rather than a squeezed desktop window.

Place: the existing course/platform preview actions open a native dialog. The
main page gains no extra section. Preview code loads only when requested.

Story: a still of a sample programme with one completed lesson and the next
lesson selected. Example progress and unfinished course content are explicitly
labelled. The real action opens the interactive sample catalogue. No simulated
video or customer record is presented as real.

Captured: desktop and 390px compact stills, dark look. Both Stageshow still gates
passed. This is a still, so cursor choreography, loops and autoplay are not used.
The brief dialog entrance uses opacity only and respects reduced motion.

Review: a fresh reviewer checked gold, wide and compact frames. They identified
excess compact spacing; removed the reserved title height and shortened the
compact stage by 60px. A strict-mode close-event race and keyboard focus wrapping
were reproduced and fixed during browser checks.

Verification covers requested loading, all three levels, open/close/Escape,
focus restoration and wrapping, mobile/desktop geometry, readable input sizes,
reduced motion, sample disclosure and destination, console health and automated
accessibility. See the release conversation for browser and CI results.

Not checked: real phone keyboard behaviour, long-press feel, notch/home-indicator
geometry on physical hardware, outdoor display contrast or frame pacing on a
mid-range phone. Browser emulation is not physical-device verification.

Known console warning: Firefox reports the existing OGL training carousel's
`texImage` alpha/flip deprecation. It is outside the new preview (which uses no
WebGL); browser checks retain this specific warning and fail on unexpected ones.
