// Josh's free swap to the right level for a 12-week programme (4 Dec 2026).
// A swap moves a paid enrolment to another programme without a new payment and
// is recorded so refunds, disputes and audits still trace to the original order.
export async function migrateProgrammeSwaps(db) {
  await db.query(`CREATE TABLE programme_swaps (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_course text NOT NULL REFERENCES courses(id),
    to_course text NOT NULL REFERENCES courses(id),
    session_id text NOT NULL,
    coach_id text REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (from_course <> to_course)
  )`);
}
