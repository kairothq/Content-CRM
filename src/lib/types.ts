// Core types for Content Pipeline Planner

export type VideoStatus =
  | 'idea'
  | 'scripting'
  | 'script_done'
  | 'storyboarding'
  | 'storyboard_review'
  | 'ready_to_shoot'
  | 'shooting'
  | 'shot_done'
  | 'editing'
  | 'edit_review'
  | 'polishing'
  | 'ready'
  | 'published';

export type PersonRole = 'creator' | 'editor';

export interface Person {
  id: string;
  name: string;
  role: PersonRole;
  color: string;
}

export interface DayOff {
  personId: string;
  date: string; // ISO date string
  reason?: string;
}

export interface VideoPhase {
  name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  assignee: PersonRole;
  startDate?: string;
  endDate?: string;
  durationDays: number; // Supports decimals like 0.5, 0.3
  isManualOverride?: boolean; // If true, scheduler won't auto-adjust this phase
  manualShootDay?: number; // Override default shoot day (0-6)
  dependsOn?: string[]; // phase names this depends on
}

export type VideoType = 'personal' | 'client';

export interface Video {
  id: string;
  number: number;
  title: string;
  status: VideoStatus;
  videoType: VideoType;
  isSponsored: boolean;
  isPaused: boolean; // If true, video is on hold
  priority: number; // Lower number = higher priority, used for ordering
  clientDeadline?: string; // Hard deadline for client videos
  phases: {
    script: VideoPhase;
    storyboard: VideoPhase;
    shoot: VideoPhase;
    edit: VideoPhase;
    polish: VideoPhase;
    review: VideoPhase;
  };
  publishDate?: string;
  actualPublishDate?: string;
  notes?: string;
}

export interface ScheduleConstraints {
  // Shoot constraints
  shootDays: number[]; // 0 = Sunday, 6 = Saturday
  maxVideosPerShoot: number;

  // Phase durations (supports decimals)
  scriptDays: number;
  storyboardDays: number;
  editDays: number;
  polishDays: number;
  reviewDays: number;

  // Parallel processing
  storyboardCanOverlapScript: boolean; // Storyboard can start same day as script ends
  editorCanOverlapWithCreator: boolean;
  editorCanOverlapWithSelf: boolean; // Editor can work on multiple videos

  // Publishing constraints
  publishWindowDays: number; // 7-day rolling window
  targetBufferVideos: number;

  // Work days
  creatorWorkDays: number[]; // which days creator works
  editorWorkDays: number[]; // which days editor works
}

export interface ScheduleConfig {
  startDate: string;
  constraints: ScheduleConstraints;
  team: Person[];
  daysOff: DayOff[];
}

export interface BufferStatus {
  videosReady: number;
  videosInPipeline: number;
  daysUntilDeadline: number;
  safetyLevel: 'safe' | 'warning' | 'danger';
  nextPublishWindow: {
    start: string;
    end: string;
  };
  projectedReadyDate?: string;
}

export interface ResourceAllocation {
  date: string;
  person: Person;
  videoId: string;
  phase: string;
  utilization: number; // 0-100
}

export interface ScheduleConflict {
  type: 'overlap' | 'missed_deadline' | 'idle_time' | 'constraint_violation';
  severity: 'error' | 'warning' | 'info';
  message: string;
  affectedVideos: string[];
  affectedPersons: string[];
  date: string;
}

export interface WhatIfScenario {
  id: string;
  name: string;
  description: string;
  changes: ScenarioChange[];
  impact?: ScenarioImpact;
}

export type ScenarioChange =
  | { type: 'day_off'; personId: string; date: string }
  | { type: 'early_publish'; videoId: string; newDate: string }
  | { type: 'add_editor'; editor: Person }
  | { type: 'change_cadence'; newCadenceDays: number }
  | { type: 'skip_video'; videoId: string }
  | { type: 'add_video'; insertAfter: string; isSponsored: boolean };

export interface ScenarioImpact {
  bufferChange: number;
  deadlinesAffected: { videoId: string; oldDate: string; newDate: string }[];
  conflicts: ScheduleConflict[];
  recommendation: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  category: 'script' | 'storyboard' | 'shoot' | 'edit' | 'polish' | 'review' | 'publish' | 'analysis';
  videoId?: string;
  personId?: string;
  color: string;
}

// View types
export type ViewMode = 'dashboard' | 'pipeline' | 'calendar' | 'timeline' | 'simulator' | 'resources' | 'settings';

// Store state
export interface AppState {
  config: ScheduleConfig;
  videos: Video[];
  currentView: ViewMode;
  selectedVideoId: string | null;
  scenarios: WhatIfScenario[];
  activeScenarioId: string | null;
}
