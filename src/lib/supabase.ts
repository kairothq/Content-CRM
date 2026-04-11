import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Project, ScheduleConfig, Person, DayOff, AppState, WorkflowTemplate } from './types';

// Supabase connection state
let supabaseClient: SupabaseClient | null = null;

const STORAGE_KEY_URL = 'supabase_url';
const STORAGE_KEY_ANON_KEY = 'supabase_anon_key';

export function isSupabaseConfigured(): boolean {
  const url = localStorage.getItem(STORAGE_KEY_URL);
  const anonKey = localStorage.getItem(STORAGE_KEY_ANON_KEY);
  return !!(url && anonKey);
}

export function getStoredCredentials(): { url: string; anonKey: string } | null {
  const url = localStorage.getItem(STORAGE_KEY_URL);
  const anonKey = localStorage.getItem(STORAGE_KEY_ANON_KEY);
  if (url && anonKey) return { url, anonKey };
  return null;
}

export function initSupabase(url: string, anonKey: string): SupabaseClient {
  localStorage.setItem(STORAGE_KEY_URL, url);
  localStorage.setItem(STORAGE_KEY_ANON_KEY, anonKey);
  supabaseClient = createClient(url, anonKey);
  return supabaseClient;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseClient) return supabaseClient;
  const credentials = getStoredCredentials();
  if (credentials) {
    supabaseClient = createClient(credentials.url, credentials.anonKey);
    return supabaseClient;
  }
  return null;
}

export function disconnectSupabase(): void {
  localStorage.removeItem(STORAGE_KEY_URL);
  localStorage.removeItem(STORAGE_KEY_ANON_KEY);
  supabaseClient = null;
}

export async function testConnection(): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Supabase not configured' };

  try {
    // Try projects table first, fall back to videos for old schema
    const { error } = await client.from('projects').select('id').limit(1);

    if (error && error.code === '42P01') {
      // projects table doesn't exist — try videos (old schema)
      const { error: vErr } = await client.from('videos').select('id').limit(1);
      if (vErr && vErr.code === '42P01') {
        // Neither table exists — connection works, first time
        return { success: true };
      }
      if (vErr && vErr.code !== 'PGRST116') {
        return { success: false, error: vErr.message };
      }
      return { success: true };
    }

    if (error && error.code !== 'PGRST116') {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== Project CRUD =====

function projectToDb(project: Project) {
  return {
    id: project.id,
    number: project.number,
    title: project.title,
    status: project.status,
    project_type: project.projectType,
    is_sponsored: project.isSponsored,
    is_paused: project.isPaused,
    priority: project.priority,
    deadline: project.deadline || null,
    template_id: project.templateId || null,
    phases: project.phases,
    publish_date: project.publishDate || null,
    actual_publish_date: project.actualPublishDate || null,
    notes: project.notes || null,
  };
}

function dbToProject(row: Record<string, unknown>): Project {
  return {
    id: row.id as string,
    number: row.number as number,
    title: row.title as string,
    status: row.status as Project['status'],
    projectType: (row.project_type || row.video_type || 'personal') as string,
    isSponsored: row.is_sponsored as boolean,
    isPaused: row.is_paused as boolean,
    priority: row.priority as number,
    deadline: (row.deadline || row.client_deadline) as string | undefined,
    templateId: row.template_id as string | undefined,
    phases: row.phases as Project['phases'],
    publishDate: row.publish_date as string | undefined,
    actualPublishDate: row.actual_publish_date as string | undefined,
    notes: row.notes as string | undefined,
  };
}

async function saveProjects(projects: Project[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const dbProjects = projects.map(projectToDb);
    const { error } = await client.from('projects').upsert(dbProjects, { onConflict: 'id' }).select();
    if (error) throw error;
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

async function loadProjects(): Promise<{ data: Project[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client.from('projects').select('*').order('priority', { ascending: true });
    if (error) throw error;
    return { data: data?.map(dbToProject) || [] };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== Template CRUD =====

async function saveTemplates(templates: WorkflowTemplate[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const dbTemplates = templates.map((t) => ({
      id: t.id,
      name: t.name,
      phases: t.phases,
    }));
    const { error } = await client.from('templates').upsert(dbTemplates, { onConflict: 'id' }).select();
    if (error) {
      // Table might not exist yet
      if (error.code === '42P01') {
        console.log('Templates table does not exist yet, skipping save');
        return { success: true };
      }
      throw error;
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

async function loadTemplates(): Promise<{ data: WorkflowTemplate[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client.from('templates').select('*');
    if (error) {
      if (error.code === '42P01') return { data: [] };
      throw error;
    }
    return { data: (data as WorkflowTemplate[]) || [] };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== Config CRUD =====

async function saveConfig(config: ScheduleConfig): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const { error } = await client.from('config').upsert({
      id: 'default',
      start_date: config.startDate,
      publish_window_days: config.publishWindowDays,
      target_buffer: config.targetBufferVideos,
    }, { onConflict: 'id' });
    if (error) throw error;
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

async function loadConfig(): Promise<{ data: Partial<ScheduleConfig> | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client.from('config').select('*').eq('id', 'default').maybeSingle();
    if (error) throw error;
    if (!data) return { data: null };
    return {
      data: {
        startDate: data.start_date,
        publishWindowDays: data.publish_window_days ?? 7,
        targetBufferVideos: data.target_buffer ?? 2,
      },
    };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== Team CRUD =====

async function saveTeam(team: Person[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    if (team.length > 0) {
      const { error } = await client.from('team').upsert(
        team.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          work_days: p.workDays,
        })),
        { onConflict: 'id' }
      );
      if (error) throw error;
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

async function loadTeam(): Promise<{ data: Person[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client.from('team').select('*');
    if (error) throw error;
    return {
      data: data?.map((row: Record<string, unknown>) => ({
        id: row.id as string,
        name: row.name as string,
        color: row.color as string,
        workDays: (row.work_days as number[]) || [1, 2, 3, 4, 5],
      })) || [],
    };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== Days Off CRUD =====

async function saveDaysOff(daysOff: DayOff[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const { error: deleteError } = await client.from('days_off').delete().gt('id', 0);
    if (deleteError) console.error('Error deleting days_off:', deleteError);

    if (daysOff.length > 0) {
      const { error } = await client.from('days_off').insert(
        daysOff.map((d) => ({ person_id: d.personId, date: d.date, reason: d.reason || null }))
      );
      if (error) throw error;
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

async function loadDaysOff(): Promise<{ data: DayOff[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client.from('days_off').select('*');
    if (error) throw error;
    return {
      data: data?.map((d: { person_id: string; date: string; reason?: string }) => ({
        personId: d.person_id,
        date: d.date,
        reason: d.reason,
      })) || [],
    };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== High-level sync functions =====

export async function loadFromSupabase(): Promise<{ data: Partial<AppState> | null; error?: string }> {
  if (!isSupabaseConfigured()) return { data: null, error: 'Supabase not configured' };

  try {
    const [projectsResult, configResult, teamResult, daysOffResult, templatesResult] = await Promise.all([
      loadProjects(),
      loadConfig(),
      loadTeam(),
      loadDaysOff(),
      loadTemplates(),
    ]);

    if (projectsResult.error) throw new Error(`Projects: ${projectsResult.error}`);
    if (configResult.error) throw new Error(`Config: ${configResult.error}`);
    if (teamResult.error) throw new Error(`Team: ${teamResult.error}`);
    if (daysOffResult.error) throw new Error(`Days off: ${daysOffResult.error}`);

    if (!projectsResult.data?.length && !configResult.data && !teamResult.data?.length) {
      return { data: null };
    }

    const partialState: Partial<AppState> = {};

    if (projectsResult.data && projectsResult.data.length > 0) {
      partialState.projects = projectsResult.data;
    }

    if (configResult.data || teamResult.data?.length || daysOffResult.data?.length || templatesResult.data?.length) {
      partialState.config = {
        startDate: configResult.data?.startDate || '2026-01-08',
        team: teamResult.data || [],
        daysOff: daysOffResult.data || [],
        templates: (templatesResult.data && templatesResult.data.length > 0) ? templatesResult.data : [],
        publishWindowDays: configResult.data?.publishWindowDays ?? 7,
        targetBufferVideos: configResult.data?.targetBufferVideos ?? 2,
      };
    }

    return { data: partialState };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function syncToSupabase(state: AppState): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { success: false, error: 'Supabase not configured' };

  try {
    // Save team first (days_off has FK to team)
    const teamResult = await saveTeam(state.config.team);
    if (!teamResult.success) throw new Error(`Team: ${teamResult.error}`);

    const results = await Promise.all([
      saveProjects(state.projects),
      saveConfig(state.config),
      saveDaysOff(state.config.daysOff),
      saveTemplates(state.config.templates),
    ]);

    const errors = results.filter((r) => !r.success).map((r) => r.error);
    if (errors.length > 0) throw new Error(errors.join(', '));

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function deleteProject(projectId: string): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const { error } = await client.from('projects').delete().eq('id', projectId);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export const CREATE_TABLES_SQL = `
-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  project_type TEXT NOT NULL DEFAULT 'personal',
  is_sponsored BOOLEAN DEFAULT false,
  is_paused BOOLEAN DEFAULT false,
  priority INTEGER NOT NULL,
  deadline TEXT,
  template_id TEXT,
  phases JSONB NOT NULL,
  publish_date TEXT,
  actual_publish_date TEXT,
  notes TEXT
);

-- Templates table
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phases JSONB NOT NULL DEFAULT '[]'
);

-- Config table
CREATE TABLE IF NOT EXISTS config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  start_date TEXT NOT NULL,
  publish_window_days INTEGER DEFAULT 7,
  target_buffer INTEGER DEFAULT 2
);

-- Team table
CREATE TABLE IF NOT EXISTS team (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  work_days JSONB DEFAULT '[1,2,3,4,5]'
);

-- Days off table
CREATE TABLE IF NOT EXISTS days_off (
  id SERIAL PRIMARY KEY,
  person_id TEXT REFERENCES team(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  reason TEXT,
  UNIQUE(person_id, date)
);

-- Enable RLS
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE config ENABLE ROW LEVEL SECURITY;
ALTER TABLE team ENABLE ROW LEVEL SECURITY;
ALTER TABLE days_off ENABLE ROW LEVEL SECURITY;

-- Anon access policies
CREATE POLICY "Allow all for anon" ON projects FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON templates FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON config FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON team FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON days_off FOR ALL USING (true);
`;
