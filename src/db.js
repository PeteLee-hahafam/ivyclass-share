// 데이터베이스 표 준비: 사이트가 처음 요청을 받을 때 아직 안 만든 표를 스스로 만들어요.
// 새 버전에서 표가 바뀌면 migrations/ 에 파일을 하나 더 두고 아래 목록에 이어 붙이면 돼요.
// wrangler 의 d1 migrations 와 같은 기록표(d1_migrations)를 써서 둘을 섞어 써도 괜찮아요.
import m0001 from '../migrations/0001_init.sql';
import m0002 from '../migrations/0002_quiz.sql';
import m0003 from '../migrations/0003_bank.sql';
import m0004 from '../migrations/0004_leveltest.sql';
import m0005 from '../migrations/0005_assignment_close.sql';
import m0006 from '../migrations/0006_exams.sql';
import m0007 from '../migrations/0007_teachers.sql';
import m0008 from '../migrations/0008_engine_tries.sql';
import m0009 from '../migrations/0009_hw_alerts.sql';
import m0010 from '../migrations/0010_watch_detail.sql';
import m0011 from '../migrations/0011_frames.sql';
import m0012 from '../migrations/0012_naesin_shelf.sql';
import m0013 from '../migrations/0013_assign_students.sql';
import m0014 from '../migrations/0014_listening.sql';
import m0015 from '../migrations/0015_voca.sql';
import m0016 from '../migrations/0016_assign_schools.sql';
import m0017 from '../migrations/0017_grammar.sql';
import m0018 from '../migrations/0018_grammar_keys.sql';
import m0019 from '../migrations/0019_grammar_class.sql';
import m0020 from '../migrations/0020_mock_year.sql';
import m0021 from '../migrations/0021_grammar_targets.sql';
import m0022 from '../migrations/0022_report_notes.sql';
import m0023 from '../migrations/0023_mock_year2.sql';
import m0024 from '../migrations/0024_mock_sync.sql';
import m0025 from '../migrations/0025_grammar_per.sql';
import m0026 from '../migrations/0026_listen_targets.sql';
import m0027 from '../migrations/0027_mastery.sql';
import m0028 from '../migrations/0028_guess_eval.sql';
import m0029 from '../migrations/0029_q_flags.sql';
import m0030 from '../migrations/0030_reviews.sql';
import m0031 from '../migrations/0031_chunk_read.sql';
import m0032 from '../migrations/0032_listen_heard.sql';
import m0033 from '../migrations/0033_chunk_cloze.sql';
import m0034 from '../migrations/0034_chunk_order.sql';
import m0035 from '../migrations/0035_grammar_txt.sql';
import m0036 from '../migrations/0036_grammar_book.sql';
import m0037 from '../migrations/0037_listen_plans.sql';
import m0038 from '../migrations/0038_listen_dict_hw.sql';
import m0039 from '../migrations/0039_hw_from.sql';
import m0040 from '../migrations/0040_mock_items.sql';
import m0041 from '../migrations/0041_mock_plain.sql';
import m0042 from '../migrations/0042_qbank.sql';
import m0043 from '../migrations/0043_mock_words.sql';
import m0044 from '../migrations/0044_flag_attempt.sql';
import m0045 from '../migrations/0045_student_plans.sql';
import m0046 from '../migrations/0046_lt_assign.sql';
import m0047 from '../migrations/0047_lt_assign_skip.sql';
import m0048 from '../migrations/0048_chunk_days.sql';
import m0049 from '../migrations/0049_chunk_receipts.sql';
import m0050 from '../migrations/0050_listen_attempt_receipt.sql';
import m0051 from '../migrations/0051_chunk_counts_refresh.sql';
import m0052 from '../migrations/0052_listen_dict_pass.sql';
import m0053 from '../migrations/0053_voca_test_due.sql';
import m0054 from '../migrations/0054_listen_dict_days.sql';
import m0055 from '../migrations/0055_voca_test_submissions.sql';
import m0056 from '../migrations/0056_voca_quiz_finishes.sql';
import m0057 from '../migrations/0057_voca_quiz_answers.sql';
import m0058 from '../migrations/0058_voca_study_clocks.sql';
import m0059 from '../migrations/0059_voca_study_clock_at.sql';
import m0060 from '../migrations/0060_listen_dict_user.sql';
import m0061 from '../migrations/0061_gr_asg_hidden.sql';
import m0062 from '../migrations/0062_class_progress.sql';
import m0063 from '../migrations/0063_school_exams.sql';
import m0064 from '../migrations/0064_ivy_vocab.sql';
import m0065 from '../migrations/0065_share_keys.sql';
import m0066 from '../migrations/0066_share_asks.sql';

const MIGRATIONS = [
  ['0001_init.sql', m0001],
  ['0002_quiz.sql', m0002],
  ['0003_bank.sql', m0003],
  ['0004_leveltest.sql', m0004],
  ['0005_assignment_close.sql', m0005],
  ['0006_exams.sql', m0006],
  ['0007_teachers.sql', m0007],
  ['0008_engine_tries.sql', m0008],
  ['0009_hw_alerts.sql', m0009],
  ['0010_watch_detail.sql', m0010],
  ['0011_frames.sql', m0011],
  ['0012_naesin_shelf.sql', m0012],
  ['0013_assign_students.sql', m0013],
  ['0014_listening.sql', m0014],
  ['0015_voca.sql', m0015],
  ['0016_assign_schools.sql', m0016],
  ['0017_grammar.sql', m0017],
  ['0018_grammar_keys.sql', m0018],
  ['0019_grammar_class.sql', m0019],
  ['0020_mock_year.sql', m0020],
  ['0021_grammar_targets.sql', m0021],
  ['0022_report_notes.sql', m0022],
  ['0023_mock_year2.sql', m0023],
  ['0024_mock_sync.sql', m0024],
  ['0025_grammar_per.sql', m0025],
  ['0026_listen_targets.sql', m0026],
  ['0027_mastery.sql', m0027],
  ['0028_guess_eval.sql', m0028],
  ['0029_q_flags.sql', m0029],
  ['0030_reviews.sql', m0030],
  ['0031_chunk_read.sql', m0031],
  ['0032_listen_heard.sql', m0032],
  ['0033_chunk_cloze.sql', m0033],
  ['0034_chunk_order.sql', m0034],
  ['0035_grammar_txt.sql', m0035],
  ['0036_grammar_book.sql', m0036],
  ['0037_listen_plans.sql', m0037],
  ['0038_listen_dict_hw.sql', m0038],
  ['0039_hw_from.sql', m0039],
  ['0040_mock_items.sql', m0040],
  ['0041_mock_plain.sql', m0041],
  ['0042_qbank.sql', m0042],
  ['0043_mock_words.sql', m0043],
  ['0044_flag_attempt.sql', m0044],
  ['0045_student_plans.sql', m0045],
  ['0046_lt_assign.sql', m0046],
  ['0047_lt_assign_skip.sql', m0047],
  ['0048_chunk_days.sql', m0048],
  ['0049_chunk_receipts.sql', m0049],
  ['0050_listen_attempt_receipt.sql', m0050],
  ['0051_chunk_counts_refresh.sql', m0051],
  ['0052_listen_dict_pass.sql', m0052],
  ['0053_voca_test_due.sql', m0053],
  ['0054_listen_dict_days.sql', m0054],
  ['0055_voca_test_submissions.sql', m0055],
  ['0056_voca_quiz_finishes.sql', m0056],
  ['0057_voca_quiz_answers.sql', m0057],
  ['0058_voca_study_clocks.sql', m0058],
  ['0059_voca_study_clock_at.sql', m0059],
  ['0060_listen_dict_user.sql', m0060],
  ['0061_gr_asg_hidden.sql', m0061],
  ['0062_class_progress.sql', m0062],
  ['0063_school_exams.sql', m0063],
  ['0064_ivy_vocab.sql', m0064],
  ['0065_share_keys.sql', m0065],
  ['0066_share_asks.sql', m0066],
];

function statements(sql) {
  return String(sql)
    .split('\n')
    .filter((line) => !/^\s*--/.test(line))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function applied(env) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)',
  ).run();
  const { results } = await env.DB.prepare('SELECT name FROM d1_migrations').all();
  return new Set(results.map((r) => r.name));
}

// 1.0 버전(schema.sql)으로 먼저 설치한 사이트에도 새 칸을 더해 줘요
const COLUMNS = {
  users: [['call_name', 'TEXT']],
  lectures: [
    ['voice', 'TEXT'],
    ['name_slots', 'TEXT'],
    ['edit', 'TEXT'],
    ['subtitle_key', 'TEXT'],
    ['transcript', 'TEXT'],
    ['summary', 'TEXT'],
  ],
};

async function addColumns(env) {
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
    const have = new Set(results.map((r) => r.name));
    for (const [col, type] of cols) {
      if (have.has(col)) continue;
      try {
        await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run();
      } catch (e) {
        if (!/duplicate column/i.test(String(e && e.message))) throw e;
      }
    }
  }
}

async function migrate(env) {
  let done = await applied(env);
  for (const [name, sql] of MIGRATIONS) {
    if (done.has(name)) continue;
    try {
      await env.DB.batch([...statements(sql).map((s) => env.DB.prepare(s)), env.DB.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(name)]);
    } catch (e) {
      // 다른 요청이 같은 순간에 먼저 만들었으면 괜찮아요
      done = await applied(env);
      if (!done.has(name)) throw e;
    }
  }
  await addColumns(env);
}

let ready = null;
export function ensureDb(env) {
  if (!ready) {
    ready = migrate(env).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
