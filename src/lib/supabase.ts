import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Video, ScheduleConfig, Person, DayOff, AppState } from './types';

// Supabase connection state
let supabaseClient: SupabaseClient | null = null;

// Storage keys
const STORAGE_KEY_URL = 'supabase_url';
const STORAGE_KEY_ANON_KEY = 'supabase_anon_key';

// Check if Supabase is configured
export function isSupabaseConfigured(): boolean {
  const url = localStorage.getItem(STORAGE_KEY_URL);
  const anonKey = localStorage.getItem(STORAGE_KEY_ANON_KEY);
  return !!(url && anonKey);
}

// Get stored credentials
export function getStoredCredentials(): { url: string; anonKey: string } | null {
  const url = localStorage.getItem(STORAGE_KEY_URL);
  const anonKey = localStorage.getItem(STORAGE_KEY_ANON_KEY);
  if (url && anonKey) {
    return { url, anonKey };
  }
  return null;
}

// Initialize Supabase client
export function initSupabase(url: string, anonKey: string): SupabaseClient {
  // Store credentials
  localStorage.setItem(STORAGE_KEY_URL, url);
  localStorage.setItem(STORAGE_KEY_ANON_KEY, anonKey);

  // Create client
  supabaseClient = createClient(url, anonKey);
  return supabaseClient;
}

// Get current client (auto-initialize from stored credentials if needed)
export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseClient) return supabaseClient;

  const credentials = getStoredCredentials();
  if (credentials) {
    supabaseClient = createClient(credentials.url, credentials.anonKey);
    return supabaseClient;
  }

  return null;
}

// Disconnect Supabase
export function disconnectSupabase(): void {
  localStorage.removeItem(STORAGE_KEY_URL);
  localStorage.removeItem(STORAGE_KEY_ANON_KEY);
  supabaseClient = null;
}

// Test connection
export async function testConnection(): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase not configured' };
  }

  try {
    // Try to fetch from videos table (will fail if table doesn't exist, but connection works)
    const { error } = await client.from('videos').select('id').limit(1);

    if (error && error.code === '42P01') {
      // Table doesn't exist - that's okay, connection works
      return { success: true };
    }

    if (error && error.code !== 'PGRST116') {
      // PGRST116 is "no rows" which is fine
      console.error('Supabase test connection error:', error);
      return { success: false, error: error.message };
    }

    console.log('Supabase connection test passed');
    return { success: true };
  } catch (err) {
    console.error('Supabase test connection exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ===== CRUD Operations =====

// Convert Video to database format
function videoToDb(video: Video) {
  return {
    id: video.id,
    number: video.number,
    title: video.title,
    status: video.status,
    video_type: video.videoType,
    is_sponsored: video.isSponsored,
    is_paused: video.isPaused,
    priority: video.priority,
    client_deadline: video.clientDeadline || null,
    phases: video.phases,
    publish_date: video.publishDate || null,
    actual_publish_date: video.actualPublishDate || null,
    notes: video.notes || null,
  };
}

// Convert database format to Video
function dbToVideo(row: Record<string, unknown>): Video {
  return {
    id: row.id as string,
    number: row.number as number,
    title: row.title as string,
    status: row.status as Video['status'],
    videoType: row.video_type as Video['videoType'],
    isSponsored: row.is_sponsored as boolean,
    isPaused: row.is_paused as boolean,
    priority: row.priority as number,
    clientDeadline: row.client_deadline as string | undefined,
    phases: row.phases as Video['phases'],
    publishDate: row.publish_date as string | undefined,
    actualPublishDate: row.actual_publish_date as string | undefined,
    notes: row.notes as string | undefined,
  };
}

// Save all videos
export async function saveVideos(videos: Video[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    console.error('saveVideos: Not connected');
    return { success: false, error: 'Not connected' };
  }

  try {
    const dbVideos = videos.map(videoToDb);
    console.log('Saving videos to Supabase:', dbVideos.length, 'videos');

    // Upsert all videos
    const { error, data } = await client
      .from('videos')
      .upsert(dbVideos, { onConflict: 'id' })
      .select();

    if (error) {
      console.error('saveVideos error:', error);
      throw error;
    }
    console.log('saveVideos success:', data?.length, 'rows affected');
    return { success: true };
  } catch (err) {
    console.error('saveVideos exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Load all videos
export async function loadVideos(): Promise<{ data: Video[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client
      .from('videos')
      .select('*')
      .order('priority', { ascending: true });

    if (error) throw error;
    return { data: data?.map(dbToVideo) || [] };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Save config
export async function saveConfig(config: ScheduleConfig): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const { error } = await client
      .from('config')
      .upsert({
        id: 'default',
        start_date: config.startDate,
        constraints: config.constraints,
      }, { onConflict: 'id' });

    if (error) throw error;
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Load config
export async function loadConfig(): Promise<{ data: Partial<ScheduleConfig> | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client
      .from('config')
      .select('*')
      .eq('id', 'default')
      .maybeSingle(); // Use maybeSingle instead of single to avoid 406 when no rows

    if (error) {
      console.error('loadConfig error:', error);
      throw error;
    }
    if (!data) {
      console.log('loadConfig: no config found');
      return { data: null };
    }

    console.log('loadConfig success');
    return {
      data: {
        startDate: data.start_date,
        constraints: data.constraints,
      },
    };
  } catch (err) {
    console.error('loadConfig exception:', err);
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Save team members
export async function saveTeam(team: Person[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    // Use upsert instead of delete+insert to avoid foreign key issues
    if (team.length > 0) {
      const { error } = await client
        .from('team')
        .upsert(team.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          color: p.color,
        })), { onConflict: 'id' });

      if (error) {
        console.error('Error upserting team:', error);
        throw error;
      }
    }

    console.log('saveTeam success:', team.length, 'members');
    return { success: true };
  } catch (err) {
    console.error('saveTeam exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Load team
export async function loadTeam(): Promise<{ data: Person[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client
      .from('team')
      .select('*');

    if (error) throw error;
    return { data: data as Person[] || [] };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Save days off
export async function saveDaysOff(daysOff: DayOff[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    // First delete all existing days off (use gt instead of neq for serial id)
    const { error: deleteError } = await client.from('days_off').delete().gt('id', 0);
    if (deleteError) {
      console.error('Error deleting days_off:', deleteError);
      // Continue anyway - might be empty table
    }

    // Insert new days off
    if (daysOff.length > 0) {
      const { error } = await client
        .from('days_off')
        .insert(daysOff.map((d) => ({
          person_id: d.personId,
          date: d.date,
          reason: d.reason || null,
        })));

      if (error) {
        console.error('Error inserting days_off:', error);
        throw error;
      }
    }

    console.log('saveDaysOff success:', daysOff.length, 'entries');
    return { success: true };
  } catch (err) {
    console.error('saveDaysOff exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Load days off
export async function loadDaysOff(): Promise<{ data: DayOff[] | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Not connected' };

  try {
    const { data, error } = await client
      .from('days_off')
      .select('*');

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

// Load all data from Supabase
export async function loadFromSupabase(): Promise<{
  data: Partial<AppState> | null;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: 'Supabase not configured' };
  }

  try {
    const [videosResult, configResult, teamResult, daysOffResult] = await Promise.all([
      loadVideos(),
      loadConfig(),
      loadTeam(),
      loadDaysOff(),
    ]);

    // Check for errors
    if (videosResult.error) throw new Error(`Videos: ${videosResult.error}`);
    if (configResult.error) throw new Error(`Config: ${configResult.error}`);
    if (teamResult.error) throw new Error(`Team: ${teamResult.error}`);
    if (daysOffResult.error) throw new Error(`Days off: ${daysOffResult.error}`);

    // If no data found, return null (first-time use)
    if (!videosResult.data?.length && !configResult.data && !teamResult.data?.length) {
      return { data: null };
    }

    // Build partial state from loaded data
    const partialState: Partial<AppState> = {};

    if (videosResult.data && videosResult.data.length > 0) {
      partialState.videos = videosResult.data;
    }

    if (configResult.data || teamResult.data?.length || daysOffResult.data?.length) {
      partialState.config = {
        startDate: configResult.data?.startDate || '2026-01-08',
        constraints: configResult.data?.constraints || ({} as AppState['config']['constraints']),
        team: teamResult.data || [],
        daysOff: daysOffResult.data || [],
      };
    }

    return { data: partialState };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Sync all data to Supabase
export async function syncToSupabase(state: AppState): Promise<{ success: boolean; error?: string }> {
  console.log('syncToSupabase called, configured:', isSupabaseConfigured());

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase not configured' };
  }

  try {
    console.log('Starting sync - videos:', state.videos.length, 'team:', state.config.team.length, 'daysOff:', state.config.daysOff.length);

    // Save team first (days_off has FK to team)
    const teamResult = await saveTeam(state.config.team);
    if (!teamResult.success) {
      throw new Error(`Team: ${teamResult.error}`);
    }

    // Then save the rest in parallel
    const results = await Promise.all([
      saveVideos(state.videos),
      saveConfig(state.config),
      saveDaysOff(state.config.daysOff),
    ]);

    const errors = results.filter((r) => !r.success).map((r) => r.error);
    if (errors.length > 0) {
      console.error('Sync errors:', errors);
      throw new Error(errors.join(', '));
    }

    console.log('syncToSupabase completed successfully');
    return { success: true };
  } catch (err) {
    console.error('syncToSupabase exception:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// Delete a video from Supabase
export async function deleteVideo(videoId: string): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Not connected' };

  try {
    const { error } = await client
      .from('videos')
      .delete()
      .eq('id', videoId);

    if (error) throw error;
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// SQL to create tables (for reference/setup)
export const CREATE_TABLES_SQL = `
-- Videos table
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  video_type TEXT NOT NULL,
  is_sponsored BOOLEAN DEFAULT false,
  is_paused BOOLEAN DEFAULT false,
  priority INTEGER NOT NULL,
  client_deadline TEXT,
  phases JSONB NOT NULL,
  publish_date TEXT,
  actual_publish_date TEXT,
  notes TEXT
);

-- Config table
CREATE TABLE IF NOT EXISTS config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  start_date TEXT NOT NULL,
  constraints JSONB NOT NULL
);

-- Team table
CREATE TABLE IF NOT EXISTS team (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  color TEXT NOT NULL
);

-- Days off table
CREATE TABLE IF NOT EXISTS days_off (
  id SERIAL PRIMARY KEY,
  person_id TEXT REFERENCES team(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  reason TEXT,
  UNIQUE(person_id, date)
);

-- Enable Row Level Security (optional but recommended)
ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE config ENABLE ROW LEVEL SECURITY;
ALTER TABLE team ENABLE ROW LEVEL SECURITY;
ALTER TABLE days_off ENABLE ROW LEVEL SECURITY;

-- Create policies for anonymous access (for anon key)
CREATE POLICY "Allow all for anon" ON videos FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON config FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON team FOR ALL USING (true);
CREATE POLICY "Allow all for anon" ON days_off FOR ALL USING (true);
`;
