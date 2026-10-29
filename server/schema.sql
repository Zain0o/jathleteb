CREATE TABLE IF NOT EXISTS users (
 id text PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
 password_hash text NOT NULL, role text NOT NULL DEFAULT 'student' CHECK(role IN ('student','coach')),
 verified boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 csrf text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS account_tokens (
 token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 purpose text NOT NULL CHECK(purpose IN ('verify','reset')), expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS courses (
 id text PRIMARY KEY, title text NOT NULL, level text NOT NULL CHECK(level IN ('beginner','intermediate','advanced')),
 description text NOT NULL, image text NOT NULL, published boolean NOT NULL DEFAULT false,
 sample boolean NOT NULL DEFAULT true, price_id text, coaching boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS lessons (
 id text PRIMARY KEY, course_id text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 title text NOT NULL, position integer NOT NULL CHECK(position >= 0), body text NOT NULL,
 video_id text, resource_id text, UNIQUE(course_id, position)
);
CREATE TABLE IF NOT EXISTS media (
 id text PRIMARY KEY, filename text NOT NULL, original_name text NOT NULL, mime text NOT NULL,
 size bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS enrolments (
 user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 course_id text NOT NULL REFERENCES courses(id), source text NOT NULL CHECK(source IN ('sample','stripe')),
 active boolean NOT NULL DEFAULT true, session_id text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id, course_id)
);
CREATE TABLE IF NOT EXISTS lesson_progress (
 user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
 completed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS workouts (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title text NOT NULL, day date NOT NULL, exercises jsonb NOT NULL, notes text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS skills (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name text NOT NULL, value numeric NOT NULL CHECK(value >= 0), unit text NOT NULL, day date NOT NULL
);
CREATE TABLE IF NOT EXISTS checkins (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 week date NOT NULL, message text NOT NULL, feedback text NOT NULL DEFAULT '',
 replied_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id, week)
);
CREATE TABLE IF NOT EXISTS orders (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), course_id text NOT NULL REFERENCES courses(id),
 session_id text UNIQUE, payment_intent text UNIQUE, amount bigint, currency text,
 status text NOT NULL CHECK(status IN ('pending','paid','refunded','disputed','failed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stripe_events (id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS stripe_payment_states (
 payment_intent text PRIMARY KEY, status text NOT NULL CHECK(status IN ('paid','refunded','disputed'))
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS workouts_user_day ON workouts(user_id, day);
CREATE INDEX IF NOT EXISTS skills_user_day ON skills(user_id, day);
CREATE INDEX IF NOT EXISTS checkins_user ON checkins(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_checkout ON orders(user_id,course_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS coach_audit (
 id bigserial PRIMARY KEY, user_id text NOT NULL REFERENCES users(id),
 action text NOT NULL, route text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
