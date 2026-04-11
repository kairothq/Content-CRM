// Core types for Content Pipeline Planner

// ===== Workflow Templates =====

export interface PhaseConstraints {
  allowedDays?: number[];   // 0=Sun..6=Sat — phase can only happen on these days
  maxParallel?: number;     // max concurrent projects in this phase across all projects
}

export interface TemplatePhase {
  name: string;
  defaultDuration: number;          // days (supports decimals like 0.5)
  defaultAssigneeId?: string;       // team member ID
  dependsOn: string[];              // phase names that must finish first
  constraints?: PhaseConstraints;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  phases: TemplatePhase[];
}

// ===== Team =====

export interface Person {
  id: string;
  name: string;
  color: string;
  workDays: number[];   // e.g. [1,2,3,4,5] for Mon-Fri
}

export interface DayOff {
  personId: string;
  date: string;
  reason?: string;
}

// ===== Projects =====

export type ProjectStatus = 'active' | 'paused' | 'completed' | 'published';

export interface ProjectPhase {
  name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  assigneeId: string;               // team member ID
  startDate?: string;
  endDate?: string;
  durationDays: number;
  dependsOn: string[];
  constraints?: PhaseConstraints;
  isManualOverride?: boolean;
}

export interface Project {
  id: string;
  number: number;
  title: string;
  templateId?: string;
  status: ProjectStatus;
  projectType: string;              // 'personal' | 'client' or custom
  isSponsored: boolean;
  isPaused: boolean;
  priority: number;
  deadline?: string;
  phases: ProjectPhase[];           // ordered array
  publishDate?: string;
  actualPublishDate?: string;
  notes?: string;
}

// ===== Config =====

export interface ScheduleConfig {
  startDate: string;
  team: Person[];
  daysOff: DayOff[];
  templates: WorkflowTemplate[];
  publishWindowDays: number;
  targetBufferVideos: number;
}

// ===== Scheduling Results =====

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
  projectId: string;
  phase: string;
  utilization: number;
}

export interface ScheduleConflict {
  type: 'overlap' | 'missed_deadline' | 'idle_time' | 'constraint_violation';
  severity: 'error' | 'warning' | 'info';
  message: string;
  affectedProjects: string[];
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
  | { type: 'early_publish'; projectId: string; newDate: string }
  | { type: 'add_member'; member: Person }
  | { type: 'skip_project'; projectId: string }
  | { type: 'add_project'; insertAfter: string; templateId: string };

export interface ScenarioImpact {
  bufferChange: number;
  deadlinesAffected: { projectId: string; oldDate: string; newDate: string }[];
  conflicts: ScheduleConflict[];
  recommendation: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  phaseName: string;
  projectId?: string;
  personId?: string;
  color: string;
}

export type ViewMode = 'dashboard' | 'pipeline' | 'calendar' | 'timeline' | 'simulator' | 'resources' | 'settings';

export interface AppState {
  config: ScheduleConfig;
  projects: Project[];
  currentView: ViewMode;
  selectedProjectId: string | null;
  scenarios: WhatIfScenario[];
  activeScenarioId: string | null;
}
