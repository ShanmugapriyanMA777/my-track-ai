import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

const dbInstances = new Map<string, DatabaseSync>();

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS local_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      avatar_url TEXT,
      bio TEXT,
      role_title TEXT,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      health_privacy_locked INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      currency TEXT NOT NULL DEFAULT 'INR',
      daily_focus_target_minutes INTEGER NOT NULL DEFAULT 240,
      daily_water_target_ml INTEGER NOT NULL DEFAULT 2500,
      daily_sleep_target_hours REAL NOT NULL DEFAULT 7.5,
      morning_briefing_time TEXT NOT NULL DEFAULT '08:00',
      evening_summary_time TEXT NOT NULL DEFAULT '21:00',
      dashboard_layout TEXT NOT NULL DEFAULT '["kpis","schedule","deadlines","hackathons","projects","inbox","health","alerts"]',
      rule_auto_extract INTEGER NOT NULL DEFAULT 1,
      require_approval_for_mutations INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      category TEXT NOT NULL DEFAULT 'General',
      due_at TEXT,
      reminder_at TEXT,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      recurrence_rule TEXT,
      time_block_start TEXT,
      time_block_end TEXT,
      estimated_minutes INTEGER,
      progress_percentage INTEGER NOT NULL DEFAULT 0,
      depends_on_task_id TEXT,
      project_id TEXT,
      hackathon_id TEXT,
      source_provider TEXT DEFAULT 'manual',
      source_reference TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routines (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      time_of_day TEXT NOT NULL DEFAULT 'morning',
      days_of_week TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,0]',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routine_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      routine_id TEXT NOT NULL,
      title TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL DEFAULT 'General',
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      all_day INTEGER NOT NULL DEFAULT 0,
      location TEXT,
      provider TEXT NOT NULL DEFAULT 'manual',
      external_event_id TEXT,
      source_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathons (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      organizer TEXT NOT NULL,
      platform_source TEXT NOT NULL DEFAULT 'manual',
      source_reference TEXT,
      registration_date TEXT,
      submission_deadline TEXT,
      presentation_date TEXT,
      current_round TEXT DEFAULT 'Round 1',
      status TEXT NOT NULL DEFAULT 'interested',
      problem_statement TEXT,
      project_title TEXT,
      team_name TEXT,
      event_url TEXT,
      result_status TEXT,
      notes TEXT,
      pitch_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathon_registrations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hackathon_id TEXT NOT NULL UNIQUE,
      registration_status TEXT NOT NULL DEFAULT 'pending',
      registration_code TEXT,
      registered_email TEXT,
      registered_at TEXT,
      confirmation_source TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathon_members (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hackathon_id TEXT NOT NULL,
      member_name TEXT NOT NULL,
      member_email TEXT,
      role TEXT NOT NULL DEFAULT 'Member',
      is_leader INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathon_rounds (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hackathon_id TEXT NOT NULL,
      round_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      requirements TEXT,
      deadline TEXT,
      status TEXT NOT NULL DEFAULT 'upcoming',
      checklist TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathon_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hackathon_id TEXT NOT NULL,
      round_id TEXT,
      title TEXT NOT NULL,
      repo_url TEXT,
      demo_url TEXT,
      deck_url TEXT,
      video_url TEXT,
      document_path TEXT,
      submitted_at TEXT,
      checklist_completed INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hackathon_achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hackathon_id TEXT NOT NULL,
      title TEXT NOT NULL,
      award_rank TEXT,
      prize_details TEXT,
      certificate_url TEXT,
      issued_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL DEFAULT 'Engineering',
      status TEXT NOT NULL DEFAULT 'planning',
      objectives TEXT,
      tech_stack TEXT NOT NULL DEFAULT '[]',
      progress_percentage INTEGER NOT NULL DEFAULT 0,
      github_repo_url TEXT,
      live_url TEXT,
      documentation_md TEXT,
      target_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_members (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      member_name TEXT NOT NULL,
      member_email TEXT,
      role TEXT NOT NULL DEFAULT 'Contributor',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_milestones (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      due_date TEXT,
      is_completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      milestone_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      assignee_name TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      due_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_resources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      resource_type TEXT NOT NULL DEFAULT 'link',
      url TEXT,
      storage_path TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_updates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      title TEXT NOT NULL,
      details TEXT,
      external_ref TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS health_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      logged_date TEXT NOT NULL,
      weight_kg REAL,
      body_fat_pct REAL,
      resting_hr INTEGER,
      mood_score INTEGER,
      energy_score INTEGER,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nutrition_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      food_name TEXT NOT NULL,
      calories INTEGER NOT NULL DEFAULT 0,
      protein_g REAL NOT NULL DEFAULT 0,
      carbs_g REAL NOT NULL DEFAULT 0,
      fat_g REAL NOT NULL DEFAULT 0,
      logged_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS water_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount_ml INTEGER NOT NULL,
      logged_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      workout_type TEXT NOT NULL DEFAULT 'Strength',
      duration_minutes INTEGER NOT NULL,
      calories_burned INTEGER,
      intensity TEXT NOT NULL DEFAULT 'moderate',
      exercises TEXT NOT NULL DEFAULT '[]',
      performed_at TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sleep_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      sleep_start TEXT NOT NULL,
      sleep_end TEXT NOT NULL,
      duration_hours REAL NOT NULL,
      quality_score INTEGER,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      logged_date TEXT NOT NULL,
      steps INTEGER NOT NULL DEFAULT 0,
      active_minutes INTEGER NOT NULL DEFAULT 0,
      distance_km REAL NOT NULL DEFAULT 0,
      active_calories INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT,
      instructor TEXT,
      semester TEXT,
      target_hours_weekly REAL NOT NULL DEFAULT 4,
      progress_percentage INTEGER NOT NULL DEFAULT 0,
      schedule_summary TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      topic TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      session_type TEXT NOT NULL DEFAULT 'deep_work',
      focus_rating INTEGER,
      notes TEXT,
      studied_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS examinations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      exam_type TEXT NOT NULL DEFAULT 'exam',
      exam_date TEXT NOT NULL,
      location TEXT,
      syllabus TEXT,
      status TEXT NOT NULL DEFAULT 'upcoming',
      max_score REAL,
      obtained_score REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learning_resources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      resource_type TEXT NOT NULL DEFAULT 'course',
      url TEXT,
      progress_percentage INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS certifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      issuer TEXT NOT NULL,
      credential_id TEXT,
      credential_url TEXT,
      certificate_path TEXT,
      issued_date TEXT,
      expiry_date TEXT,
      status TEXT NOT NULL DEFAULT 'earned',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      company TEXT NOT NULL,
      role_title TEXT NOT NULL,
      opportunity_type TEXT NOT NULL DEFAULT 'internship',
      status TEXT NOT NULL DEFAULT 'applied',
      source TEXT NOT NULL DEFAULT 'manual',
      source_reference TEXT,
      application_url TEXT,
      applied_date TEXT,
      assessment_deadline TEXT,
      interview_at TEXT,
      resume_version TEXT,
      compensation TEXT,
      location TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS career_achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Award',
      organization TEXT,
      achieved_date TEXT,
      description TEXT,
      certificate_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      tx_type TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      description TEXT NOT NULL,
      merchant TEXT,
      occurred_at TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      month_key TEXT NOT NULL,
      monthly_limit REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, category, month_key)
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      target_date TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Software',
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      next_renewal_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      horizon TEXT NOT NULL DEFAULT 'monthly',
      category TEXT NOT NULL DEFAULT 'Personal',
      target_value REAL NOT NULL DEFAULT 100,
      current_value REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '%',
      target_date TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      milestones TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL DEFAULT 'Personal',
      frequency TEXT NOT NULL DEFAULT 'daily',
      target_count INTEGER NOT NULL DEFAULT 1,
      current_streak INTEGER NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      log_date TEXT NOT NULL,
      completed_count INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(habit_id, log_date)
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT,
      remind_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      channel TEXT NOT NULL DEFAULT 'in_app',
      entity_type TEXT,
      entity_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integration_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      sub_mode TEXT NOT NULL DEFAULT 'standard',
      status TEXT NOT NULL DEFAULT 'not_connected',
      account_email TEXT,
      account_name TEXT,
      external_account_id TEXT,
      encrypted_access_token TEXT,
      encrypted_refresh_token TEXT,
      token_expires_at TEXT,
      scopes TEXT NOT NULL DEFAULT '[]',
      last_synced_at TEXT,
      last_error TEXT,
      config TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, provider, sub_mode)
    );

    CREATE TABLE IF NOT EXISTS integration_sync_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      connection_id TEXT,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      items_fetched INTEGER NOT NULL DEFAULT 0,
      items_created INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      conflicts_flagged INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sync_cursors (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      connection_id TEXT NOT NULL,
      cursor_key TEXT NOT NULL,
      cursor_value TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(connection_id, cursor_key)
    );

    CREATE TABLE IF NOT EXISTS imported_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      connection_id TEXT,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL,
      dedup_hash TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_handle TEXT,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      raw_excerpt TEXT,
      received_at TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'personal',
      extracted_summary TEXT,
      confidence_score REAL NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_important INTEGER NOT NULL DEFAULT 0,
      triage_status TEXT NOT NULL DEFAULT 'pending',
      conflict_detected INTEGER NOT NULL DEFAULT 0,
      conflict_details TEXT,
      source_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, provider, external_id),
      UNIQUE(user_id, dedup_hash)
    );

    CREATE TABLE IF NOT EXISTS extracted_opportunities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      message_id TEXT,
      opportunity_type TEXT NOT NULL,
      title TEXT NOT NULL,
      organization TEXT,
      source_type TEXT NOT NULL,
      deadline_at TEXT,
      event_url TEXT,
      submission_url TEXT,
      dedup_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'suggested',
      linked_entity_type TEXT,
      linked_entity_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, dedup_hash)
    );

    CREATE TABLE IF NOT EXISTS automation_approvals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      message_id TEXT,
      action_type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      proposed_payload TEXT NOT NULL DEFAULT '{}',
      conflict_warning TEXT,
      confidence_score REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_at TEXT,
      created_entity_type TEXT,
      created_entity_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      trigger_source TEXT NOT NULL,
      condition_json TEXT NOT NULL DEFAULT '{}',
      action_type TEXT NOT NULL,
      requires_approval INTEGER NOT NULL DEFAULT 1,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      rule_id TEXT,
      trigger_source TEXT NOT NULL,
      status TEXT NOT NULL,
      input_summary TEXT,
      result_summary TEXT,
      error_message TEXT,
      executed_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      module TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      entity_id TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT 'user',
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  // Safe non-destructive migration for existing local SQLite databases
  const prefCols = (db.prepare(`PRAGMA table_info(user_preferences)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (prefCols.includes('ai_auto_extract') && !prefCols.includes('rule_auto_extract')) {
    db.exec(`ALTER TABLE user_preferences RENAME COLUMN ai_auto_extract TO rule_auto_extract;`);
  }
  const msgCols = (db.prepare(`PRAGMA table_info(imported_messages)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (msgCols.includes('ai_summary') && !msgCols.includes('extracted_summary')) {
    db.exec(`ALTER TABLE imported_messages RENAME COLUMN ai_summary TO extracted_summary;`);
  }
  db.exec(`
    DROP TABLE IF EXISTS ai_messages;
    DROP TABLE IF EXISTS ai_conversations;
    DROP TABLE IF EXISTS ai_insights;
  `);
}

export function getLocalDatabase(customPath?: string): DatabaseSync {
  const dbPath =
    customPath ||
    process.env.MYTRACK_LOCAL_DB_PATH ||
    resolve(process.cwd(), '.local-data', 'mytrack.db');

  const existing = dbInstances.get(dbPath);
  if (existing) return existing;

  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const sqliteModule = (
    (process as NodeJS.Process & { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule?.('node:sqlite') ??
    createRequire(import.meta.url)('node:sqlite')
  ) as typeof import('node:sqlite');
  const db = new sqliteModule.DatabaseSync(dbPath);
  initSchema(db);
  dbInstances.set(dbPath, db);
  return db;
}

export function resetLocalDatabaseForTests(dbPath: string): void {
  const existing = dbInstances.get(dbPath);
  if (existing) {
    existing.close();
    dbInstances.delete(dbPath);
  }
}
