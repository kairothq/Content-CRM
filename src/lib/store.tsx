import React, { createContext, useContext, useReducer, useEffect, useRef, type ReactNode } from 'react';
import type {
  AppState,
  Project,
  ProjectPhase,
  ViewMode,
  ScheduleConfig,
  WhatIfScenario,
  DayOff,
  Person,
  WorkflowTemplate,
} from './types';
import {
  DEFAULT_VIDEO_TEMPLATE,
  createProject,
  scheduleAllProjects,
} from './scheduler';
import {
  isSupabaseConfigured,
  initSupabase,
  disconnectSupabase,
  loadFromSupabase,
  syncToSupabase,
  testConnection,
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
  { id: 'creator-1', name: 'You', color: '#e8ff47', workDays: [1, 2, 3, 4, 5, 6] },
  { id: 'editor-1', name: 'Lucky', color: '#70a1ff', workDays: [1, 2, 3, 4, 5] },
];

// Set default assignees on the template
const defaultTemplate: WorkflowTemplate = {
  ...DEFAULT_VIDEO_TEMPLATE,
  phases: DEFAULT_VIDEO_TEMPLATE.phases.map((p) => {
    // Script, Shoot, Review -> creator; Storyboard, Edit, Polish -> editor
    const creatorPhases = ['Script', 'Shoot', 'Review'];
    return {
      ...p,
      defaultAssigneeId: creatorPhases.includes(p.name) ? 'creator-1' : 'editor-1',
    };
  }),
};

// Initial days off
const initialDaysOff: DayOff[] = [
  { personId: 'creator-1', date: '2026-01-14', reason: 'Day off' },
];

// Initial config
const initialConfig: ScheduleConfig = {
  startDate: '2026-01-08',
  team: initialTeam,
  daysOff: initialDaysOff,
  templates: [defaultTemplate],
  publishWindowDays: 7,
  targetBufferVideos: 2,
};

// Create test projects using the default template
const testProjects = [
  createProject(1, defaultTemplate, initialTeam, { title: 'Project 1', projectType: 'personal' }),
  createProject(2, defaultTemplate, initialTeam, { title: 'Project 2', projectType: 'personal' }),
  createProject(3, defaultTemplate, initialTeam, { title: 'Project 3 (Client)', projectType: 'client', deadline: '2026-01-30' }),
  createProject(4, defaultTemplate, initialTeam, { title: 'Project 4', projectType: 'personal' }),
  createProject(5, defaultTemplate, initialTeam, { title: 'Project 5 (Sponsored)', projectType: 'personal', isSponsored: true }),
];

// Schedule them
const scheduledProjects = scheduleAllProjects(testProjects, initialConfig);

// Published baseline project
const project0: Project = {
  ...createProject(0, defaultTemplate, initialTeam, { title: 'Project 0 (Published)', projectType: 'personal', priority: 0 }),
  status: 'published',
  actualPublishDate: '2026-01-07',
};

const initialState: ExtendedAppState = {
  config: initialConfig,
  projects: [project0, ...scheduledProjects],
  currentView: 'dashboard',
  selectedProjectId: null,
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
  | { type: 'SELECT_PROJECT'; payload: string | null }
  | { type: 'UPDATE_PROJECT'; payload: Project }
  | { type: 'UPDATE_PROJECT_STATUS'; payload: { id: string; status: Project['status'] } }
  | { type: 'ADD_PROJECT'; payload: { templateId?: string; isSponsored?: boolean; projectType?: string; title?: string; deadline?: string; phases?: ProjectPhase[] } }
  | { type: 'REMOVE_PROJECT'; payload: string }
  | { type: 'UPDATE_CONFIG'; payload: Partial<ScheduleConfig> }
  | { type: 'ADD_DAY_OFF'; payload: DayOff }
  | { type: 'REMOVE_DAY_OFF'; payload: { personId: string; date: string } }
  | { type: 'ADD_TEAM_MEMBER'; payload: Person }
  | { type: 'REMOVE_TEAM_MEMBER'; payload: string }
  | { type: 'UPDATE_TEAM_MEMBER'; payload: Person }
  | { type: 'RESCHEDULE_ALL' }
  | { type: 'ADD_SCENARIO'; payload: WhatIfScenario }
  | { type: 'REMOVE_SCENARIO'; payload: string }
  | { type: 'SET_ACTIVE_SCENARIO'; payload: string | null }
  | { type: 'PUBLISH_PROJECT'; payload: { id: string; date: string } }
  | { type: 'MOVE_PROJECT_STATUS'; payload: { projectId: string; newStatus: Project['status'] } }
  | { type: 'TOGGLE_PAUSE_PROJECT'; payload: string }
  | { type: 'SWAP_PROJECT_PRIORITY'; payload: { projectId1: string; projectId2: string } }
  | { type: 'UPDATE_PHASE'; payload: { projectId: string; phaseName: string; updates: Partial<ProjectPhase> } }
  | { type: 'ADD_TEMPLATE'; payload: WorkflowTemplate }
  | { type: 'UPDATE_TEMPLATE'; payload: WorkflowTemplate }
  | { type: 'REMOVE_TEMPLATE'; payload: string }
  // Supabase actions
  | { type: 'SUPABASE_CONNECT'; payload: { url: string; anonKey: string } }
  | { type: 'SUPABASE_DISCONNECT' }
  | { type: 'SUPABASE_LOADING'; payload: boolean }
  | { type: 'SUPABASE_ERROR'; payload: string | null }
  | { type: 'SUPABASE_SYNCED' }
  | { type: 'LOAD_FROM_SUPABASE'; payload: Partial<AppState> };

function reschedule(projects: Project[], config: ScheduleConfig): Project[] {
  const published = projects.filter((p) => p.status === 'published');
  const unpublished = projects.filter((p) => p.status !== 'published');
  return [...published, ...scheduleAllProjects(unpublished, config)];
}

function reducer(state: ExtendedAppState, action: Action): ExtendedAppState {
  switch (action.type) {
    case 'SET_VIEW':
      return { ...state, currentView: action.payload };

    case 'SELECT_PROJECT':
      return { ...state, selectedProjectId: action.payload };

    case 'UPDATE_PROJECT': {
      const projects = state.projects.map((p) =>
        p.id === action.payload.id ? action.payload : p
      );
      return { ...state, projects };
    }

    case 'UPDATE_PROJECT_STATUS': {
      const projects = state.projects.map((p) =>
        p.id === action.payload.id ? { ...p, status: action.payload.status } : p
      );
      return { ...state, projects };
    }

    case 'ADD_PROJECT': {
      const template = state.config.templates.find((t) => t.id === action.payload.templateId) || state.config.templates[0];
      if (!template) return state;

      const maxNumber = state.projects.length > 0 ? Math.max(...state.projects.map((p) => p.number)) : 0;
      const newProject = createProject(maxNumber + 1, template, state.config.team, {
        isSponsored: action.payload.isSponsored,
        projectType: action.payload.projectType,
        title: action.payload.title,
        deadline: action.payload.deadline,
      });

      // If custom phases provided, override
      if (action.payload.phases) {
        newProject.phases = action.payload.phases;
      }

      const allProjects = [...state.projects, newProject];
      return { ...state, projects: reschedule(allProjects, state.config) };
    }

    case 'REMOVE_PROJECT': {
      const projects = state.projects.filter((p) => p.id !== action.payload);
      return { ...state, projects };
    }

    case 'UPDATE_CONFIG': {
      const config = { ...state.config, ...action.payload };
      if (action.payload.daysOff || action.payload.team || action.payload.templates) {
        return { ...state, config, projects: reschedule(state.projects, config) };
      }
      return { ...state, config };
    }

    case 'ADD_DAY_OFF': {
      const daysOff = [...state.config.daysOff, action.payload];
      const config = { ...state.config, daysOff };
      return { ...state, config, projects: reschedule(state.projects, config) };
    }

    case 'REMOVE_DAY_OFF': {
      const daysOff = state.config.daysOff.filter(
        (d) => !(d.personId === action.payload.personId && d.date === action.payload.date)
      );
      const config = { ...state.config, daysOff };
      return { ...state, config, projects: reschedule(state.projects, config) };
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

    case 'UPDATE_TEAM_MEMBER': {
      const team = state.config.team.map((p) =>
        p.id === action.payload.id ? action.payload : p
      );
      const config = { ...state.config, team };
      return { ...state, config, projects: reschedule(state.projects, config) };
    }

    case 'RESCHEDULE_ALL':
      return { ...state, projects: reschedule(state.projects, state.config) };

    case 'ADD_SCENARIO':
      return { ...state, scenarios: [...state.scenarios, action.payload] };

    case 'REMOVE_SCENARIO':
      return {
        ...state,
        scenarios: state.scenarios.filter((s) => s.id !== action.payload),
        activeScenarioId: state.activeScenarioId === action.payload ? null : state.activeScenarioId,
      };

    case 'SET_ACTIVE_SCENARIO':
      return { ...state, activeScenarioId: action.payload };

    case 'PUBLISH_PROJECT': {
      const projects = state.projects.map((p) =>
        p.id === action.payload.id
          ? { ...p, status: 'published' as const, actualPublishDate: action.payload.date }
          : p
      );
      return { ...state, projects: reschedule(projects, state.config) };
    }

    case 'MOVE_PROJECT_STATUS': {
      const projects = state.projects.map((p) =>
        p.id === action.payload.projectId ? { ...p, status: action.payload.newStatus } : p
      );
      return { ...state, projects };
    }

    case 'TOGGLE_PAUSE_PROJECT': {
      const projects = state.projects.map((p) =>
        p.id === action.payload ? { ...p, isPaused: !p.isPaused } : p
      );
      return { ...state, projects: reschedule(projects, state.config) };
    }

    case 'SWAP_PROJECT_PRIORITY': {
      const { projectId1, projectId2 } = action.payload;
      const p1 = state.projects.find((p) => p.id === projectId1);
      const p2 = state.projects.find((p) => p.id === projectId2);
      if (!p1 || !p2) return state;

      const projects = state.projects.map((p) => {
        if (p.id === projectId1) return { ...p, priority: p2.priority };
        if (p.id === projectId2) return { ...p, priority: p1.priority };
        return p;
      });
      return { ...state, projects: reschedule(projects, state.config) };
    }

    case 'UPDATE_PHASE': {
      const { projectId, phaseName, updates } = action.payload;
      const projects = state.projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          phases: p.phases.map((ph) =>
            ph.name === phaseName
              ? { ...ph, ...updates, isManualOverride: true }
              : ph
          ),
        };
      });
      return { ...state, projects: reschedule(projects, state.config) };
    }

    case 'ADD_TEMPLATE': {
      const templates = [...state.config.templates, action.payload];
      return { ...state, config: { ...state.config, templates } };
    }

    case 'UPDATE_TEMPLATE': {
      const templates = state.config.templates.map((t) =>
        t.id === action.payload.id ? action.payload : t
      );
      return { ...state, config: { ...state.config, templates } };
    }

    case 'REMOVE_TEMPLATE': {
      const templates = state.config.templates.filter((t) => t.id !== action.payload);
      return { ...state, config: { ...state.config, templates } };
    }

    // Supabase actions
    case 'SUPABASE_CONNECT':
      return { ...state, supabaseConnected: true, supabaseError: null };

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
      const newConfig = loaded.config ? { ...state.config, ...loaded.config } : state.config;
      const newProjects = loaded.projects || state.projects;
      return { ...state, config: newConfig, projects: newProjects, supabaseLoading: false };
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

  // Auto-load from Supabase on mount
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
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, []);

  // Auto-sync to Supabase on state changes (debounced)
  useEffect(() => {
    if (!state.supabaseConnected || state.supabaseLoading) return;
    const stateHash = JSON.stringify({ projects: state.projects, config: state.config });
    if (stateHash === lastSyncedStateRef.current) return;
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);

    syncTimeoutRef.current = setTimeout(() => {
      lastSyncedStateRef.current = stateHash;
      syncToSupabase(state).then((result) => {
        if (!isMountedRef.current) return;
        if (result.error) console.error('Supabase sync error:', result.error);
        else dispatch({ type: 'SUPABASE_SYNCED' });
      });
    }, 1000);
  }, [state.projects, state.config, state.supabaseConnected, state.supabaseLoading]);

  const connectSupabase = async (url: string, anonKey: string): Promise<boolean> => {
    dispatch({ type: 'SUPABASE_LOADING', payload: true });
    initSupabase(url, anonKey);
    dispatch({ type: 'SUPABASE_CONNECT', payload: { url, anonKey } });

    const result = await testConnection();
    if (!result.success) {
      dispatch({ type: 'SUPABASE_ERROR', payload: result.error || 'Connection failed' });
      dispatch({ type: 'SUPABASE_DISCONNECT' });
      return false;
    }

    const loadResult = await loadFromSupabase();
    if (loadResult.error) {
      const syncResult = await syncToSupabase(state);
      console.log('Initial sync result:', syncResult);
      dispatch({ type: 'SUPABASE_LOADING', payload: false });
    } else if (loadResult.data && Object.keys(loadResult.data).length > 0) {
      dispatch({ type: 'LOAD_FROM_SUPABASE', payload: loadResult.data });
    } else {
      await syncToSupabase(state);
      dispatch({ type: 'SUPABASE_LOADING', payload: false });
    }

    dispatch({ type: 'SUPABASE_SYNCED' });
    return true;
  };

  const disconnectSupabaseConnection = () => {
    dispatch({ type: 'SUPABASE_DISCONNECT' });
  };

  const syncNow = async () => {
    if (!state.supabaseConnected) return;
    dispatch({ type: 'SUPABASE_LOADING', payload: true });
    const result = await syncToSupabase(state);
    if (result.error) dispatch({ type: 'SUPABASE_ERROR', payload: result.error });
    else dispatch({ type: 'SUPABASE_SYNCED' });
    dispatch({ type: 'SUPABASE_LOADING', payload: false });
  };

  return (
    <AppContext.Provider value={{ state, dispatch, connectSupabase, disconnectSupabaseConnection, syncNow }}>
      {children}
    </AppContext.Provider>
  );
}

// Hooks
export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}

export function useProjects() {
  const { state } = useApp();
  return state.projects;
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
