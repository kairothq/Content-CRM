import React, { createContext, useContext, useReducer, useEffect, useRef, type ReactNode } from 'react';
import type {
  AppState,
  Video,
  VideoPhase,
  ViewMode,
  ScheduleConfig,
  WhatIfScenario,
  DayOff,
  Person,
  VideoType,
} from './types';
import {
  DEFAULT_CONSTRAINTS,
  createVideo,
  scheduleAllVideos,
} from './scheduler';
import {
  isSupabaseConfigured,
  initSupabase,
  disconnectSupabase,
  loadFromSupabase,
  syncToSupabase,
  testConnection,
  deleteVideo as _deleteVideoFromSupabase, // Reserved for future use
} from './supabase';

// Extended state with Supabase status
interface ExtendedAppState extends AppState {
  supabaseConnected: boolean;
  supabaseLoading: boolean;
  supabaseError: string | null;
  lastSynced: string | null;
}

// Initial team
const initialTeam: Person[] = [
  { id: 'creator-1', name: 'You', role: 'creator', color: '#e8ff47' },
  { id: 'editor-1', name: 'Lucky', role: 'editor', color: '#70a1ff' },
];

// Initial days off - Jan 14 off for creator
const initialDaysOff: DayOff[] = [
  { personId: 'creator-1', date: '2026-01-14', reason: 'Day off' },
];

// Initial config - Today is Jan 8, 2026 (Thursday)
const initialConfig: ScheduleConfig = {
  startDate: '2026-01-08', // Jan 8, 2026 - Video 1 script starts
  constraints: DEFAULT_CONSTRAINTS,
  team: initialTeam,
  daysOff: initialDaysOff,
};

// Create test videos - Video 1 & 2 need scripting before Saturday Jan 11
const testVideos = [
  createVideo(1, {
    title: 'Video 1',
    videoType: 'personal'
  }),
  createVideo(2, {
    title: 'Video 2',
    videoType: 'personal'
  }),
  createVideo(3, {
    title: 'Video 3 (Client)',
    videoType: 'client',
    clientDeadline: '2026-01-30' // Must be done by Jan 30
  }),
  createVideo(4, {
    title: 'Video 4',
    videoType: 'personal'
  }),
  createVideo(5, {
    title: 'Video 5 (Sponsored)',
    videoType: 'personal',
    isSponsored: true
  }),
];

// Schedule them
const scheduledVideos = scheduleAllVideos(testVideos, initialConfig);

// Set Video 0 as published baseline (published yesterday Jan 7)
const video0: Video = {
  ...createVideo(0, { title: 'Video 0 (Published)', videoType: 'personal', priority: 0 }),
  status: 'published',
  actualPublishDate: '2026-01-07',
};

const initialState: ExtendedAppState = {
  config: initialConfig,
  videos: [video0, ...scheduledVideos],
  currentView: 'dashboard',
  selectedVideoId: null,
  scenarios: [],
  activeScenarioId: null,
  supabaseConnected: isSupabaseConfigured(),
  supabaseLoading: false,
  supabaseError: null,
  lastSynced: null,
};

// Actions
type Action =
  | { type: 'SET_VIEW'; payload: ViewMode }
  | { type: 'SELECT_VIDEO'; payload: string | null }
  | { type: 'UPDATE_VIDEO'; payload: Video }
  | { type: 'UPDATE_VIDEO_STATUS'; payload: { id: string; status: Video['status'] } }
  | { type: 'ADD_VIDEO'; payload: { isSponsored: boolean; videoType: VideoType; title?: string; clientDeadline?: string } }
  | { type: 'REMOVE_VIDEO'; payload: string }
  | { type: 'UPDATE_CONFIG'; payload: Partial<ScheduleConfig> }
  | { type: 'ADD_DAY_OFF'; payload: DayOff }
  | { type: 'REMOVE_DAY_OFF'; payload: { personId: string; date: string } }
  | { type: 'ADD_TEAM_MEMBER'; payload: Person }
  | { type: 'REMOVE_TEAM_MEMBER'; payload: string }
  | { type: 'RESCHEDULE_ALL' }
  | { type: 'ADD_SCENARIO'; payload: WhatIfScenario }
  | { type: 'REMOVE_SCENARIO'; payload: string }
  | { type: 'SET_ACTIVE_SCENARIO'; payload: string | null }
  | { type: 'PUBLISH_VIDEO'; payload: { id: string; date: string } }
  | { type: 'MOVE_VIDEO_STATUS'; payload: { videoId: string; newStatus: Video['status'] } }
  | { type: 'TOGGLE_PAUSE_VIDEO'; payload: string }
  | { type: 'SWAP_VIDEO_PRIORITY'; payload: { videoId1: string; videoId2: string } }
  | { type: 'UPDATE_PHASE'; payload: { videoId: string; phaseName: keyof Video['phases']; updates: Partial<VideoPhase> } }
  // Supabase actions
  | { type: 'SUPABASE_CONNECT'; payload: { url: string; anonKey: string } }
  | { type: 'SUPABASE_DISCONNECT' }
  | { type: 'SUPABASE_LOADING'; payload: boolean }
  | { type: 'SUPABASE_ERROR'; payload: string | null }
  | { type: 'SUPABASE_SYNCED' }
  | { type: 'LOAD_FROM_SUPABASE'; payload: Partial<AppState> };

function reducer(state: ExtendedAppState, action: Action): ExtendedAppState {
  switch (action.type) {
    case 'SET_VIEW':
      return { ...state, currentView: action.payload };

    case 'SELECT_VIDEO':
      return { ...state, selectedVideoId: action.payload };

    case 'UPDATE_VIDEO': {
      const videos = state.videos.map((v) =>
        v.id === action.payload.id ? action.payload : v
      );
      return { ...state, videos };
    }

    case 'UPDATE_VIDEO_STATUS': {
      const videos = state.videos.map((v) =>
        v.id === action.payload.id ? { ...v, status: action.payload.status } : v
      );
      return { ...state, videos };
    }

    case 'ADD_VIDEO': {
      const maxNumber = Math.max(...state.videos.map((v) => v.number));
      const newVideo = createVideo(maxNumber + 1, {
        isSponsored: action.payload.isSponsored,
        videoType: action.payload.videoType,
        title: action.payload.title,
        clientDeadline: action.payload.clientDeadline,
      });
      const allVideos = [...state.videos, newVideo];

      // Reschedule non-published videos
      const publishedVideos = allVideos.filter((v) => v.status === 'published');
      const unpublishedVideos = allVideos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, state.config);

      return { ...state, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'REMOVE_VIDEO': {
      const videos = state.videos.filter((v) => v.id !== action.payload);
      return { ...state, videos };
    }

    case 'UPDATE_CONFIG': {
      const config = { ...state.config, ...action.payload };

      // Reschedule if constraints changed
      if (action.payload.constraints || action.payload.daysOff) {
        const publishedVideos = state.videos.filter((v) => v.status === 'published');
        const unpublishedVideos = state.videos.filter((v) => v.status !== 'published');
        const rescheduled = scheduleAllVideos(unpublishedVideos, config);
        return { ...state, config, videos: [...publishedVideos, ...rescheduled] };
      }

      return { ...state, config };
    }

    case 'ADD_DAY_OFF': {
      const daysOff = [...state.config.daysOff, action.payload];
      const config = { ...state.config, daysOff };

      // Reschedule
      const publishedVideos = state.videos.filter((v) => v.status === 'published');
      const unpublishedVideos = state.videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, config);

      return { ...state, config, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'REMOVE_DAY_OFF': {
      const daysOff = state.config.daysOff.filter(
        (d) => !(d.personId === action.payload.personId && d.date === action.payload.date)
      );
      const config = { ...state.config, daysOff };

      // Reschedule
      const publishedVideos = state.videos.filter((v) => v.status === 'published');
      const unpublishedVideos = state.videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, config);

      return { ...state, config, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'ADD_TEAM_MEMBER': {
      const team = [...state.config.team, action.payload];
      return { ...state, config: { ...state.config, team } };
    }

    case 'REMOVE_TEAM_MEMBER': {
      const team = state.config.team.filter((p) => p.id !== action.payload);
      const daysOff = state.config.daysOff.filter((d) => d.personId !== action.payload);
      return { ...state, config: { ...state.config, team, daysOff } };
    }

    case 'RESCHEDULE_ALL': {
      const publishedVideos = state.videos.filter((v) => v.status === 'published');
      const unpublishedVideos = state.videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, state.config);
      return { ...state, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'ADD_SCENARIO':
      return { ...state, scenarios: [...state.scenarios, action.payload] };

    case 'REMOVE_SCENARIO':
      return {
        ...state,
        scenarios: state.scenarios.filter((s) => s.id !== action.payload),
        activeScenarioId:
          state.activeScenarioId === action.payload ? null : state.activeScenarioId,
      };

    case 'SET_ACTIVE_SCENARIO':
      return { ...state, activeScenarioId: action.payload };

    case 'PUBLISH_VIDEO': {
      const videos = state.videos.map((v) =>
        v.id === action.payload.id
          ? { ...v, status: 'published' as const, actualPublishDate: action.payload.date }
          : v
      );

      // Reschedule remaining
      const publishedVideos = videos.filter((v) => v.status === 'published');
      const unpublishedVideos = videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, state.config);

      return { ...state, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'MOVE_VIDEO_STATUS': {
      const videos = state.videos.map((v) =>
        v.id === action.payload.videoId
          ? { ...v, status: action.payload.newStatus }
          : v
      );
      return { ...state, videos };
    }

    case 'TOGGLE_PAUSE_VIDEO': {
      const videos = state.videos.map((v) =>
        v.id === action.payload ? { ...v, isPaused: !v.isPaused } : v
      );

      // Reschedule non-published, non-paused videos
      const publishedVideos = videos.filter((v) => v.status === 'published');
      const pausedVideos = videos.filter((v) => v.isPaused && v.status !== 'published');
      const activeVideos = videos.filter((v) => !v.isPaused && v.status !== 'published');
      const rescheduled = scheduleAllVideos(activeVideos, state.config);

      return { ...state, videos: [...publishedVideos, ...pausedVideos, ...rescheduled] };
    }

    case 'SWAP_VIDEO_PRIORITY': {
      const { videoId1, videoId2 } = action.payload;
      const video1 = state.videos.find((v) => v.id === videoId1);
      const video2 = state.videos.find((v) => v.id === videoId2);

      if (!video1 || !video2) return state;

      const priority1 = video1.priority;
      const priority2 = video2.priority;

      const videos = state.videos.map((v) => {
        if (v.id === videoId1) return { ...v, priority: priority2 };
        if (v.id === videoId2) return { ...v, priority: priority1 };
        return v;
      });

      // Reschedule with new priorities
      const publishedVideos = videos.filter((v) => v.status === 'published');
      const unpublishedVideos = videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, state.config);

      return { ...state, videos: [...publishedVideos, ...rescheduled] };
    }

    case 'UPDATE_PHASE': {
      const { videoId, phaseName, updates } = action.payload;
      const videos = state.videos.map((v) => {
        if (v.id !== videoId) return v;
        return {
          ...v,
          phases: {
            ...v.phases,
            [phaseName]: {
              ...v.phases[phaseName],
              ...updates,
              isManualOverride: true, // Mark as manually overridden
            },
          },
        };
      });

      // Reschedule (manual overrides will be preserved)
      const publishedVideos = videos.filter((v) => v.status === 'published');
      const unpublishedVideos = videos.filter((v) => v.status !== 'published');
      const rescheduled = scheduleAllVideos(unpublishedVideos, state.config);

      return { ...state, videos: [...publishedVideos, ...rescheduled] };
    }

    // Supabase actions
    case 'SUPABASE_CONNECT': {
      // Note: initSupabase is called in connectSupabase function before dispatch
      return { ...state, supabaseConnected: true, supabaseError: null };
    }

    case 'SUPABASE_DISCONNECT': {
      disconnectSupabase();
      return { ...state, supabaseConnected: false, supabaseError: null, lastSynced: null };
    }

    case 'SUPABASE_LOADING':
      return { ...state, supabaseLoading: action.payload };

    case 'SUPABASE_ERROR':
      return { ...state, supabaseError: action.payload, supabaseLoading: false };

    case 'SUPABASE_SYNCED':
      return { ...state, lastSynced: new Date().toISOString(), supabaseError: null };

    case 'LOAD_FROM_SUPABASE': {
      const loaded = action.payload;
      const newConfig = loaded.config
        ? { ...state.config, ...loaded.config }
        : state.config;
      const newVideos = loaded.videos || state.videos;

      return {
        ...state,
        config: newConfig,
        videos: newVideos,
        supabaseLoading: false,
      };
    }

    default:
      return state;
  }
}

// Context
const AppContext = createContext<{
  state: ExtendedAppState;
  dispatch: React.Dispatch<Action>;
  connectSupabase: (url: string, anonKey: string) => Promise<boolean>;
  disconnectSupabaseConnection: () => void;
  syncNow: () => Promise<void>;
} | null>(null);

// Provider
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedStateRef = useRef<string>('');
  const isMountedRef = useRef(true);

  // Auto-load from Supabase on mount if connected
  useEffect(() => {
    isMountedRef.current = true;

    if (isSupabaseConfigured()) {
      dispatch({ type: 'SUPABASE_LOADING', payload: true });
      loadFromSupabase().then((result) => {
        if (!isMountedRef.current) return;
        if (result.error) {
          dispatch({ type: 'SUPABASE_ERROR', payload: result.error });
        } else if (result.data) {
          dispatch({ type: 'LOAD_FROM_SUPABASE', payload: result.data });
          dispatch({ type: 'SUPABASE_SYNCED' });
        } else {
          dispatch({ type: 'SUPABASE_LOADING', payload: false });
        }
      });
    }

    return () => {
      isMountedRef.current = false;
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, []);

  // Auto-sync to Supabase on state changes (debounced)
  useEffect(() => {
    if (!state.supabaseConnected || state.supabaseLoading) return;

    // Create a hash of relevant state to detect changes
    const stateHash = JSON.stringify({
      videos: state.videos,
      config: state.config,
    });

    // Skip if state hasn't changed
    if (stateHash === lastSyncedStateRef.current) return;

    // Debounce sync
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(() => {
      lastSyncedStateRef.current = stateHash;
      syncToSupabase(state).then((result) => {
        if (!isMountedRef.current) return;
        if (result.error) {
          console.error('Supabase sync error:', result.error);
        } else {
          dispatch({ type: 'SUPABASE_SYNCED' });
        }
      });
    }, 1000); // Wait 1 second after last change before syncing
  }, [state.videos, state.config, state.supabaseConnected, state.supabaseLoading]);

  // Connect to Supabase
  const connectSupabase = async (url: string, anonKey: string): Promise<boolean> => {
    dispatch({ type: 'SUPABASE_LOADING', payload: true });

    // Initialize client BEFORE updating state
    initSupabase(url, anonKey);
    dispatch({ type: 'SUPABASE_CONNECT', payload: { url, anonKey } });

    const result = await testConnection();
    if (!result.success) {
      dispatch({ type: 'SUPABASE_ERROR', payload: result.error || 'Connection failed' });
      dispatch({ type: 'SUPABASE_DISCONNECT' });
      return false;
    }

    // Try to load existing data
    const loadResult = await loadFromSupabase();
    console.log('Load from Supabase result:', loadResult);

    if (loadResult.error) {
      console.error('Load error:', loadResult.error);
      // Connection works but load failed - might be first time, sync current state
      console.log('Syncing current state to Supabase...');
      const syncResult = await syncToSupabase(state);
      console.log('Sync result:', syncResult);
      dispatch({ type: 'SUPABASE_LOADING', payload: false });
    } else if (loadResult.data && Object.keys(loadResult.data).length > 0) {
      console.log('Loading data from Supabase:', loadResult.data);
      dispatch({ type: 'LOAD_FROM_SUPABASE', payload: loadResult.data });
    } else {
      // No data in Supabase - sync current state
      console.log('No data in Supabase, syncing current state...');
      const syncResult = await syncToSupabase(state);
      console.log('Initial sync result:', syncResult);
      dispatch({ type: 'SUPABASE_LOADING', payload: false });
    }

    dispatch({ type: 'SUPABASE_SYNCED' });
    return true;
  };

  // Disconnect from Supabase
  const disconnectSupabaseConnection = () => {
    dispatch({ type: 'SUPABASE_DISCONNECT' });
  };

  // Manual sync
  const syncNow = async () => {
    if (!state.supabaseConnected) return;
    dispatch({ type: 'SUPABASE_LOADING', payload: true });
    const result = await syncToSupabase(state);
    if (result.error) {
      dispatch({ type: 'SUPABASE_ERROR', payload: result.error });
    } else {
      dispatch({ type: 'SUPABASE_SYNCED' });
    }
    dispatch({ type: 'SUPABASE_LOADING', payload: false });
  };

  return (
    <AppContext.Provider value={{ state, dispatch, connectSupabase, disconnectSupabaseConnection, syncNow }}>
      {children}
    </AppContext.Provider>
  );
}

// Hook
export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}

// Convenience hooks
export function useVideos() {
  const { state } = useApp();
  return state.videos;
}

export function useConfig() {
  const { state } = useApp();
  return state.config;
}

export function useCurrentView() {
  const { state, dispatch } = useApp();
  return {
    view: state.currentView,
    setView: (view: ViewMode) => dispatch({ type: 'SET_VIEW', payload: view }),
  };
}

export function useSupabase() {
  const { state, connectSupabase, disconnectSupabaseConnection, syncNow } = useApp();
  return {
    connected: state.supabaseConnected,
    loading: state.supabaseLoading,
    error: state.supabaseError,
    lastSynced: state.lastSynced,
    connect: connectSupabase,
    disconnect: disconnectSupabaseConnection,
    sync: syncNow,
  };
}
