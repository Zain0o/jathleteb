# Build an original platform alongside the marketing website

The user chose an original JATHLETEB implementation after reviewing LearnHouse's AGPL community licence and Enterprise payment offering. LearnHouse is a product reference; none of its source or Enterprise code is incorporated. Keep the existing React/Vite marketing site and add a same-origin learning interface backed by a Node API, PostgreSQL, private media and Stripe Checkout. Local development uses embedded PostgreSQL (PGlite); production requires a persistent backend host and PostgreSQL rather than Vercel's ephemeral filesystem.

Use opaque, database-backed HttpOnly sessions and enforce every enrolment, ownership and coach permission on the server. Production sales remain off until content, delivery services, business policies and Stripe are configured and verified. The existing production site is not replaced by this branch preview.
