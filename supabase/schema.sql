-- SAT Verbal CRM — схема базы для Supabase.
-- Запуск: Supabase Dashboard → SQL Editor → New query → вставить весь файл → Run.
-- Скрипт можно запускать повторно: он ничего не удаляет.

-- Ученики -------------------------------------------------------------------
create table if not exists public.students (
  id              uuid primary key,
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null,
  contact         text not null default '',
  parent_contact  text not null default '',
  status          text not null default 'active'
                  check (status in ('lead', 'active', 'paused', 'finished')),
  start_date      date,
  exam_date       date,
  baseline_score  smallint check (baseline_score between 200 and 800),
  target_score    smallint check (target_score between 200 and 800),
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Уроки ---------------------------------------------------------------------
create table if not exists public.lessons (
  id            uuid primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id    uuid not null references public.students (id) on delete cascade,
  date          date not null,
  duration_min  integer not null default 60 check (duration_min >= 0),
  topics        text[] not null default '{}',
  homework      text not null default '',
  notes         text not null default '',
  paid          boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Пробные тесты -------------------------------------------------------------
create table if not exists public.scores (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id  uuid not null references public.students (id) on delete cascade,
  date        date not null,
  source      text not null default '',
  score       smallint not null check (score between 200 and 800),
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists students_owner_idx on public.students (owner_id);
create index if not exists lessons_owner_idx on public.lessons (owner_id);
create index if not exists lessons_student_idx on public.lessons (student_id);
create index if not exists scores_owner_idx on public.scores (owner_id);
create index if not exists scores_student_idx on public.scores (student_id);

-- updated_at обновляется автоматически -------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists students_touch on public.students;
create trigger students_touch before update on public.students
  for each row execute function public.touch_updated_at();

drop trigger if exists lessons_touch on public.lessons;
create trigger lessons_touch before update on public.lessons
  for each row execute function public.touch_updated_at();

drop trigger if exists scores_touch on public.scores;
create trigger scores_touch before update on public.scores
  for each row execute function public.touch_updated_at();

-- Доступ: каждый пользователь видит и меняет только свои строки -------------
alter table public.students enable row level security;
alter table public.lessons  enable row level security;
alter table public.scores   enable row level security;

revoke all on public.students, public.lessons, public.scores from anon;
grant select, insert, update, delete on public.students, public.lessons, public.scores to authenticated;

drop policy if exists "students: own rows" on public.students;
create policy "students: own rows" on public.students
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Для уроков и тестов дополнительно проверяем, что ученик тоже свой.
drop policy if exists "lessons: own rows" on public.lessons;
create policy "lessons: own rows" on public.lessons
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists "scores: own rows" on public.scores;
create policy "scores: own rows" on public.scores
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.owner_id = (select auth.uid())
    )
  );

-- Материалы (библиотека: тесты, сеты, словари, теория, видео) ----------------
create table if not exists public.materials (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  url         text not null default '',
  kind        text not null default 'other'
              check (kind in ('test', 'practice', 'vocab', 'theory', 'video', 'other')),
  skills      text[] not null default '{}',
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists materials_owner_idx on public.materials (owner_id);

drop trigger if exists materials_touch on public.materials;
create trigger materials_touch before update on public.materials
  for each row execute function public.touch_updated_at();

alter table public.materials enable row level security;
revoke all on public.materials from anon;
grant select, insert, update, delete on public.materials to authenticated;

drop policy if exists "materials: own rows" on public.materials;
create policy "materials: own rows" on public.materials
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ============================================================================
-- Сеты вопросов и задания ученикам
-- ============================================================================

-- Сеты: вопросы (без ответов) + ключ. Читает и меняет только владелец;
-- ученики получают вопросы только через get_assignment() по токену задания.
create table if not exists public.question_sets (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  subtitle    text not null default '',
  skills      text[] not null default '{}',
  -- [{n, difficulty, stimulus, stem, choices: [{letter, html}]}]
  questions   jsonb not null check (jsonb_typeof(questions) = 'array'),
  -- ключ ответов (буквы A–D по порядку вопросов) — ученику не отдаётся до сдачи
  answers     text[] not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (jsonb_array_length(questions) = cardinality(answers))
);

create index if not exists question_sets_owner_idx on public.question_sets (owner_id);

drop trigger if exists question_sets_touch on public.question_sets;
create trigger question_sets_touch before update on public.question_sets
  for each row execute function public.touch_updated_at();

-- Материал может ссылаться на сет (без внешнего ключа: материалы и сеты загружаются независимо).
alter table public.materials add column if not exists set_id uuid;

-- Задания: сет, выданный ученику. Ученик открывает его по секретному токену без входа.
create table if not exists public.assignments (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  set_id         uuid not null references public.question_sets (id) on delete cascade,
  token          text not null unique
                 default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  due_date       date,
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  submitted_at   timestamptz,
  -- сумма времени по вопросам (сек), которое насчитал браузер ученика
  duration_sec   integer,
  correct_count  integer,
  total_count    integer,
  -- [{n, answer, correct, is_correct, time_sec}]
  results        jsonb
);

create index if not exists assignments_owner_idx on public.assignments (owner_id);
create index if not exists assignments_student_idx on public.assignments (student_id);

alter table public.question_sets enable row level security;
alter table public.assignments   enable row level security;

revoke all on public.question_sets, public.assignments from anon;
grant select, insert, update, delete on public.question_sets, public.assignments to authenticated;

drop policy if exists "question_sets: own rows" on public.question_sets;
create policy "question_sets: own rows" on public.question_sets
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "assignments: own rows" on public.assignments;
create policy "assignments: own rows" on public.assignments
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
    and exists (select 1 from public.question_sets q where q.id = set_id and q.owner_id = (select auth.uid()))
  );

-- Функции для страницы ученика: доступны без входа, работают только по токену ----

-- Вопросы задания без ключа; после сдачи — ещё и результаты с правильными ответами.
create or replace function public.get_assignment(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  s public.question_sets;
  student_name text;
begin
  select * into a from public.assignments where token = p_token;
  if not found then
    return null;
  end if;
  select * into s from public.question_sets where id = a.set_id;
  select split_part(trim(name), ' ', 1) into student_name from public.students where id = a.student_id;

  return jsonb_build_object(
    'title', s.title,
    'student', student_name,
    'due_date', a.due_date,
    'questions', (
      select coalesce(jsonb_agg(q - 'difficulty' order by ord), '[]'::jsonb)
      from jsonb_array_elements(s.questions) with ordinality as t(q, ord)
    ),
    'started_at', a.started_at,
    'submitted_at', a.submitted_at,
    'duration_sec', a.duration_sec,
    'correct_count', a.correct_count,
    'total_count', a.total_count,
    'results', a.results
  );
end;
$$;

-- Отмечает начало решения (один раз).
create or replace function public.start_assignment(p_token text)
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.assignments
     set started_at = coalesce(started_at, now())
   where token = p_token and submitted_at is null
  returning started_at;
$$;

-- Принимает ответы и время по вопросам и проверяет их по ключу на сервере.
-- Повторная сдача не перезаписывает результат: возвращается уже сохранённый.
create or replace function public.submit_assignment(p_token text, p_answers text[], p_times integer[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  answer_key text[];
  total integer;
  ans text;
  t integer;
  ok boolean;
  correct integer := 0;
  spent integer := 0;
  res jsonb := '[]'::jsonb;
begin
  select * into a from public.assignments where token = p_token for update;
  if not found then
    raise exception 'assignment not found';
  end if;

  if a.submitted_at is null then
    select q.answers into answer_key from public.question_sets q where q.id = a.set_id;
    total := coalesce(cardinality(answer_key), 0);

    for i in 1..total loop
      ans := upper(nullif(trim(coalesce(p_answers[i], '')), ''));
      if ans is not null and ans not in ('A', 'B', 'C', 'D') then
        ans := null;
      end if;
      t := greatest(0, least(coalesce(p_times[i], 0), 86400));
      ok := coalesce(ans = answer_key[i], false);
      if ok then
        correct := correct + 1;
      end if;
      spent := spent + t;
      res := res || jsonb_build_array(jsonb_build_object(
        'n', i, 'answer', ans, 'correct', answer_key[i], 'is_correct', ok, 'time_sec', t
      ));
    end loop;

    update public.assignments
       set started_at    = coalesce(started_at, now()),
           submitted_at  = now(),
           duration_sec  = spent,
           correct_count = correct,
           total_count   = total,
           results       = res
     where id = a.id
    returning * into a;
  end if;

  return jsonb_build_object(
    'submitted_at', a.submitted_at,
    'duration_sec', a.duration_sec,
    'correct_count', a.correct_count,
    'total_count', a.total_count,
    'results', a.results
  );
end;
$$;

revoke all on function public.get_assignment(text) from public;
revoke all on function public.start_assignment(text) from public;
revoke all on function public.submit_assignment(text, text[], integer[]) from public;
grant execute on function public.get_assignment(text) to anon, authenticated;
grant execute on function public.start_assignment(text) to anon, authenticated;
grant execute on function public.submit_assignment(text, text[], integer[]) to anon, authenticated;

-- ============================================================================
-- Пробные тесты (формат Bluebook): модули с лимитом времени, объяснения, оценка балла
-- ----------------------------------------------------------------------------
-- Тест — это сет с kind = 'test'. Вопросы идут подряд по модулям (у вопроса есть поле module),
-- modules = [{title, count, minutes}]. Ключ (answers) и объяснения (explanations) ученику не отдаются
-- до сдачи. Ученик проходит модули по очереди: start_test_module → submit_test_module; вернуться в
-- закрытый модуль нельзя. Время модуля считает сервер (module_starts); если модуль сдан позже лимита
-- (+2 мин запаса), ответы принимаются, но модуль помечается late — репетитор это видит.
-- Этот блок ПЕРЕОПРЕДЕЛЯЕТ get_assignment и submit_assignment из блока выше (create or replace).
-- ============================================================================

alter table public.question_sets add column if not exists kind text not null default 'set';
alter table public.question_sets drop constraint if exists question_sets_kind_check;
alter table public.question_sets add constraint question_sets_kind_check check (kind in ('set', 'test'));
-- [{title, count, minutes}] — только у тестов
alter table public.question_sets add column if not exists modules jsonb;
-- объяснения к ответам по порядку вопросов ('' — нет объяснения) — ученику только после сдачи
alter table public.question_sets add column if not exists explanations text[];

-- начало каждого модуля по часам сервера
alter table public.assignments add column if not exists module_starts timestamptz[] not null default '{}';
-- закрытые модули: [{answers: [..], times: [..], submitted_at, elapsed_sec, late}]
alter table public.assignments add column if not exists module_answers jsonb not null default '[]'::jsonb;
-- оценка балла Reading & Writing 200–800 (грубая таблица перевода, не официальная шкала)
alter table public.assignments add column if not exists score_estimate smallint;

-- Грубый перевод сырого балла в шкалу 200–800 (по доле верных; кусочно-линейно, шаг 10).
create or replace function public.estimate_rw_score(p_correct integer, p_total integer)
returns smallint
language plpgsql
immutable
set search_path = ''
as $$
declare
  xs numeric[] := array[0, 0.10, 0.25, 0.40, 0.55, 0.70, 0.85, 0.95, 1.0];
  ys numeric[] := array[200, 240, 340, 440, 520, 600, 690, 760, 800];
  f numeric;
begin
  if p_total is null or p_total <= 0 then
    return null;
  end if;
  f := least(1, greatest(0, p_correct::numeric / p_total));
  for i in 2..cardinality(xs) loop
    if f <= xs[i] then
      return (round((ys[i - 1] + (ys[i] - ys[i - 1]) * (f - xs[i - 1]) / (xs[i] - xs[i - 1])) / 10) * 10)::smallint;
    end if;
  end loop;
  return 800;
end;
$$;

-- Вопросы задания без ключа (и без навыка/сложности); для теста — модули и время по серверу;
-- после сдачи — результаты, оценка балла и объяснения.
create or replace function public.get_assignment(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  s public.question_sets;
  student_name text;
begin
  select * into a from public.assignments where token = p_token;
  if not found then
    return null;
  end if;
  select * into s from public.question_sets where id = a.set_id;
  select split_part(trim(name), ' ', 1) into student_name from public.students where id = a.student_id;

  return jsonb_build_object(
    'title', s.title,
    'student', student_name,
    'due_date', a.due_date,
    'kind', s.kind,
    'modules', s.modules,
    'questions', (
      select coalesce(jsonb_agg(q - 'difficulty' - 'skill' order by ord), '[]'::jsonb)
      from jsonb_array_elements(s.questions) with ordinality as t(q, ord)
    ),
    'started_at', a.started_at,
    'submitted_at', a.submitted_at,
    'duration_sec', a.duration_sec,
    'correct_count', a.correct_count,
    'total_count', a.total_count,
    'results', a.results,
    'module_starts', to_jsonb(a.module_starts),
    'modules_done', jsonb_array_length(a.module_answers),
    'server_now', now(),
    'score_estimate', a.score_estimate,
    'explanations', case when a.submitted_at is not null then to_jsonb(s.explanations) end
  );
end;
$$;

-- Обычная сдача — только для сетов; тесты сдаются по модулям (submit_test_module).
create or replace function public.submit_assignment(p_token text, p_answers text[], p_times integer[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  answer_key text[];
  set_kind text;
  total integer;
  ans text;
  t integer;
  ok boolean;
  correct integer := 0;
  spent integer := 0;
  res jsonb := '[]'::jsonb;
begin
  select * into a from public.assignments where token = p_token for update;
  if not found then
    raise exception 'assignment not found';
  end if;

  if a.submitted_at is null then
    select q.answers, q.kind into answer_key, set_kind from public.question_sets q where q.id = a.set_id;
    if set_kind = 'test' then
      raise exception 'tests are submitted by module';
    end if;
    total := coalesce(cardinality(answer_key), 0);

    for i in 1..total loop
      ans := upper(nullif(trim(coalesce(p_answers[i], '')), ''));
      if ans is not null and ans not in ('A', 'B', 'C', 'D') then
        ans := null;
      end if;
      t := greatest(0, least(coalesce(p_times[i], 0), 86400));
      ok := coalesce(ans = answer_key[i], false);
      if ok then
        correct := correct + 1;
      end if;
      spent := spent + t;
      res := res || jsonb_build_array(jsonb_build_object(
        'n', i, 'answer', ans, 'correct', answer_key[i], 'is_correct', ok, 'time_sec', t
      ));
    end loop;

    update public.assignments
       set started_at    = coalesce(started_at, now()),
           submitted_at  = now(),
           duration_sec  = spent,
           correct_count = correct,
           total_count   = total,
           results       = res
     where id = a.id
    returning * into a;
  end if;

  return jsonb_build_object(
    'submitted_at', a.submitted_at,
    'duration_sec', a.duration_sec,
    'correct_count', a.correct_count,
    'total_count', a.total_count,
    'results', a.results
  );
end;
$$;

-- Открывает модуль p_module (с 1) теста: фиксирует время начала по серверу (один раз).
-- Открыть можно только следующий по порядку модуль.
create or replace function public.start_test_module(p_token text, p_module integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  s public.question_sets;
  done integer;
begin
  select * into a from public.assignments where token = p_token for update;
  if not found then
    raise exception 'assignment not found';
  end if;
  select * into s from public.question_sets where id = a.set_id;
  if s.kind <> 'test' then
    raise exception 'not a test';
  end if;

  if a.submitted_at is null then
    done := jsonb_array_length(a.module_answers);
    if p_module <> done + 1 or p_module > jsonb_array_length(s.modules) then
      raise exception 'module % is not available', p_module;
    end if;
    if coalesce(cardinality(a.module_starts), 0) < p_module then
      update public.assignments
         set module_starts = module_starts || now(),
             started_at    = coalesce(started_at, now())
       where id = a.id
      returning * into a;
    end if;
  end if;

  return jsonb_build_object(
    'module_starts', to_jsonb(a.module_starts),
    'modules_done', jsonb_array_length(a.module_answers),
    'server_now', now()
  );
end;
$$;

-- Закрывает модуль p_module: сохраняет ответы и время по вопросам модуля. Повторный вызов для уже
-- закрытого модуля ничего не меняет. После последнего модуля тест проверяется по ключу.
create or replace function public.submit_test_module(
  p_token text, p_module integer, p_answers text[], p_times integer[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  s public.question_sets;
  done integer;
  n_modules integer;
  cnt integer;
  lim integer;
  elapsed integer;
  ans_arr jsonb := '[]'::jsonb;
  time_arr jsonb := '[]'::jsonb;
  ans text;
  t integer;
  ok boolean;
  offs integer := 0;
  rec jsonb;
  correct integer := 0;
  spent integer := 0;
  res jsonb := '[]'::jsonb;
begin
  select * into a from public.assignments where token = p_token for update;
  if not found then
    raise exception 'assignment not found';
  end if;
  select * into s from public.question_sets where id = a.set_id;
  if s.kind <> 'test' then
    raise exception 'not a test';
  end if;
  n_modules := jsonb_array_length(s.modules);
  done := jsonb_array_length(a.module_answers);

  if a.submitted_at is null and p_module = done + 1 and p_module <= n_modules then
    if coalesce(cardinality(a.module_starts), 0) < p_module then
      raise exception 'module % was not started', p_module;
    end if;
    cnt := (s.modules -> (p_module - 1) ->> 'count')::integer;
    lim := (s.modules -> (p_module - 1) ->> 'minutes')::integer;
    elapsed := extract(epoch from now() - a.module_starts[p_module])::integer;

    for i in 1..cnt loop
      ans := upper(nullif(trim(coalesce(p_answers[i], '')), ''));
      if ans is not null and ans not in ('A', 'B', 'C', 'D') then
        ans := null;
      end if;
      t := greatest(0, least(coalesce(p_times[i], 0), 86400));
      ans_arr := ans_arr || jsonb_build_array(ans);
      time_arr := time_arr || jsonb_build_array(t);
    end loop;

    update public.assignments
       set module_answers = module_answers || jsonb_build_array(jsonb_build_object(
             'answers', ans_arr, 'times', time_arr, 'submitted_at', now(),
             'elapsed_sec', elapsed, 'late', elapsed > lim * 60 + 120
           ))
     where id = a.id
    returning * into a;
    done := done + 1;

    -- последний модуль: проверка всего теста
    if done = n_modules then
      for m in 1..n_modules loop
        rec := a.module_answers -> (m - 1);
        cnt := (s.modules -> (m - 1) ->> 'count')::integer;
        for i in 1..cnt loop
          ans := rec -> 'answers' ->> (i - 1);
          t := coalesce((rec -> 'times' ->> (i - 1))::integer, 0);
          ok := coalesce(ans = s.answers[offs + i], false);
          if ok then
            correct := correct + 1;
          end if;
          spent := spent + t;
          res := res || jsonb_build_array(jsonb_build_object(
            'n', offs + i, 'module', m, 'answer', ans, 'correct', s.answers[offs + i],
            'is_correct', ok, 'time_sec', t
          ));
        end loop;
        offs := offs + cnt;
      end loop;

      update public.assignments
         set submitted_at   = now(),
             duration_sec   = spent,
             correct_count  = correct,
             total_count    = offs,
             results        = res,
             score_estimate = public.estimate_rw_score(correct, offs)
       where id = a.id
      returning * into a;
    end if;
  end if;

  return jsonb_build_object(
    'modules_done', jsonb_array_length(a.module_answers),
    'submitted_at', a.submitted_at,
    'duration_sec', a.duration_sec,
    'correct_count', a.correct_count,
    'total_count', a.total_count,
    'results', a.results,
    'score_estimate', a.score_estimate,
    'explanations', case when a.submitted_at is not null then to_jsonb(s.explanations) end
  );
end;
$$;

revoke all on function public.estimate_rw_score(integer, integer) from public;
revoke all on function public.start_test_module(text, integer) from public;
revoke all on function public.submit_test_module(text, integer, text[], integer[]) from public;
grant execute on function public.start_test_module(text, integer) to anon, authenticated;
grant execute on function public.submit_test_module(text, integer, text[], integer[]) to anon, authenticated;

-- ============================================================================
-- Тренер словаря (Words in Context)
-- ----------------------------------------------------------------------------
-- vocab_words — словарь репетитора: слово, определение, перевод, контексты с пропуском.
-- vocab_enrollments — «подписка» ученика на тренер: постоянная ссылка #/vocab/<token> без входа.
-- vocab_progress — состояние слова у ученика: ступень (1–7) и дата следующего показа.
-- vocab_reviews — журнал ответов (для статистики репетитора и будущей настройки интервалов).
-- Ученик работает только через vocab_session / vocab_review по токену. Это тренировка, а не
-- контроль, поэтому слова отдаются вместе с ответами, а проверка идёт в браузере; расписание
-- повторений считает сервер.
-- Ступени: 1 — слово только что показано (упражнение в той же сессии); верный ответ поднимает
-- на ступень и откладывает показ на 1 / 3 / 7 / 16 / 35 / 70 дней (ступени 2–7); ошибка
-- опускает (до 1, а с 4-й и выше — на две ступени) и возвращает слово в текущую сессию.
-- ============================================================================

create table if not exists public.vocab_words (
  id           uuid primary key,
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  word         text not null,
  -- часть речи: noun / verb / adj / adv или пусто
  pos          text not null default '',
  -- простое определение на английском
  definition   text not null,
  -- перевод на русский (для первого знакомства)
  translation  text not null default '',
  connotation  text not null default ''
               check (connotation in ('', 'positive', 'negative', 'neutral')),
  -- [{text: 'предложение с ____', answer?: 'форма слова', distractors: ['a','b','c'], note?: 'почему'}]
  contexts     jsonb not null default '[]'::jsonb check (jsonb_typeof(contexts) = 'array'),
  -- слова, с которыми путают
  confusables  text[] not null default '{}',
  -- название колоды ('' — общая)
  deck         text not null default '',
  -- порядок введения новых слов (меньше — раньше)
  rank         integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists vocab_words_owner_idx on public.vocab_words (owner_id);

drop trigger if exists vocab_words_touch on public.vocab_words;
create trigger vocab_words_touch before update on public.vocab_words
  for each row execute function public.touch_updated_at();

create table if not exists public.vocab_enrollments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id   uuid not null unique references public.students (id) on delete cascade,
  token        text not null unique
               default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  new_per_day  integer not null default 10 check (new_per_day between 0 and 50),
  -- колоды ученика; пусто — все слова репетитора
  decks        text[] not null default '{}',
  created_at   timestamptz not null default now()
);

create index if not exists vocab_enrollments_owner_idx on public.vocab_enrollments (owner_id);

create table if not exists public.vocab_progress (
  student_id        uuid not null references public.students (id) on delete cascade,
  word_id           uuid not null references public.vocab_words (id) on delete cascade,
  owner_id          uuid not null references auth.users (id) on delete cascade,
  stage             smallint not null default 1 check (stage between 1 and 7),
  due_at            timestamptz not null default now(),
  reps              integer not null default 0,
  lapses            integer not null default 0,
  introduced_at     timestamptz not null default now(),
  last_reviewed_at  timestamptz,
  primary key (student_id, word_id)
);

create index if not exists vocab_progress_due_idx on public.vocab_progress (student_id, due_at);
create index if not exists vocab_progress_owner_idx on public.vocab_progress (owner_id);

create table if not exists public.vocab_reviews (
  id            bigint generated always as identity primary key,
  owner_id      uuid not null references auth.users (id) on delete cascade,
  student_id    uuid not null references public.students (id) on delete cascade,
  word_id       uuid not null references public.vocab_words (id) on delete cascade,
  -- intro — показ карточки нового слова; meaning / cloze / reverse / type — упражнения
  exercise      text not null,
  correct       boolean not null,
  -- время на ответ, мс
  ms            integer not null default 0,
  stage_before  smallint not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists vocab_reviews_student_idx on public.vocab_reviews (student_id, created_at);
create index if not exists vocab_reviews_owner_idx on public.vocab_reviews (owner_id);

alter table public.vocab_words       enable row level security;
alter table public.vocab_enrollments enable row level security;
alter table public.vocab_progress    enable row level security;
alter table public.vocab_reviews     enable row level security;

revoke all on public.vocab_words, public.vocab_enrollments, public.vocab_progress, public.vocab_reviews from anon;
grant select, insert, update, delete on public.vocab_words, public.vocab_enrollments to authenticated;
-- прогресс и журнал пишет только сервер (vocab_review); репетитор читает и может сбросить
revoke all on public.vocab_progress, public.vocab_reviews from authenticated;
grant select, delete on public.vocab_progress, public.vocab_reviews to authenticated;

drop policy if exists "vocab_words: own rows" on public.vocab_words;
create policy "vocab_words: own rows" on public.vocab_words
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "vocab_enrollments: own rows" on public.vocab_enrollments;
create policy "vocab_enrollments: own rows" on public.vocab_enrollments
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
  );

drop policy if exists "vocab_progress: own rows" on public.vocab_progress;
create policy "vocab_progress: own rows" on public.vocab_progress
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "vocab_reviews: own rows" on public.vocab_reviews;
create policy "vocab_reviews: own rows" on public.vocab_reviews
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Сессия ученика: слова к повторению, новые слова на сегодня и запас слов для неверных вариантов.
-- p_day_start — начало «сегодня» по часам ученика (для лимита новых слов и серии дней).
create or replace function public.vocab_session(p_token text, p_day_start timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.vocab_enrollments;
  v_day timestamptz;
  v_student text;
  v_introduced integer;
  v_new_left integer;
  v_total integer;
  v_started integer;
  v_known integer;
  v_today integer;
  v_streak integer;
  v_due jsonb;
  v_fresh jsonb;
  v_pool jsonb;
begin
  select * into e from public.vocab_enrollments where token = p_token;
  if not found then
    return null;
  end if;
  -- начало дня не раньше чем сутки назад и не в будущем
  v_day := least(now(), greatest(coalesce(p_day_start, now() - interval '24 hours'), now() - interval '24 hours'));
  select split_part(trim(name), ' ', 1) into v_student from public.students where id = e.student_id;

  select count(*) into v_introduced
    from public.vocab_progress p
   where p.student_id = e.student_id and p.introduced_at >= v_day;
  v_new_left := greatest(0, e.new_per_day - v_introduced);

  select coalesce(jsonb_agg(x.j order by x.due_at), '[]'::jsonb) into v_due
    from (
      select (to_jsonb(w) - 'owner_id' - 'created_at' - 'updated_at' - 'rank')
             || jsonb_build_object('stage', p.stage, 'reps', p.reps) as j,
             p.due_at
        from public.vocab_progress p
        join public.vocab_words w on w.id = p.word_id
       where p.student_id = e.student_id and p.due_at <= now()
       order by p.due_at
       limit 80
    ) x;

  select coalesce(jsonb_agg(x.j order by x.rank, x.word), '[]'::jsonb) into v_fresh
    from (
      select to_jsonb(w) - 'owner_id' - 'created_at' - 'updated_at' - 'rank' as j, w.rank, w.word
        from public.vocab_words w
       where w.owner_id = e.owner_id
         and (cardinality(e.decks) = 0 or w.deck = any (e.decks))
         and not exists (
           select 1 from public.vocab_progress p where p.student_id = e.student_id and p.word_id = w.id
         )
       order by w.rank, w.word
       limit v_new_left
    ) x;

  select coalesce(jsonb_agg(jsonb_build_object('word', x.word, 'pos', x.pos, 'definition', x.definition)), '[]'::jsonb)
    into v_pool
    from (
      select w.word, w.pos, w.definition
        from public.vocab_words w
       where w.owner_id = e.owner_id
       order by random()
       limit 40
    ) x;

  select count(*) into v_total
    from public.vocab_words w
   where w.owner_id = e.owner_id and (cardinality(e.decks) = 0 or w.deck = any (e.decks));
  select count(*), count(*) filter (where p.stage >= 5) into v_started, v_known
    from public.vocab_progress p where p.student_id = e.student_id;
  select count(*) into v_today
    from public.vocab_reviews r
   where r.student_id = e.student_id and r.created_at >= v_day and r.exercise <> 'intro';

  -- серия: сколько дней подряд (заканчивая сегодня или вчера) были ответы
  with days as (
    select distinct floor(extract(epoch from (r.created_at - v_day)) / 86400)::integer as d
      from public.vocab_reviews r
     where r.student_id = e.student_id and r.created_at > v_day - interval '200 days'
  ), runs as (
    select d, d + row_number() over (order by d desc) as grp from days
  )
  select count(*) into v_streak
    from runs
   where grp = (select grp from runs order by d desc limit 1)
     and (select max(d) from days) >= -1;

  return jsonb_build_object(
    'student', v_student,
    'new_per_day', e.new_per_day,
    'due', v_due,
    'fresh', v_fresh,
    'pool', v_pool,
    'stats', jsonb_build_object(
      'total', v_total, 'started', v_started, 'known', v_known,
      'reviews_today', v_today, 'streak', v_streak
    )
  );
end;
$$;

-- Ответ ученика на слово. Первый вызов для слова (или exercise = 'intro') заводит прогресс на
-- ступени 1; дальше верный ответ поднимает ступень и откладывает показ, ошибка — опускает.
create or replace function public.vocab_review(
  p_token text, p_word_id uuid, p_exercise text, p_correct boolean, p_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.vocab_enrollments;
  p public.vocab_progress;
  v_days integer[] := array[0, 1, 3, 7, 16, 35, 70];
  v_exercise text;
  v_before smallint;
  v_stage smallint;
  v_due timestamptz;
  v_new boolean := false;
begin
  select * into e from public.vocab_enrollments where token = p_token;
  if not found then
    raise exception 'enrollment not found';
  end if;
  if not exists (select 1 from public.vocab_words w where w.id = p_word_id and w.owner_id = e.owner_id) then
    raise exception 'word not found';
  end if;
  v_exercise := case when p_exercise in ('intro', 'meaning', 'cloze', 'reverse', 'type') then p_exercise else 'other' end;

  insert into public.vocab_progress (student_id, word_id, owner_id)
  values (e.student_id, p_word_id, e.owner_id)
  on conflict do nothing;
  v_new := found;
  select * into p from public.vocab_progress
   where student_id = e.student_id and word_id = p_word_id for update;

  if v_new or v_exercise = 'intro' then
    v_before := case when v_new then 0 else p.stage end;
    v_exercise := 'intro';
  else
    v_before := p.stage;
    if coalesce(p_correct, false) then
      v_stage := least(7, p.stage + 1);
      -- минус 6 часов: «через день» должно наступать и тогда, когда ученик зашёл чуть раньше, чем вчера
      v_due := now() + make_interval(days => v_days[v_stage]) - interval '6 hours';
    else
      v_stage := case when p.stage <= 3 then 1 else p.stage - 2 end;
      v_due := now();
    end if;
    update public.vocab_progress
       set stage = v_stage,
           due_at = v_due,
           reps = reps + 1,
           lapses = lapses + case when coalesce(p_correct, false) then 0 else 1 end,
           last_reviewed_at = now()
     where student_id = e.student_id and word_id = p_word_id
    returning * into p;
  end if;

  insert into public.vocab_reviews (owner_id, student_id, word_id, exercise, correct, ms, stage_before)
  values (e.owner_id, e.student_id, p_word_id, v_exercise, coalesce(p_correct, false),
          greatest(0, least(coalesce(p_ms, 0), 600000)), v_before);

  return jsonb_build_object('stage', p.stage, 'due_at', p.due_at);
end;
$$;

-- Статистика словаря ученика для репетитора (работает под RLS: видны только свои строки).
-- p_tz — часовой пояс репетитора (например 'Asia/Almaty') для разбивки ответов по дням.
create or replace function public.vocab_stats(p_student_id uuid, p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'words_total', (select count(*) from public.vocab_words),
    'started', (select count(*) from public.vocab_progress p where p.student_id = p_student_id),
    'known', (select count(*) from public.vocab_progress p where p.student_id = p_student_id and p.stage >= 5),
    'due', (select count(*) from public.vocab_progress p where p.student_id = p_student_id and p.due_at <= now()),
    'last_reviewed_at', (select max(r.created_at) from public.vocab_reviews r where r.student_id = p_student_id),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', t.d, 'reviews', t.n, 'correct', t.c, 'intro', t.i, 'ms', t.ms) order by t.d), '[]'::jsonb)
        from (
          select (r.created_at at time zone p_tz)::date as d,
                 count(*) filter (where r.exercise <> 'intro') as n,
                 count(*) filter (where r.exercise <> 'intro' and r.correct) as c,
                 count(*) filter (where r.exercise = 'intro') as i,
                 coalesce(sum(r.ms), 0) as ms
            from public.vocab_reviews r
           where r.student_id = p_student_id and r.created_at > now() - interval '15 days'
           group by 1
        ) t
    ),
    'hard', (
      select coalesce(jsonb_agg(jsonb_build_object('word', t.word, 'lapses', t.lapses, 'stage', t.stage)
               order by t.lapses desc, t.word), '[]'::jsonb)
        from (
          select w.word, p.lapses, p.stage
            from public.vocab_progress p
            join public.vocab_words w on w.id = p.word_id
           where p.student_id = p_student_id and p.lapses >= 2
           order by p.lapses desc, w.word
           limit 12
        ) t
    )
  );
$$;

revoke all on function public.vocab_session(text, timestamptz) from public;
revoke all on function public.vocab_review(text, uuid, text, boolean, integer) from public;
revoke all on function public.vocab_stats(uuid, text) from public;
grant execute on function public.vocab_session(text, timestamptz) to anon, authenticated;
grant execute on function public.vocab_review(text, uuid, text, boolean, integer) to anon, authenticated;
grant execute on function public.vocab_stats(uuid, text) to authenticated;

-- ============================================================================
-- Тренер словаря, этап 2: личная очередь слов, слова из ошибок, слово по клику в разборе
-- ----------------------------------------------------------------------------
-- vocab_words.forms — формы слова в нижнем регистре, по которым его узнают в вариантах ответа и
--   в тексте (corroborates, a modest, contingent on).
-- vocab_student_words — личная очередь ученика: эти слова тренер вводит раньше остальных.
--   Попадают сюда из ошибок в вопросах Words in Context (триггер на сдачу задания) и по клику
--   на слово в разборе задания (vocab_lookup).
-- vocab_requests — слова, которых нет в словаре: ученик кликнул и попросил добавить.
-- Этот блок ПЕРЕОПРЕДЕЛЯЕТ vocab_session и vocab_stats из блока выше (create or replace).
-- ============================================================================

alter table public.vocab_words add column if not exists forms text[] not null default '{}';

create table if not exists public.vocab_student_words (
  student_id  uuid not null references public.students (id) on delete cascade,
  word_id     uuid not null references public.vocab_words (id) on delete cascade,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- mistake — ошибка в вопросе Words in Context; tap — клик в разборе; tutor — добавил репетитор
  source      text not null default 'tutor' check (source in ('mistake', 'tap', 'tutor')),
  created_at  timestamptz not null default now(),
  primary key (student_id, word_id)
);

create index if not exists vocab_student_words_owner_idx on public.vocab_student_words (owner_id);

create table if not exists public.vocab_requests (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  student_id  uuid not null references public.students (id) on delete cascade,
  text        text not null,
  created_at  timestamptz not null default now(),
  unique (student_id, text)
);

create index if not exists vocab_requests_owner_idx on public.vocab_requests (owner_id);

alter table public.vocab_student_words enable row level security;
alter table public.vocab_requests      enable row level security;

revoke all on public.vocab_student_words, public.vocab_requests from anon;
revoke all on public.vocab_student_words, public.vocab_requests from authenticated;
grant select, insert, delete on public.vocab_student_words to authenticated;
grant select, delete on public.vocab_requests to authenticated;

drop policy if exists "vocab_student_words: own rows" on public.vocab_student_words;
create policy "vocab_student_words: own rows" on public.vocab_student_words
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
    and exists (select 1 from public.vocab_words w where w.id = word_id and w.owner_id = (select auth.uid()))
  );

drop policy if exists "vocab_requests: own rows" on public.vocab_requests;
create policy "vocab_requests: own rows" on public.vocab_requests
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Ставит в очередь ученика слова из вопросов Words in Context, где он ошибся или не ответил:
-- верный вариант и тот, что выбрал ученик (если они есть в словаре) — остальные два варианта он
-- отбросил сам. Уже изучаемые слова возвращает на повторение.
-- Вызывается триггером при сдаче задания; повторный вызов ничего не дублирует.
create or replace function public.vocab_queue_from_assignment(p_assignment uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  s public.question_sets;
  r jsonb;
  q jsonb;
  cands text[];
  ids uuid[];
  added integer := 0;
  n integer;
begin
  select * into a from public.assignments where id = p_assignment;
  if not found or a.results is null then
    return 0;
  end if;
  select * into s from public.question_sets where id = a.set_id;

  for r in select * from jsonb_array_elements(a.results) loop
    continue when coalesce((r ->> 'is_correct')::boolean, false);
    q := s.questions -> ((r ->> 'n')::integer - 1);
    continue when q is null;
    -- навык вопроса: свой (в тестах) или навык сета, если он целиком про Words in Context
    continue when coalesce(
      nullif(q ->> 'skill', ''),
      case when s.skills = array['words-in-context'] then 'words-in-context' end,
      ''
    ) <> 'words-in-context';

    select array_agg(lower(trim(regexp_replace(regexp_replace(c ->> 'html', '<[^>]*>', '', 'g'), '(&nbsp;|\s)+', ' ', 'g'))))
      into cands
      from jsonb_array_elements(q -> 'choices') c
     where c ->> 'letter' in (r ->> 'correct', coalesce(r ->> 'answer', ''));
    continue when cands is null;

    select array_agg(w.id) into ids
      from public.vocab_words w
     where w.owner_id = a.owner_id and (lower(w.word) = any (cands) or w.forms && cands);
    continue when ids is null;

    insert into public.vocab_student_words (student_id, word_id, owner_id, source)
    select a.student_id, x, a.owner_id, 'mistake' from unnest(ids) x
    on conflict do nothing;
    get diagnostics n = row_count;
    added := added + n;

    update public.vocab_progress
       set due_at = least(due_at, now())
     where student_id = a.student_id and word_id = any (ids);
  end loop;

  return added;
end;
$$;

-- Сбой в словаре не должен мешать сдаче задания — поэтому ошибки здесь гасятся.
create or replace function public.vocab_assignment_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.vocab_queue_from_assignment(new.id);
  exception when others then
    null;
  end;
  return null;
end;
$$;

drop trigger if exists assignments_vocab_queue on public.assignments;
create trigger assignments_vocab_queue
  after update of submitted_at on public.assignments
  for each row
  when (new.submitted_at is not null and old.submitted_at is null)
  execute function public.vocab_assignment_submitted();

-- Клик по слову в разборе сданного задания. p_candidates — слово и его возможные начальные формы
-- (в нижнем регистре). Если слово есть в словаре — возвращает карточку и (при p_add) ставит слово в
-- очередь ученика; если нет — при p_add записывает просьбу добавить слово (vocab_requests).
create or replace function public.vocab_lookup(p_token text, p_candidates text[], p_text text, p_add boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  w public.vocab_words;
  cands text[];
  v_text text;
  v_queued boolean;
  v_learning boolean;
  v_requested boolean := false;
begin
  select * into a from public.assignments where token = p_token;
  if not found then
    raise exception 'assignment not found';
  end if;
  if a.submitted_at is null then
    raise exception 'assignment is not submitted';
  end if;

  select array_agg(distinct lower(trim(c))) into cands
    from unnest(p_candidates[1:12]) c
   where length(trim(c)) between 2 and 40;
  if cands is null then
    return jsonb_build_object('found', false, 'requested', false);
  end if;

  select * into w
    from public.vocab_words x
   where x.owner_id = a.owner_id and (lower(x.word) = any (cands) or x.forms && cands)
   order by (lower(x.word) = lower(trim(p_candidates[1]))) desc
   limit 1;

  if found then
    if coalesce(p_add, false) then
      insert into public.vocab_student_words (student_id, word_id, owner_id, source)
      values (a.student_id, w.id, a.owner_id, 'tap')
      on conflict do nothing;
    end if;
    v_queued := exists (
      select 1 from public.vocab_student_words sw where sw.student_id = a.student_id and sw.word_id = w.id
    );
    v_learning := exists (
      select 1 from public.vocab_progress p where p.student_id = a.student_id and p.word_id = w.id
    );
    return jsonb_build_object(
      'found', true, 'word', w.word, 'pos', w.pos, 'definition', w.definition,
      'translation', w.translation, 'queued', v_queued, 'learning', v_learning
    );
  end if;

  v_text := lower(trim(coalesce(p_text, '')));
  if coalesce(p_add, false) and v_text ~ '^[a-z][a-z'' -]{1,39}$'
     and (select count(*) from public.vocab_requests r where r.student_id = a.student_id) < 200 then
    insert into public.vocab_requests (owner_id, student_id, text)
    values (a.owner_id, a.student_id, v_text)
    on conflict do nothing;
    v_requested := true;
  end if;
  return jsonb_build_object('found', false, 'requested', v_requested);
end;
$$;

-- Сессия ученика (этап 2): слова из личной очереди идут первыми и мимо фильтра колод;
-- glossary — значения слов-дистракторов для пояснений после ответа.
-- За 2 дня до экзамена (students.exam_date) и в день экзамена новые слова не вводятся — только повторение.
-- Число дней продублировано в EXAM_QUIET_DAYS (src/vocab.ts).
create or replace function public.vocab_session(p_token text, p_day_start timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.vocab_enrollments;
  v_day timestamptz;
  v_student text;
  v_exam date;
  v_local date;
  v_introduced integer;
  v_new_left integer;
  v_total integer;
  v_started integer;
  v_known integer;
  v_today integer;
  v_streak integer;
  v_due jsonb;
  v_fresh jsonb;
  v_pool jsonb;
  v_glossary jsonb;
begin
  select * into e from public.vocab_enrollments where token = p_token;
  if not found then
    return null;
  end if;
  -- начало дня не раньше чем сутки назад и не в будущем
  v_day := least(now(), greatest(coalesce(p_day_start, now() - interval '24 hours'), now() - interval '24 hours'));
  select split_part(trim(name), ' ', 1), exam_date into v_student, v_exam
    from public.students where id = e.student_id;

  select count(*) into v_introduced
    from public.vocab_progress p
   where p.student_id = e.student_id and p.introduced_at >= v_day;
  v_new_left := greatest(0, e.new_per_day - v_introduced);
  -- местная дата ученика: его полночь отстоит от полуночи UTC не больше чем на полсуток
  v_local := ((v_day + interval '11 hours') at time zone 'UTC')::date;
  if v_exam is not null and v_local between v_exam - 2 and v_exam then
    v_new_left := 0;
  end if;

  select coalesce(jsonb_agg(x.j order by x.due_at), '[]'::jsonb) into v_due
    from (
      select (to_jsonb(w) - 'owner_id' - 'created_at' - 'updated_at' - 'rank' - 'forms')
             || jsonb_build_object('stage', p.stage, 'reps', p.reps) as j,
             p.due_at
        from public.vocab_progress p
        join public.vocab_words w on w.id = p.word_id
       where p.student_id = e.student_id and p.due_at <= now()
       order by p.due_at
       limit 80
    ) x;

  select coalesce(jsonb_agg(x.j order by x.queued_at nulls last, x.rank, x.word), '[]'::jsonb) into v_fresh
    from (
      select to_jsonb(w) - 'owner_id' - 'created_at' - 'updated_at' - 'rank' - 'forms' as j,
             w.rank, w.word, sw.created_at as queued_at
        from public.vocab_words w
        left join public.vocab_student_words sw on sw.word_id = w.id and sw.student_id = e.student_id
       where w.owner_id = e.owner_id
         and (cardinality(e.decks) = 0 or w.deck = any (e.decks) or sw.word_id is not null)
         and not exists (
           select 1 from public.vocab_progress p where p.student_id = e.student_id and p.word_id = w.id
         )
       order by sw.created_at nulls last, w.rank, w.word
       limit v_new_left
    ) x;

  select coalesce(jsonb_agg(jsonb_build_object('word', x.word, 'pos', x.pos, 'definition', x.definition)), '[]'::jsonb)
    into v_pool
    from (
      select w.word, w.pos, w.definition
        from public.vocab_words w
       where w.owner_id = e.owner_id
       order by random()
       limit 40
    ) x;

  select coalesce(jsonb_object_agg(x.f, jsonb_build_object(
           'word', w.word, 'definition', w.definition, 'translation', w.translation)), '{}'::jsonb)
    into v_glossary
    from (
      select distinct lower(trim(d.value)) as f
        from jsonb_array_elements(v_due || v_fresh) sw,
             jsonb_array_elements(sw -> 'contexts') c,
             jsonb_array_elements_text(c -> 'distractors') d
    ) x
    join lateral (
      select w.word, w.definition, w.translation
        from public.vocab_words w
       where w.owner_id = e.owner_id and (lower(w.word) = x.f or x.f = any (w.forms))
       limit 1
    ) w on true;

  select count(*) into v_total
    from public.vocab_words w
   where w.owner_id = e.owner_id and (cardinality(e.decks) = 0 or w.deck = any (e.decks));
  select count(*), count(*) filter (where p.stage >= 5) into v_started, v_known
    from public.vocab_progress p where p.student_id = e.student_id;
  select count(*) into v_today
    from public.vocab_reviews r
   where r.student_id = e.student_id and r.created_at >= v_day and r.exercise <> 'intro';

  -- серия: сколько дней подряд (заканчивая сегодня или вчера) были ответы
  with days as (
    select distinct floor(extract(epoch from (r.created_at - v_day)) / 86400)::integer as d
      from public.vocab_reviews r
     where r.student_id = e.student_id and r.created_at > v_day - interval '200 days'
  ), runs as (
    select d, d + row_number() over (order by d desc) as grp from days
  )
  select count(*) into v_streak
    from runs
   where grp = (select grp from runs order by d desc limit 1)
     and (select max(d) from days) >= -1;

  return jsonb_build_object(
    'student', v_student,
    'new_per_day', e.new_per_day,
    'due', v_due,
    'fresh', v_fresh,
    'pool', v_pool,
    'glossary', v_glossary,
    'stats', jsonb_build_object(
      'total', v_total, 'started', v_started, 'known', v_known,
      'reviews_today', v_today, 'streak', v_streak
    )
  );
end;
$$;

-- Статистика для репетитора (этап 2): плюс очередь ученика и просьбы добавить слова.
create or replace function public.vocab_stats(p_student_id uuid, p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'words_total', (select count(*) from public.vocab_words),
    'started', (select count(*) from public.vocab_progress p where p.student_id = p_student_id),
    'known', (select count(*) from public.vocab_progress p where p.student_id = p_student_id and p.stage >= 5),
    'due', (select count(*) from public.vocab_progress p where p.student_id = p_student_id and p.due_at <= now()),
    'last_reviewed_at', (select max(r.created_at) from public.vocab_reviews r where r.student_id = p_student_id),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', t.d, 'reviews', t.n, 'correct', t.c, 'intro', t.i, 'ms', t.ms) order by t.d), '[]'::jsonb)
        from (
          select (r.created_at at time zone p_tz)::date as d,
                 count(*) filter (where r.exercise <> 'intro') as n,
                 count(*) filter (where r.exercise <> 'intro' and r.correct) as c,
                 count(*) filter (where r.exercise = 'intro') as i,
                 coalesce(sum(r.ms), 0) as ms
            from public.vocab_reviews r
           where r.student_id = p_student_id and r.created_at > now() - interval '15 days'
           group by 1
        ) t
    ),
    'hard', (
      select coalesce(jsonb_agg(jsonb_build_object('word', t.word, 'lapses', t.lapses, 'stage', t.stage)
               order by t.lapses desc, t.word), '[]'::jsonb)
        from (
          select w.word, p.lapses, p.stage
            from public.vocab_progress p
            join public.vocab_words w on w.id = p.word_id
           where p.student_id = p_student_id and p.lapses >= 2
           order by p.lapses desc, w.word
           limit 12
        ) t
    ),
    -- очередь: слова из ошибок и кликов, которые тренер ещё не ввёл
    'queued', (
      select coalesce(jsonb_agg(jsonb_build_object('word', t.word, 'source', t.source) order by t.created_at), '[]'::jsonb)
        from (
          select w.word, sw.source, sw.created_at
            from public.vocab_student_words sw
            join public.vocab_words w on w.id = sw.word_id
           where sw.student_id = p_student_id
             and not exists (
               select 1 from public.vocab_progress p where p.student_id = sw.student_id and p.word_id = sw.word_id
             )
           order by sw.created_at
           limit 60
        ) t
    ),
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text) order by r.created_at), '[]'::jsonb)
        from public.vocab_requests r
       where r.student_id = p_student_id
    )
  );
$$;

revoke all on function public.vocab_queue_from_assignment(uuid) from public, anon, authenticated;
revoke all on function public.vocab_assignment_submitted() from public, anon, authenticated;
revoke all on function public.vocab_lookup(text, text[], text, boolean) from public;
grant execute on function public.vocab_lookup(text, text[], text, boolean) to anon, authenticated;

-- Очередь из ошибок пересобирается по сданным заданиям: ещё не начатые слова из ошибок убираются и
-- ставятся заново по текущему правилу (повторный запуск даёт тот же результат).
delete from public.vocab_student_words sw
 where sw.source = 'mistake'
   and not exists (
     select 1 from public.vocab_progress p where p.student_id = sw.student_id and p.word_id = sw.word_id
   );
select public.vocab_queue_from_assignment(a.id) from public.assignments a where a.submitted_at is not null;

-- ============================================================================
-- Тренер словаря, этап 3: упражнение «впиши слово» и сводка по ученикам
-- ----------------------------------------------------------------------------
-- Упражнение type (с 5-й ступени ученик вписывает слово сам) учтено в vocab_review в блоке выше.
-- Редактор словаря в CRM работает с таблицей vocab_words напрямую (RLS «только свои строки»).
-- ============================================================================

-- Сводка тренера по всем ученикам репетитора для страницы «Обзор» (работает под RLS).
create or replace function public.vocab_overview(p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'student_id', e.student_id,
    'last_reviewed_at', (select max(r.created_at) from public.vocab_reviews r where r.student_id = e.student_id),
    -- дней с тренировкой за последние 7 (включая сегодня)
    'active_days', (
      select count(distinct (r.created_at at time zone p_tz)::date)
        from public.vocab_reviews r
       where r.student_id = e.student_id
         and (r.created_at at time zone p_tz)::date > (now() at time zone p_tz)::date - 7
    ),
    'started', (select count(*) from public.vocab_progress p where p.student_id = e.student_id),
    'known', (select count(*) from public.vocab_progress p where p.student_id = e.student_id and p.stage >= 5),
    'due', (select count(*) from public.vocab_progress p where p.student_id = e.student_id and p.due_at <= now()),
    'queued', (
      select count(*)
        from public.vocab_student_words sw
       where sw.student_id = e.student_id
         and not exists (
           select 1 from public.vocab_progress p where p.student_id = sw.student_id and p.word_id = sw.word_id
         )
    )
  )), '[]'::jsonb)
  from public.vocab_enrollments e;
$$;

revoke all on function public.vocab_overview(text) from public, anon;
grant execute on function public.vocab_overview(text) to authenticated;

-- ============================================================================
-- Конструктор уроков (раздел убран из CRM 21.11.2026; колонки и таблица остаются — в них лежат старые данные)
-- ----------------------------------------------------------------------------
-- Урок собирается из блоков: тема, цели, «хороший результат», теория, практика (сеты на уроке),
-- ДЗ (сеты → задания ученика) и итог. Всё содержание лежит в lessons.plan (jsonb, см. LessonPlan
-- в src/types.ts). Свои заготовки уроков — lesson_templates; готовые заготовки лежат в коде.
-- Блок стоит перед «Кабинетом ученика»: student_home читает lessons.plan.
-- ============================================================================

alter table public.lessons add column if not exists plan jsonb;

-- Задание, выданное из урока как ДЗ. Без внешнего ключа: урок сохраняется очередью запросов и может
-- попасть в базу чуть позже задания.
alter table public.assignments add column if not exists lesson_id uuid;
create index if not exists assignments_lesson_idx on public.assignments (lesson_id);

create table if not exists public.lesson_templates (
  id            uuid primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  skills        text[] not null default '{}',
  duration_min  integer not null default 60 check (duration_min >= 0),
  homework      text not null default '',
  plan          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists lesson_templates_owner_idx on public.lesson_templates (owner_id);

drop trigger if exists lesson_templates_touch on public.lesson_templates;
create trigger lesson_templates_touch before update on public.lesson_templates
  for each row execute function public.touch_updated_at();

alter table public.lesson_templates enable row level security;
revoke all on public.lesson_templates from anon;
grant select, insert, update, delete on public.lesson_templates to authenticated;

drop policy if exists "lesson_templates: own rows" on public.lesson_templates;
create policy "lesson_templates: own rows" on public.lesson_templates
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ============================================================================
-- Тренер грамматики (Boundaries; с 18.12.2026 — и Transitions)
-- ----------------------------------------------------------------------------
-- Единица тренировки — ПРАВИЛО (а не отдельный вопрос): карточка с объяснением, примерами и
-- ловушками плюс набор своих упражнений (items) в формате SAT: предложение с пропуском и 4 варианта.
-- grammar_rules — правила репетитора: skill ('boundaries', позже 'form-structure-sense',
--   'transitions'), теория, примеры, упражнения (jsonb). Тексты упражнений — свои, не из банка.
-- grammar_enrollments — «подписка» ученика: постоянная ссылка #/grammar/<token> без входа.
-- grammar_progress — состояние правила у ученика: ступень (1–7) и дата следующего показа.
-- grammar_reviews — журнал ответов: какое упражнение, верно ли, в какую ловушку попал (trap),
--   верно ли определил структуру («что слева и справа от пропуска»).
-- Ученик работает только через grammar_session / grammar_review по токену. Это тренировка, а не
-- контроль: упражнения уходят вместе с ответами, проверка в браузере, расписание считает сервер.
-- Ступени и интервалы — как у словаря (1 / 3 / 7 / 16 / 35 / 70 дней; ошибка — до 1, с 4-й — на две
-- ступени вниз). Правило продублировано в nextStage (src/grammar.ts) и grammar_review.
-- За 2 дня до экзамена и в день экзамена новые правила не вводятся (EXAM_QUIET_DAYS, src/vocab.ts).
-- Transitions — те же таблицы: правило = группа связок (следствие, «вопреки», пример…), шаг 1 «как на
-- экзамене» — «что делает текст после пропуска» (связи вариантов, src/transitions.ts); упражнения на
-- слова-связки пишутся в журнал как warmup с item_id 'w:…'. grammar_enrollments.skills выбирает
-- навыки ученика (пусто — все); новые правила разных навыков вводятся по очереди.
-- ============================================================================

create table if not exists public.grammar_rules (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- навык цифрового SAT: 'boundaries' / 'form-structure-sense' / 'transitions'
  skill       text not null default 'boundaries',
  -- название правила по-русски
  title       text not null,
  -- одна строка: суть правила
  summary     text not null default '',
  -- объяснение (абзацы через пустую строку)
  body        text not null default '',
  -- [{text: 'предложение', ok: true|false, note?: 'почему'}]
  examples    jsonb not null default '[]'::jsonb check (jsonb_typeof(examples) = 'array'),
  -- быстрая проверка («закрой правую часть рукой…»)
  tip         text not null default '',
  -- [{id, text: 'с ____', options: [{text, why, trap?}], answer: 0..3, structure?, level: 1..3, note?}]
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  -- порядок введения (меньше — раньше)
  rank        integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists grammar_rules_owner_idx on public.grammar_rules (owner_id);

drop trigger if exists grammar_rules_touch on public.grammar_rules;
create trigger grammar_rules_touch before update on public.grammar_rules
  for each row execute function public.touch_updated_at();

create table if not exists public.grammar_enrollments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id   uuid not null unique references public.students (id) on delete cascade,
  token        text not null unique
               default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- новых правил в день
  new_per_day  integer not null default 2 check (new_per_day between 0 and 10),
  -- навыки ученика; пусто — все правила репетитора
  skills       text[] not null default '{}',
  created_at   timestamptz not null default now()
);

create index if not exists grammar_enrollments_owner_idx on public.grammar_enrollments (owner_id);

create table if not exists public.grammar_progress (
  student_id        uuid not null references public.students (id) on delete cascade,
  rule_id           uuid not null references public.grammar_rules (id) on delete cascade,
  owner_id          uuid not null references auth.users (id) on delete cascade,
  stage             smallint not null default 1 check (stage between 1 and 7),
  due_at            timestamptz not null default now(),
  reps              integer not null default 0,
  lapses            integer not null default 0,
  introduced_at     timestamptz not null default now(),
  last_reviewed_at  timestamptz,
  primary key (student_id, rule_id)
);

create index if not exists grammar_progress_due_idx on public.grammar_progress (student_id, due_at);
create index if not exists grammar_progress_owner_idx on public.grammar_progress (owner_id);

create table if not exists public.grammar_reviews (
  id            bigint generated always as identity primary key,
  owner_id      uuid not null references auth.users (id) on delete cascade,
  student_id    uuid not null references public.students (id) on delete cascade,
  rule_id       uuid not null references public.grammar_rules (id) on delete cascade,
  -- id упражнения внутри правила ('' — карточка правила)
  item_id       text not null default '',
  -- intro — карточка правила; warmup — разминка после карточки (ступень не меняет);
  -- cued — упражнение с подписанным правилом; sat — без подсказки, как на экзамене
  exercise      text not null,
  correct       boolean not null,
  -- метка ловушки выбранного неверного варианта (comma-splice, fragment, …)
  trap          text,
  -- шаг «что слева и справа от пропуска»: null — шага не было
  structure_ok  boolean,
  ms            integer not null default 0,
  stage_before  smallint not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists grammar_reviews_student_idx on public.grammar_reviews (student_id, created_at);
create index if not exists grammar_reviews_owner_idx on public.grammar_reviews (owner_id);

alter table public.grammar_rules       enable row level security;
alter table public.grammar_enrollments enable row level security;
alter table public.grammar_progress    enable row level security;
alter table public.grammar_reviews     enable row level security;

revoke all on public.grammar_rules, public.grammar_enrollments, public.grammar_progress, public.grammar_reviews from anon;
grant select, insert, update, delete on public.grammar_rules, public.grammar_enrollments to authenticated;
-- прогресс и журнал пишет только сервер (grammar_review); репетитор читает и может сбросить
revoke all on public.grammar_progress, public.grammar_reviews from authenticated;
grant select, delete on public.grammar_progress, public.grammar_reviews to authenticated;

drop policy if exists "grammar_rules: own rows" on public.grammar_rules;
create policy "grammar_rules: own rows" on public.grammar_rules
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "grammar_enrollments: own rows" on public.grammar_enrollments;
create policy "grammar_enrollments: own rows" on public.grammar_enrollments
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
  );

drop policy if exists "grammar_progress: own rows" on public.grammar_progress;
create policy "grammar_progress: own rows" on public.grammar_progress
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "grammar_reviews: own rows" on public.grammar_reviews;
create policy "grammar_reviews: own rows" on public.grammar_reviews
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Сессия ученика: правила к повторению (с последними показанными упражнениями, чтобы не повторяться)
-- и новые правила на сегодня. p_day_start — начало «сегодня» по часам ученика.
create or replace function public.grammar_session(p_token text, p_day_start timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.grammar_enrollments;
  v_day timestamptz;
  v_student text;
  v_exam date;
  v_local date;
  v_introduced integer;
  v_new_left integer;
  v_total integer;
  v_started integer;
  v_known integer;
  v_today integer;
  v_streak integer;
  v_due jsonb;
  v_fresh jsonb;
begin
  select * into e from public.grammar_enrollments where token = p_token;
  if not found then
    return null;
  end if;
  v_day := least(now(), greatest(coalesce(p_day_start, now() - interval '24 hours'), now() - interval '24 hours'));
  select split_part(trim(name), ' ', 1), exam_date into v_student, v_exam
    from public.students where id = e.student_id;

  select count(*) into v_introduced
    from public.grammar_progress p
   where p.student_id = e.student_id and p.introduced_at >= v_day;
  v_new_left := greatest(0, e.new_per_day - v_introduced);
  -- местная дата ученика; перед экзаменом — только повторение (как в vocab_session)
  v_local := ((v_day + interval '11 hours') at time zone 'UTC')::date;
  if v_exam is not null and v_local between v_exam - 2 and v_exam then
    v_new_left := 0;
  end if;

  select coalesce(jsonb_agg(x.j order by x.due_at), '[]'::jsonb) into v_due
    from (
      select (to_jsonb(r) - 'owner_id' - 'created_at' - 'updated_at')
             || jsonb_build_object(
                  'stage', p.stage, 'reps', p.reps,
                  -- последние показанные упражнения правила, свежие первыми
                  'recent', (
                    select coalesce(jsonb_agg(t.item_id order by t.at desc), '[]'::jsonb)
                      from (
                        select gr.item_id, max(gr.created_at) as at
                          from public.grammar_reviews gr
                         where gr.student_id = e.student_id and gr.rule_id = r.id and gr.item_id <> ''
                         group by gr.item_id
                         order by 2 desc
                         limit 40
                      ) t
                  )
                ) as j,
             p.due_at
        from public.grammar_progress p
        join public.grammar_rules r on r.id = p.rule_id
       where p.student_id = e.student_id and p.due_at <= now()
         and (cardinality(e.skills) = 0 or r.skill = any (e.skills))
       order by p.due_at
       limit 40
    ) x;

  -- новые правила: по порядку внутри навыка, навыки по очереди (Boundaries, Transitions, Boundaries…)
  select coalesce(jsonb_agg(x.j order by x.k, x.skill), '[]'::jsonb) into v_fresh
    from (
      select y.j, y.k, y.skill
        from (
          select to_jsonb(r) - 'owner_id' - 'created_at' - 'updated_at' as j, r.skill,
                 row_number() over (partition by r.skill order by r.rank, r.title) as k
            from public.grammar_rules r
           where r.owner_id = e.owner_id
             and (cardinality(e.skills) = 0 or r.skill = any (e.skills))
             and not exists (
               select 1 from public.grammar_progress p where p.student_id = e.student_id and p.rule_id = r.id
             )
        ) y
       order by y.k, y.skill
       limit v_new_left
    ) x;

  select count(*) into v_total
    from public.grammar_rules r
   where r.owner_id = e.owner_id and (cardinality(e.skills) = 0 or r.skill = any (e.skills));
  select count(*), count(*) filter (where p.stage >= 5) into v_started, v_known
    from public.grammar_progress p
    join public.grammar_rules r on r.id = p.rule_id
   where p.student_id = e.student_id and (cardinality(e.skills) = 0 or r.skill = any (e.skills));
  select count(*) into v_today
    from public.grammar_reviews r
   where r.student_id = e.student_id and r.created_at >= v_day and r.exercise <> 'intro';

  -- серия: сколько дней подряд (заканчивая сегодня или вчера) были ответы
  with days as (
    select distinct floor(extract(epoch from (r.created_at - v_day)) / 86400)::integer as d
      from public.grammar_reviews r
     where r.student_id = e.student_id and r.created_at > v_day - interval '200 days'
  ), runs as (
    select d, d + row_number() over (order by d desc) as grp from days
  )
  select count(*) into v_streak
    from runs
   where grp = (select grp from runs order by d desc limit 1)
     and (select max(d) from days) >= -1;

  return jsonb_build_object(
    'student', v_student,
    'new_per_day', e.new_per_day,
    'due', v_due,
    'fresh', v_fresh,
    'stats', jsonb_build_object(
      'total', v_total, 'started', v_started, 'known', v_known,
      'reviews_today', v_today, 'streak', v_streak
    )
  );
end;
$$;

-- Ответ ученика. Первый вызов для правила (или exercise = 'intro') заводит прогресс на ступени 1;
-- дальше верный ответ поднимает ступень и откладывает показ, ошибка — опускает и ставит на сейчас.
create or replace function public.grammar_review(
  p_token text, p_rule_id uuid, p_item_id text, p_exercise text, p_correct boolean,
  p_trap text, p_structure_ok boolean, p_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.grammar_enrollments;
  p public.grammar_progress;
  v_days integer[] := array[0, 1, 3, 7, 16, 35, 70];
  v_exercise text;
  v_before smallint;
  v_stage smallint;
  v_due timestamptz;
  v_new boolean := false;
begin
  select * into e from public.grammar_enrollments where token = p_token;
  if not found then
    raise exception 'enrollment not found';
  end if;
  if not exists (select 1 from public.grammar_rules r where r.id = p_rule_id and r.owner_id = e.owner_id) then
    raise exception 'rule not found';
  end if;
  v_exercise := case when p_exercise in ('intro', 'warmup', 'cued', 'sat') then p_exercise else 'other' end;

  insert into public.grammar_progress (student_id, rule_id, owner_id)
  values (e.student_id, p_rule_id, e.owner_id)
  on conflict do nothing;
  v_new := found;
  select * into p from public.grammar_progress
   where student_id = e.student_id and rule_id = p_rule_id for update;

  if v_new or v_exercise = 'intro' then
    v_before := case when v_new then 0 else p.stage end;
    v_exercise := 'intro';
  elsif v_exercise = 'warmup' then
    -- разминка сразу после карточки правила: ответ пишется в журнал, ступень не меняется
    v_before := p.stage;
  else
    v_before := p.stage;
    if coalesce(p_correct, false) then
      v_stage := least(7, p.stage + 1);
      v_due := now() + make_interval(days => v_days[v_stage]) - interval '6 hours';
    else
      v_stage := case when p.stage <= 3 then 1 else p.stage - 2 end;
      v_due := now();
    end if;
    update public.grammar_progress
       set stage = v_stage,
           due_at = v_due,
           reps = reps + 1,
           lapses = lapses + case when coalesce(p_correct, false) then 0 else 1 end,
           last_reviewed_at = now()
     where student_id = e.student_id and rule_id = p_rule_id
    returning * into p;
  end if;

  insert into public.grammar_reviews (
    owner_id, student_id, rule_id, item_id, exercise, correct, trap, structure_ok, ms, stage_before
  )
  values (
    e.owner_id, e.student_id, p_rule_id, left(coalesce(p_item_id, ''), 40), v_exercise,
    v_exercise = 'intro' or coalesce(p_correct, false),
    case when v_exercise = 'intro' or coalesce(p_correct, false) then null else nullif(left(trim(p_trap), 40), '') end,
    case when v_exercise = 'intro' then null else p_structure_ok end,
    greatest(0, least(coalesce(p_ms, 0), 600000)), v_before
  );

  return jsonb_build_object('stage', p.stage, 'due_at', p.due_at);
end;
$$;

-- Статистика грамматики ученика для репетитора (под RLS: видны только свои строки).
create or replace function public.grammar_stats(p_student_id uuid, p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'rules_total', (select count(*) from public.grammar_rules),
    'started', (select count(*) from public.grammar_progress p where p.student_id = p_student_id),
    'known', (select count(*) from public.grammar_progress p where p.student_id = p_student_id and p.stage >= 5),
    'due', (select count(*) from public.grammar_progress p where p.student_id = p_student_id and p.due_at <= now()),
    'last_reviewed_at', (select max(r.created_at) from public.grammar_reviews r where r.student_id = p_student_id),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', t.d, 'reviews', t.n, 'correct', t.c, 'intro', t.i, 'ms', t.ms) order by t.d), '[]'::jsonb)
        from (
          select (r.created_at at time zone p_tz)::date as d,
                 count(*) filter (where r.exercise <> 'intro') as n,
                 count(*) filter (where r.exercise <> 'intro' and r.correct) as c,
                 count(*) filter (where r.exercise = 'intro') as i,
                 coalesce(sum(r.ms), 0) as ms
            from public.grammar_reviews r
           where r.student_id = p_student_id and r.created_at > now() - interval '15 days'
           group by 1
        ) t
    ),
    -- все правила по порядку: начатые — со ступенью и датой показа
    'rules', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'skill', r.skill, 'title', r.title,
               'stage', p.stage, 'due_at', p.due_at, 'lapses', p.lapses, 'reps', p.reps)
               order by r.skill, r.rank, r.title), '[]'::jsonb)
        from public.grammar_rules r
        left join public.grammar_progress p on p.rule_id = r.id and p.student_id = p_student_id
    ),
    -- ловушки, в которые ученик попадал за 30 дней
    'traps', (
      select coalesce(jsonb_agg(jsonb_build_object('trap', t.trap, 'n', t.n) order by t.n desc, t.trap), '[]'::jsonb)
        from (
          select r.trap, count(*) as n
            from public.grammar_reviews r
           where r.student_id = p_student_id and r.trap is not null and r.created_at > now() - interval '30 days'
           group by r.trap
        ) t
    ),
    -- шаг 1 «как на экзамене» (Boundaries — «что слева и справа», Transitions — «какая связь»):
    -- сколько раз был и сколько раз верно (30 дней)
    'structure', (
      select jsonb_build_object('total', count(*), 'correct', count(*) filter (where r.structure_ok))
        from public.grammar_reviews r
       where r.student_id = p_student_id and r.structure_ok is not null and r.created_at > now() - interval '30 days'
    ),
    'steps', (
      select coalesce(jsonb_agg(jsonb_build_object('skill', t.skill, 'total', t.n, 'correct', t.c) order by t.skill), '[]'::jsonb)
        from (
          select g.skill, count(*) as n, count(*) filter (where r.structure_ok) as c
            from public.grammar_reviews r
            join public.grammar_rules g on g.id = r.rule_id
           where r.student_id = p_student_id and r.structure_ok is not null and r.created_at > now() - interval '30 days'
           group by g.skill
        ) t
    )
  );
$$;

revoke all on function public.grammar_session(text, timestamptz) from public;
revoke all on function public.grammar_review(text, uuid, text, text, boolean, text, boolean, integer) from public;
revoke all on function public.grammar_stats(uuid, text) from public;
grant execute on function public.grammar_session(text, timestamptz) to anon, authenticated;
grant execute on function public.grammar_review(text, uuid, text, text, boolean, text, boolean, integer) to anon, authenticated;
grant execute on function public.grammar_stats(uuid, text) to authenticated;

-- ============================================================================
-- Кабинет ученика
-- ----------------------------------------------------------------------------
-- Постоянная ссылка #/me/<token> без входа: ученик видит свои задания (и переходит к ним), последний
-- урок с ДЗ, баллы пробных тестов, пройденные темы и состояние тренера слов. Кабинет только читает:
-- всё собирает одна функция student_home. Оплата, заметки репетитора и контакты ученику не отдаются.
-- ============================================================================

create table if not exists public.student_portals (
  student_id  uuid primary key references public.students (id) on delete cascade,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token       text not null unique
              default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now()
);

create index if not exists student_portals_owner_idx on public.student_portals (owner_id);

alter table public.student_portals enable row level security;
revoke all on public.student_portals from anon;
-- ссылку нельзя править: чтобы сменить её, кабинет закрывают и открывают заново
revoke all on public.student_portals from authenticated;
grant select, insert, delete on public.student_portals to authenticated;

drop policy if exists "student_portals: own rows" on public.student_portals;
create policy "student_portals: own rows" on public.student_portals
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
  );

-- Всё содержимое кабинета одним ответом. p_day_start — начало «сегодня» по часам ученика
-- (чтобы понять, занимался ли он сегодня словами).
create or replace function public.student_home(p_token text, p_day_start timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.student_portals;
  s public.students;
  e public.vocab_enrollments;
  v_day timestamptz;
  v_vocab jsonb;
  v_grammar jsonb;
  v_grammar_token text;
  v_grammar_skills text[];
begin
  select * into p from public.student_portals where token = p_token;
  if not found then
    return null;
  end if;
  select * into s from public.students where id = p.student_id;
  v_day := least(now(), greatest(coalesce(p_day_start, now() - interval '24 hours'), now() - interval '24 hours'));

  select * into e from public.vocab_enrollments where student_id = s.id;
  if found then
    v_vocab := jsonb_build_object(
      'token', e.token,
      'due', (select count(*) from public.vocab_progress vp where vp.student_id = s.id and vp.due_at <= now()),
      'started', (select count(*) from public.vocab_progress vp where vp.student_id = s.id),
      'known', (select count(*) from public.vocab_progress vp where vp.student_id = s.id and vp.stage >= 5),
      'reviews_today', (
        select count(*) from public.vocab_reviews r
         where r.student_id = s.id and r.created_at >= v_day and r.exercise <> 'intro'
      )
    );
  end if;

  -- тренер грамматики (блок «Тренер грамматики» выше)
  -- счётчики — только по навыкам ученика (grammar_enrollments.skills; пусто — все)
  select g.token, g.skills into v_grammar_token, v_grammar_skills
    from public.grammar_enrollments g where g.student_id = s.id;
  if v_grammar_token is not null then
    v_grammar := jsonb_build_object(
      'token', v_grammar_token,
      'due', (select count(*) from public.grammar_progress gp join public.grammar_rules gr on gr.id = gp.rule_id
               where gp.student_id = s.id and gp.due_at <= now()
                 and (cardinality(v_grammar_skills) = 0 or gr.skill = any (v_grammar_skills))),
      'started', (select count(*) from public.grammar_progress gp join public.grammar_rules gr on gr.id = gp.rule_id
                   where gp.student_id = s.id
                     and (cardinality(v_grammar_skills) = 0 or gr.skill = any (v_grammar_skills))),
      'known', (select count(*) from public.grammar_progress gp join public.grammar_rules gr on gr.id = gp.rule_id
                 where gp.student_id = s.id and gp.stage >= 5
                   and (cardinality(v_grammar_skills) = 0 or gr.skill = any (v_grammar_skills))),
      'total', (select count(*) from public.grammar_rules gr
                 where gr.owner_id = s.owner_id
                   and (cardinality(v_grammar_skills) = 0 or gr.skill = any (v_grammar_skills))),
      'reviews_today', (
        select count(*) from public.grammar_reviews r
         where r.student_id = s.id and r.created_at >= v_day and r.exercise <> 'intro'
      )
    );
  end if;

  return jsonb_build_object(
    'student', split_part(trim(s.name), ' ', 1),
    'exam_date', s.exam_date,
    'baseline_score', s.baseline_score,
    'target_score', s.target_score,
    'assignments', (
      select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb)
        from (
          select jsonb_build_object(
                   'token', a.token,
                   'title', q.title,
                   'kind', q.kind,
                   'questions', jsonb_array_length(q.questions),
                   'minutes', (
                     select sum((m ->> 'minutes')::integer)
                       from jsonb_array_elements(case when jsonb_typeof(q.modules) = 'array' then q.modules else '[]'::jsonb end) m
                   ),
                   'due_date', a.due_date,
                   'created_at', a.created_at,
                   'started_at', a.started_at,
                   'submitted_at', a.submitted_at,
                   'correct_count', a.correct_count,
                   'total_count', a.total_count,
                   'score_estimate', a.score_estimate
                 ) as j,
                 a.created_at
            from public.assignments a
            join public.question_sets q on q.id = a.set_id
           where a.student_id = s.id
           order by a.created_at desc
           limit 200
        ) x
    ),
    -- последний прошедший урок: темы и ДЗ (заметки репетитора и оплата не отдаются)
    'lesson', (
      select jsonb_build_object('date', l.date, 'topics', to_jsonb(l.topics), 'homework', l.homework)
        from public.lessons l
       where l.student_id = s.id and l.date <= (now() + interval '14 hours')::date
       order by l.date desc, l.created_at desc
       limit 1
    ),
    'lessons_count', (select count(*) from public.lessons l where l.student_id = s.id),
    -- сколько уроков было по каждому навыку: {"transitions": 2, ...}
    'topics', (
      select coalesce(jsonb_object_agg(t.topic, t.n), '{}'::jsonb)
        from (
          select u.topic, count(*) as n
            from public.lessons l, unnest(l.topics) as u(topic)
           where l.student_id = s.id
           group by u.topic
        ) t
    ),
    -- прошедшие уроки, новые первыми (для раздела «Уроки»)
    'lessons', (
      select coalesce(jsonb_agg(x.j order by x.date desc, x.created_at desc), '[]'::jsonb)
        from (
          -- из плана урока ученику идут тема, цели, результат и теория; заметки и итог — нет
          select jsonb_build_object('date', l.date, 'duration_min', l.duration_min,
                                    'topics', to_jsonb(l.topics), 'homework', l.homework,
                                    'title', coalesce(nullif(l.title, ''), l.plan ->> 'title', ''),
                                    'goals', coalesce(l.plan ->> 'goals', ''),
                                    'success', coalesce(l.plan ->> 'success', ''),
                                    'theory', coalesce(l.plan ->> 'theory', '')) as j,
                 l.date, l.created_at
            from public.lessons l
           where l.student_id = s.id
           order by l.date desc, l.created_at desc
           limit 60
        ) x
    ),
    -- точность по навыкам в сданных заданиях: {"transitions": {"total": 24, "correct": 19, "time_sec": 900}}.
    -- Навык вопроса — его поле skill, иначе навык сета, если он у сета один (как в src/analytics.ts).
    'skills', (
      select coalesce(jsonb_object_agg(t.skill, jsonb_build_object(
               'total', t.total, 'correct', t.correct, 'time_sec', t.time_sec)), '{}'::jsonb)
        from (
          select coalesce(nullif(q.questions -> ((r ->> 'n')::integer - 1) ->> 'skill', ''),
                          case when cardinality(q.skills) = 1 then q.skills[1] end) as skill,
                 count(*) as total,
                 count(*) filter (where (r ->> 'is_correct')::boolean) as correct,
                 coalesce(sum((r ->> 'time_sec')::integer), 0) as time_sec
            from public.assignments a
            join public.question_sets q on q.id = a.set_id
           cross join lateral jsonb_array_elements(
                   case when jsonb_typeof(a.results) = 'array' then a.results else '[]'::jsonb end) r
           where a.student_id = s.id and a.submitted_at is not null
           group by 1
        ) t
       where t.skill is not null
    ),
    'scores', (
      select coalesce(jsonb_agg(jsonb_build_object('date', sc.date, 'source', sc.source, 'score', sc.score)
               order by sc.date, sc.created_at), '[]'::jsonb)
        from public.scores sc
       where sc.student_id = s.id
    ),
    'vocab', v_vocab,
    'grammar', v_grammar
  );
end;
$$;

revoke all on function public.student_home(text, timestamptz) from public;
grant execute on function public.student_home(text, timestamptz) to anon, authenticated;

-- ============================================================================
-- Telegram-бот: привязка ученика по коду, напоминания про тренеры, вход в кабинет (Mini App)
-- ----------------------------------------------------------------------------
-- telegram_links — ученик и его Telegram. У непривязанного ученика есть одноразовый код (6 символов
--   без похожих 0/O, 1/I/L): ученик отправляет его боту (или открывает t.me/<бот>?start=<код>), бот
--   запоминает его Telegram, и код сгорает. «Новый код» в карточке снимает привязку.
-- telegram_attempts — попытки ввести код (не больше 5 неверных в час на один Telegram-аккаунт).
-- Бот — Edge Function `telegram` (supabase/functions/telegram): вебхук Telegram и ежечасная задача
--   напоминаний (pg_cron → pg_net). Токен бота — только секрет TELEGRAM_BOT_TOKEN в Supabase.
-- Функции telegram_link / telegram_context / telegram_set_reminders / telegram_reminders_claim
--   вызывает только бот (service_role). Ученик из кабинета — telegram_portal (по токену кабинета).
-- Напоминание: раз в день в remind_hour по часовому поясу ученика (tz приходит из браузера при
--   открытии кабинета), только если есть что повторить и сегодня он ещё не занимался тренерами.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Код из 6 символов: буквы и цифры без похожих (0/O, 1/I/L).
create or replace function public.telegram_new_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
begin
  loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      v_code := v_code || substr(v_abc, 1 + get_byte(v_bytes, i) % length(v_abc), 1);
    end loop;
    exit when not exists (select 1 from public.telegram_links l where l.code = v_code);
  end loop;
  return v_code;
end;
$$;

create table if not exists public.telegram_links (
  student_id        uuid primary key references public.students (id) on delete cascade,
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- одноразовый код привязки; после привязки — null
  code              text unique default public.telegram_new_code(),
  tg_user_id        bigint unique,
  tg_chat_id        bigint,
  tg_username       text not null default '',
  tg_name           text not null default '',
  linked_at         timestamptz,
  reminders         boolean not null default true,
  remind_hour       smallint not null default 19 check (remind_hour between 0 and 23),
  -- часовой пояс ученика (из браузера при открытии кабинета)
  tz                text not null default 'Asia/Almaty',
  last_reminded_on  date,
  created_at        timestamptz not null default now()
);

create index if not exists telegram_links_owner_idx on public.telegram_links (owner_id);

create table if not exists public.telegram_attempts (
  id          bigint generated always as identity primary key,
  tg_user_id  bigint not null,
  ok          boolean not null,
  created_at  timestamptz not null default now()
);

create index if not exists telegram_attempts_user_idx on public.telegram_attempts (tg_user_id, created_at);

alter table public.telegram_links    enable row level security;
alter table public.telegram_attempts enable row level security;

revoke all on public.telegram_links, public.telegram_attempts from anon, authenticated;
grant select, insert, update, delete on public.telegram_links to authenticated;

drop policy if exists "telegram_links: own rows" on public.telegram_links;
create policy "telegram_links: own rows" on public.telegram_links
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.owner_id = (select auth.uid()))
  );

-- Репетитор: снять привязку и выдать новый код (под RLS — только свои ученики).
create or replace function public.telegram_reset(p_student_id uuid)
returns text
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.telegram_links
     set code = public.telegram_new_code(), tg_user_id = null, tg_chat_id = null,
         tg_username = '', tg_name = '', linked_at = null, last_reminded_on = null
   where student_id = p_student_id
  returning code;
$$;

-- Что у ученика сегодня в тренерах: сколько повторить и сколько новых, занимался ли уже.
create or replace function public.telegram_student_today(p_student_id uuid, p_tz text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mid timestamptz;
  v_exam date;
  v_quiet boolean;
  v_owner uuid;
  g public.grammar_enrollments;
  e public.vocab_enrollments;
  v_grammar jsonb;
  v_vocab jsonb;
  v_practiced boolean;
begin
  v_mid := (date_trunc('day', now() at time zone p_tz)) at time zone p_tz;
  select s.exam_date, s.owner_id into v_exam, v_owner from public.students s where s.id = p_student_id;
  -- перед экзаменом новых не вводят (как в vocab_session / grammar_session)
  v_quiet := v_exam is not null and (now() at time zone p_tz)::date between v_exam - 2 and v_exam;

  select * into g from public.grammar_enrollments where student_id = p_student_id;
  if found then
    v_grammar := jsonb_build_object(
      'token', g.token,
      'due', (select count(*) from public.grammar_progress p join public.grammar_rules r on r.id = p.rule_id
               where p.student_id = p_student_id and p.due_at <= now()
                 and (cardinality(g.skills) = 0 or r.skill = any (g.skills))),
      'new', case when v_quiet then 0 else greatest(0, least(
               g.new_per_day - (select count(*) from public.grammar_progress p
                                 where p.student_id = p_student_id and p.introduced_at >= v_mid),
               (select count(*) from public.grammar_rules r
                 where r.owner_id = v_owner and (cardinality(g.skills) = 0 or r.skill = any (g.skills))
                   and not exists (select 1 from public.grammar_progress p where p.student_id = p_student_id and p.rule_id = r.id))
             )) end
    );
  end if;

  select * into e from public.vocab_enrollments where student_id = p_student_id;
  if found then
    v_vocab := jsonb_build_object(
      'token', e.token,
      'due', (select count(*) from public.vocab_progress p where p.student_id = p_student_id and p.due_at <= now()),
      'new', case when v_quiet then 0 else greatest(0, least(
               e.new_per_day - (select count(*) from public.vocab_progress p
                                 where p.student_id = p_student_id and p.introduced_at >= v_mid),
               (select count(*) from public.vocab_words w
                 where w.owner_id = v_owner
                   and not exists (select 1 from public.vocab_progress p where p.student_id = p_student_id and p.word_id = w.id))
             )) end
    );
  end if;

  v_practiced := exists (select 1 from public.grammar_reviews r
                          where r.student_id = p_student_id and r.created_at >= v_mid and r.exercise <> 'intro')
              or exists (select 1 from public.vocab_reviews r
                          where r.student_id = p_student_id and r.created_at >= v_mid and r.exercise <> 'intro');

  return jsonb_build_object('grammar', v_grammar, 'vocab', v_vocab, 'practiced', v_practiced);
end;
$$;

-- Всё, что бот знает об ученике по его Telegram: имя, ссылки, тренеры на сегодня. null — не привязан.
create or replace function public.telegram_context(p_tg_user_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.telegram_links;
  v_name text;
  v_portal text;
begin
  select * into l from public.telegram_links where tg_user_id = p_tg_user_id;
  if not found then
    return null;
  end if;
  select split_part(trim(s.name), ' ', 1) into v_name from public.students s where s.id = l.student_id;
  select p.token into v_portal from public.student_portals p where p.student_id = l.student_id;
  return jsonb_build_object(
    'student', v_name, 'chat_id', l.tg_chat_id, 'portal', v_portal,
    'reminders', l.reminders, 'remind_hour', l.remind_hour, 'tz', l.tz
  ) || public.telegram_student_today(l.student_id, l.tz);
end;
$$;

-- Привязка по коду. Не больше 5 неверных попыток в час на один Telegram-аккаунт.
create or replace function public.telegram_link(
  p_code text, p_tg_user_id bigint, p_chat_id bigint, p_username text, p_name text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
  l public.telegram_links;
begin
  if (select count(*) from public.telegram_attempts a
       where a.tg_user_id = p_tg_user_id and not a.ok and a.created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  v_code := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select * into l from public.telegram_links where code = v_code and length(v_code) = 6 for update;
  if not found then
    insert into public.telegram_attempts (tg_user_id, ok) values (p_tg_user_id, false);
    return jsonb_build_object('ok', false, 'reason', 'bad');
  end if;
  -- один Telegram — один ученик: старую привязку этого аккаунта снимаем
  update public.telegram_links
     set tg_user_id = null, tg_chat_id = null, tg_username = '', tg_name = '', linked_at = null
   where tg_user_id = p_tg_user_id and student_id <> l.student_id;
  update public.telegram_links
     set code = null, tg_user_id = p_tg_user_id, tg_chat_id = p_chat_id,
         tg_username = left(coalesce(p_username, ''), 64), tg_name = left(coalesce(p_name, ''), 128),
         linked_at = now(), reminders = true
   where student_id = l.student_id;
  -- у привязанного ученика всегда есть кабинет: в него ведёт кнопка меню бота
  insert into public.student_portals (student_id, owner_id) values (l.student_id, l.owner_id)
  on conflict (student_id) do nothing;
  insert into public.telegram_attempts (tg_user_id, ok) values (p_tg_user_id, true);
  return jsonb_build_object('ok', true) || public.telegram_context(p_tg_user_id);
end;
$$;

create or replace function public.telegram_set_reminders(p_tg_user_id bigint, p_on boolean)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  update public.telegram_links set reminders = p_on where tg_user_id = p_tg_user_id returning reminders;
$$;

-- Ежечасно: кому пора напомнить. Помечает учеников, у которых сейчас их час и сегодня ещё не было
-- напоминания, и возвращает тех, кому есть что повторить и кто сегодня ещё не занимался.
-- Повторный вызов в тот же час ничего не возвращает — поэтому лишних сообщений не будет.
create or replace function public.telegram_reminders_claim()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  v_today jsonb;
  v_out jsonb := '[]'::jsonb;
  v_left integer;
begin
  for l in
    update public.telegram_links t
       set last_reminded_on = (now() at time zone t.tz)::date
     where t.tg_chat_id is not null and t.reminders
       and extract(hour from now() at time zone t.tz) = t.remind_hour
       and (t.last_reminded_on is null or t.last_reminded_on < (now() at time zone t.tz)::date)
    returning t.student_id, t.tg_chat_id, t.tz
  loop
    v_today := public.telegram_student_today(l.student_id, l.tz);
    v_left := coalesce((v_today #>> '{grammar,due}')::int, 0) + coalesce((v_today #>> '{grammar,new}')::int, 0)
            + coalesce((v_today #>> '{vocab,due}')::int, 0) + coalesce((v_today #>> '{vocab,new}')::int, 0);
    if v_left > 0 and not (v_today ->> 'practiced')::boolean then
      v_out := v_out || jsonb_build_array(
        jsonb_build_object(
          'chat_id', l.tg_chat_id,
          'student', (select split_part(trim(s.name), ' ', 1) from public.students s where s.id = l.student_id),
          'portal', (select p.token from public.student_portals p where p.student_id = l.student_id)
        ) || v_today
      );
    end if;
  end loop;
  return v_out;
end;
$$;

-- Кабинет ученика: код для привязки (запись заводится при первом открытии) и статус Telegram.
-- p_tz — часовой пояс браузера ученика: по нему считается час напоминания.
create or replace function public.telegram_portal(p_token text, p_tz text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.student_portals;
  l public.telegram_links;
begin
  select * into p from public.student_portals where token = p_token;
  if not found then
    return null;
  end if;
  insert into public.telegram_links (student_id, owner_id) values (p.student_id, p.owner_id)
  on conflict (student_id) do nothing;
  if p_tz is not null and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_tz) then
    update public.telegram_links set tz = p_tz where student_id = p.student_id and tz <> p_tz;
  end if;
  select * into l from public.telegram_links where student_id = p.student_id;
  return jsonb_build_object(
    'linked', l.tg_user_id is not null, 'code', l.code, 'username', l.tg_username,
    'reminders', l.reminders, 'remind_hour', l.remind_hour
  );
end;
$$;

revoke all on function public.telegram_new_code() from public;
revoke all on function public.telegram_reset(uuid) from public;
revoke all on function public.telegram_student_today(uuid, text) from public;
revoke all on function public.telegram_context(bigint) from public;
revoke all on function public.telegram_link(text, bigint, bigint, text, text) from public;
revoke all on function public.telegram_set_reminders(bigint, boolean) from public;
revoke all on function public.telegram_reminders_claim() from public;
revoke all on function public.telegram_portal(text, text) from public;
grant execute on function public.telegram_new_code() to authenticated, service_role;
grant execute on function public.telegram_reset(uuid) to authenticated;
grant execute on function public.telegram_student_today(uuid, text) to service_role;
grant execute on function public.telegram_context(bigint) to service_role;
grant execute on function public.telegram_link(text, bigint, bigint, text, text) to service_role;
grant execute on function public.telegram_set_reminders(bigint, boolean) to service_role;
grant execute on function public.telegram_reminders_claim() to service_role;
grant execute on function public.telegram_portal(text, text) to anon, authenticated;

-- Каждый час в :00 — задача напоминаний бота (Edge Function `telegram`, ?task=remind).
-- Вызов идемпотентен: за час ученик получает не больше одного сообщения, за день — тоже одно.
select cron.unschedule('telegram-remind') where exists (select 1 from cron.job where jobname = 'telegram-remind');
select cron.schedule(
  'telegram-remind',
  '0 * * * *',
  $cron$
    select net.http_post(
      url := 'https://sxiykdtpnjxmstwfjgsq.supabase.co/functions/v1/telegram?task=remind',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    );
  $cron$
);

-- ============================================================================
-- Методички по навыкам
-- ----------------------------------------------------------------------------
-- Методичка для репетитора — материал kind = 'guide' с текстом в body (HTML, санитизируется при показе).
-- Одна методичка на навык (skills = {<id навыка>}). Загружается через «Данные → Добавить из файла»
-- (materials в файле импорта); текст методичек в git не хранится.
-- ============================================================================

alter table public.materials add column if not exists body text not null default '';

-- 'extra' (24.12.2026) — «Дополнительные вопросы»: сеты из прошлых экзаменов, которых нет в банке College Board.
alter table public.materials drop constraint if exists materials_kind_check;
alter table public.materials add constraint materials_kind_check
  check (kind in ('test', 'practice', 'extra', 'guide', 'vocab', 'theory', 'video', 'other'));

-- ============================================================================
-- Документ урока (28.11.2026)
-- ----------------------------------------------------------------------------
-- План или конспект урока, который репетитор пишет в редакторе «как Google Docs» (#/lessons/<id>,
-- src/lessonDoc/). title — название документа, body — HTML (чистится на клиенте: cleanDocHtml).
-- Ученику не отдаётся: student_home читает только старый lessons.plan.
-- ============================================================================

alter table public.lessons add column if not exists title text not null default '';
alter table public.lessons add column if not exists body  text not null default '';

-- ============================================================================
-- Активность в тренажёрах по дням (25.12.2026)
-- ----------------------------------------------------------------------------
-- Для отчёта по ученику (src/report.ts, два календаря): ответы за день и точность — по словарю,
-- грамматике и вместе. Дни считаются по часовому поясу ученика
-- (telegram_links.tz — из браузера ученика; нет записи — p_tz репетитора), иначе вечерние занятия
-- попадают на следующий день. Карточки новых слов и правил (intro) в ответы не входят.
-- Под RLS: репетитор видит только свои строки.
-- ============================================================================

create or replace function public.trainer_activity(p_student_id uuid, p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with z as (
    select coalesce((select l.tz from public.telegram_links l where l.student_id = p_student_id), p_tz) as tz
  ),
  log as (
    select 'vocab' as trainer, (r.created_at at time zone z.tz)::date as d, r.exercise, r.correct
      from public.vocab_reviews r cross join z
     where r.student_id = p_student_id and r.created_at > now() - interval '400 days'
    union all
    select 'grammar', (r.created_at at time zone z.tz)::date, r.exercise, r.correct
      from public.grammar_reviews r cross join z
     where r.student_id = p_student_id and r.created_at > now() - interval '400 days'
  ),
  g as (
    select coalesce(log.trainer, 'all') as trainer, log.d,
           count(*) filter (where log.exercise <> 'intro') as n,
           count(*) filter (where log.exercise <> 'intro' and log.correct) as c
      from log
     group by log.d, grouping sets ((log.trainer), ())
  )
  select jsonb_build_object(
    'tz', z.tz,
    'today', (now() at time zone z.tz)::date,
    -- с какого дня включён тренер (null — не включён)
    'vocab_since', (select (e.created_at at time zone z.tz)::date from public.vocab_enrollments e where e.student_id = p_student_id),
    'grammar_since', (select (e.created_at at time zone z.tz)::date from public.grammar_enrollments e where e.student_id = p_student_id),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'trainer', g.trainer, 'day', g.d, 'reviews', g.n, 'correct', g.c) order by g.d, g.trainer), '[]'::jsonb)
        from g
    )
  )
  from z;
$$;

revoke all on function public.trainer_activity(uuid, text) from public, anon;
grant execute on function public.trainer_activity(uuid, text) to authenticated;
