-- =====================================================================
-- Orfira: схема базы данных (PostgreSQL 12 и новее)
-- Выполняется автоматически при запуске сервера (npm run dev:all).
-- Можно выполнить и вручную: pgAdmin 4 -> база orfira -> Query Tool.
-- Скрипт безопасно запускать повторно (CREATE ... IF NOT EXISTS).
-- =====================================================================

-- ---------- Пользователи и сессии ----------
-- Две роли: student (регистрируется сам) и teacher (создаётся командой на сервере).
CREATE TABLE IF NOT EXISTS users (
 id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 email         VARCHAR(254) NOT NULL UNIQUE,
 password_hash TEXT         NOT NULL,                       -- scrypt: соль:хеш, пароль не хранится
 role          VARCHAR(10)  NOT NULL CHECK (role IN ('student','teacher')),
 created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
 token_hash CHAR(64)    PRIMARY KEY,                        -- SHA-256 от токена из cookie
 user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);

-- ---------- Учебные группы ----------
CREATE TABLE IF NOT EXISTS study_groups (
 id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name        VARCHAR(100) NOT NULL,
 teacher_id  BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 invite_code CHAR(12)     NOT NULL UNIQUE,                  -- код приглашения для студентов
 created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_members (
 group_id   BIGINT      NOT NULL REFERENCES study_groups(id) ON DELETE CASCADE,
 student_id BIGINT      NOT NULL REFERENCES users(id)        ON DELETE CASCADE,
 joined_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY (group_id, student_id)
);
CREATE INDEX IF NOT EXISTS group_members_student_idx ON group_members(student_id);

-- ---------- Дисциплины ----------
CREATE TABLE IF NOT EXISTS disciplines (
 id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 teacher_id  BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title       VARCHAR(150) NOT NULL,
 description TEXT         NOT NULL DEFAULT '',
 created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
 UNIQUE (teacher_id, title)
);

-- ---------- Уроки ----------
-- stages (этапы/таймкоды) и spots (хотспоты на 3D-модели) хранятся как JSONB:
--   stages: [{id,name,time,endTime,modelUrl,modelName,modelComment}]
--   spots : [{id,title,time,description,position:[x,y,z],stageId}]
-- Видео и GLB-файлы лежат в server/uploads, в таблице хранятся ссылки.
CREATE TABLE IF NOT EXISTS lessons (
 id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 discipline_id BIGINT       NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
 title         VARCHAR(200) NOT NULL,
 description   TEXT         NOT NULL DEFAULT '',
 duration      VARCHAR(20)  NOT NULL DEFAULT '—',
 status        VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 video_url     TEXT,
 video_name    TEXT,
 model_url     TEXT,
 model_name    TEXT,
 stages        JSONB        NOT NULL DEFAULT '[]'::jsonb,
 spots         JSONB        NOT NULL DEFAULT '[]'::jsonb,
 created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
 updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lessons_discipline_idx ON lessons(discipline_id);

-- Каким группам открыт урок
CREATE TABLE IF NOT EXISTS lesson_groups (
 lesson_id BIGINT NOT NULL REFERENCES lessons(id)      ON DELETE CASCADE,
 group_id  BIGINT NOT NULL REFERENCES study_groups(id) ON DELETE CASCADE,
 PRIMARY KEY (lesson_id, group_id)
);

-- ---------- Задания ----------
-- questions: [{type:'Тест'|'Развернутый ответ'|'3D-модель', title, description, options[], correctIndex}]
CREATE TABLE IF NOT EXISTS tasks (
 id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 discipline_id BIGINT       NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
 lesson_id     BIGINT       REFERENCES lessons(id) ON DELETE SET NULL,
 title         VARCHAR(200) NOT NULL,
 deadline      DATE,                                        -- срок сдачи (необязателен для черновика, обязателен для выданного задания)
 status        VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active')),
 questions     JSONB        NOT NULL DEFAULT '[]'::jsonb,
 created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
 updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tasks_discipline_idx ON tasks(discipline_id);
CREATE INDEX IF NOT EXISTS tasks_lesson_idx ON tasks(lesson_id);

-- Каким группам выдано задание
CREATE TABLE IF NOT EXISTS task_groups (
 task_id  BIGINT NOT NULL REFERENCES tasks(id)         ON DELETE CASCADE,
 group_id BIGINT NOT NULL REFERENCES study_groups(id)  ON DELETE CASCADE,
 PRIMARY KEY (task_id, group_id)
);

-- ---------- Работы студентов ----------
-- Одна работа на задание от одного студента. После статуса 'revision' студент
-- может отправить работу повторно (запись обновляется, статус снова 'pending').
-- status: pending = на проверке, reviewed = проверено, revision = на доработку.
-- grade: исторические оценки до v1.2.5; новые проверки не выставляют оценку.
CREATE TABLE IF NOT EXISTS submissions (
 id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 task_id         BIGINT      NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 student_id      BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 answers         JSONB       NOT NULL DEFAULT '{}'::jsonb,   -- {"0": "текст" | индекс варианта, ...}
 attachment_url  TEXT,
 attachment_name TEXT,
 status          VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','revision')),
 grade           SMALLINT    CHECK (grade BETWEEN 2 AND 5),
 comment         TEXT        NOT NULL DEFAULT '',
 created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewed_at     TIMESTAMPTZ,
 UNIQUE (task_id, student_id)
);
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS quiz_result JSONB;
CREATE INDEX IF NOT EXISTS submissions_student_idx ON submissions(student_id);

-- ---------- Прогресс по урокам ----------
CREATE TABLE IF NOT EXISTS lesson_progress (
 lesson_id    BIGINT      NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
 student_id   BIGINT      NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
 percent      SMALLINT    NOT NULL DEFAULT 0 CHECK (percent BETWEEN 0 AND 100),
 completed    BOOLEAN     NOT NULL DEFAULT FALSE,
 updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 completed_at TIMESTAMPTZ,
 PRIMARY KEY (lesson_id, student_id)
);
CREATE INDEX IF NOT EXISTS lesson_progress_student_idx ON lesson_progress(student_id);

-- v1.2.0: профиль, совместимый с существующей базой
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT NOT NULL DEFAULT '';

-- v1.2.5: временный пароль преподавателя, владелец загруженного файла.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS media_uploads (
 file_name VARCHAR(40) PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS media_uploads_owner_idx ON media_uploads(owner_id);

-- v1.2.7: архивирование уроков без удаления прогресса и связанных работ.
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
