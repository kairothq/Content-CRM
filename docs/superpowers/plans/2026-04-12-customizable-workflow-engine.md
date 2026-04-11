# Customizable Workflow Engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hardcoded video production pipeline with a customizable workflow engine where bosses define templates, assign team members to phases, and get accurate scheduling dates for any project type.

**Architecture:** Refactor from inside out — types first, then scheduler, then store, then Supabase, then UI components. Each task produces a compilable codebase. The rename Video->Project and removal of PersonRole ripples through every file, so types must land first.

**Tech Stack:** React 19, TypeScript 5.9, Vite 7, Tailwind CSS 4, Supabase, date-fns

**Codebase:** `/tmp/content-crm`

---

### Task 1: Rewrite types.ts — new data model

**Files:**
- Rewrite: `src/lib/types.ts`

- [ ] **Step 1: Replace entire types.ts with new data model**

```typescript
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
  phases: ProjectPhase[];           // ordered array (was keyed object)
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
  targetBufferVideos: number;       // kept name for compat, means "target buffer projects"
}

// ===== Scheduling Results =====

export interface BufferStatus {
  videosReady: number;              // projects with all phases completed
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
  phaseName: string;                // dynamic phase name (was hardcoded category)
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
```

- [ ] **Step 2: Verify the file compiles in isolation**

Run: `cd /tmp/content-crm && npx tsc --noEmit src/lib/types.ts 2>&1 | head -5`
Expected: No errors (types.ts has no imports)

- [ ] **Step 3: Commit**

```bash
git add src/lib/types.ts
git commit -m "feat: rewrite types for customizable workflow engine

Replace Video/VideoPhase/PersonRole with Project/ProjectPhase/WorkflowTemplate.
Phases are now an ordered array with assigneeId instead of keyed object with role."
```

---

### Task 2: Rewrite scheduler.ts — generic phase iteration

**Files:**
- Rewrite: `src/lib/scheduler.ts`

This is the core logic. The capacity tracking (`WorkCapacity`, `schedulePhaseWithCapacity`, `getRemainingCapacity`, `allocateWork`) stays almost identical. What changes is `scheduleProject` iterating `project.phases[]` instead of hardcoded phase names, and `isWorkDay` using `person.workDays` instead of role-based config.

- [ ] **Step 1: Write the new scheduler.ts**

```typescript
import {
  addDays,
  differenceInDays,
  format,
  getDay,
  isAfter,
  isBefore,
  isSameDay,
  parseISO,
  startOfDay,
  eachDayOfInterval,
} from 'date-fns';
import type {
  Project,
  ProjectPhase,
  ScheduleConfig,
  BufferStatus,
  ResourceAllocation,
  ScheduleConflict,
  CalendarEvent,
  ScenarioChange,
  ScenarioImpact,
  WorkflowTemplate,
  TemplatePhase,
} from './types';

// ===== Work Capacity Tracking =====

interface WorkCapacity {
  personId: string;
  remainingCapacity: Map<string, number>;
  allocations: Map<string, { projectId: string; phase: string; units: number }[]>;
}

function getRemainingCapacity(
  date: Date,
  personId: string,
  capacity: WorkCapacity[],
  config: ScheduleConfig
): number {
  if (!isWorkDay(date, personId, config)) return 0;
  const personCap = capacity.find((c) => c.personId === personId);
  if (!personCap) return 1.0;
  const dateStr = format(date, 'yyyy-MM-dd');
  const remaining = personCap.remainingCapacity.get(dateStr);
  return remaining !== undefined ? remaining : 1.0;
}

function allocateWork(
  date: Date,
  personId: string,
  projectId: string,
  phase: string,
  units: number,
  capacity: WorkCapacity[]
): void {
  const personCap = capacity.find((c) => c.personId === personId);
  if (!personCap) return;
  const dateStr = format(date, 'yyyy-MM-dd');
  const currentRemaining = personCap.remainingCapacity.get(dateStr) ?? 1.0;
  personCap.remainingCapacity.set(dateStr, Math.max(0, currentRemaining - units));
  const allocations = personCap.allocations.get(dateStr) || [];
  allocations.push({ projectId, phase, units });
  personCap.allocations.set(dateStr, allocations);
}

function schedulePhaseWithCapacity(
  startDate: Date,
  durationDays: number,
  personId: string,
  projectId: string,
  phaseName: string,
  config: ScheduleConfig,
  capacity: WorkCapacity[]
): { start: Date; end: Date } {
  let remainingWork = durationDays;
  let currentDate = startOfDay(startDate);
  let phaseStartDate: Date | null = null;
  let phaseEndDate: Date = currentDate;
  let maxIterations = 90;

  while (remainingWork > 0 && maxIterations > 0) {
    maxIterations--;
    if (!isWorkDay(currentDate, personId, config)) {
      currentDate = addDays(currentDate, 1);
      continue;
    }
    const available = getRemainingCapacity(currentDate, personId, capacity, config);
    if (available > 0) {
      if (!phaseStartDate) phaseStartDate = currentDate;
      const workToAllocate = Math.min(available, remainingWork);
      allocateWork(currentDate, personId, projectId, phaseName, workToAllocate, capacity);
      remainingWork -= workToAllocate;
      phaseEndDate = currentDate;
      if (workToAllocate >= available) currentDate = addDays(currentDate, 1);
    } else {
      currentDate = addDays(currentDate, 1);
    }
  }

  return { start: phaseStartDate || startDate, end: phaseEndDate };
}

function findNextDateWithCapacity(
  startDate: Date,
  personId: string,
  config: ScheduleConfig,
  capacity: WorkCapacity[]
): Date {
  let current = startOfDay(startDate);
  let maxIterations = 60;
  while (maxIterations > 0) {
    if (isWorkDay(current, personId, config) &&
        getRemainingCapacity(current, personId, capacity, config) > 0) {
      return current;
    }
    current = addDays(current, 1);
    maxIterations--;
  }
  return current;
}

// ===== Work Day Helpers =====

export function isWorkDay(date: Date, personId: string, config: ScheduleConfig): boolean {
  const dayOfWeek = getDay(date);
  const person = config.team.find((p) => p.id === personId);
  if (!person) return false;
  if (!person.workDays.includes(dayOfWeek)) return false;
  const dateStr = format(date, 'yyyy-MM-dd');
  return !config.daysOff.some((d) => d.personId === personId && d.date === dateStr);
}

export function findNextWorkDay(startDate: Date, personId: string, config: ScheduleConfig): Date {
  let current = startOfDay(startDate);
  let maxIterations = 30;
  while (!isWorkDay(current, personId, config) && maxIterations > 0) {
    current = addDays(current, 1);
    maxIterations--;
  }
  return current;
}

// Find next day matching allowedDays constraint where assignee can work
function findNextAllowedDay(
  startDate: Date,
  allowedDays: number[],
  personId: string,
  config: ScheduleConfig
): Date {
  let current = startOfDay(startDate);
  let maxIterations = 30;
  while (maxIterations > 0) {
    if (allowedDays.includes(getDay(current)) && isWorkDay(current, personId, config)) {
      return current;
    }
    current = addDays(current, 1);
    maxIterations--;
  }
  return current;
}

export function countWorkDays(startDate: Date, endDate: Date, personId: string, config: ScheduleConfig): number {
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  return days.filter((d) => isWorkDay(d, personId, config)).length;
}

export function addWorkDays(startDate: Date, numDays: number, personId: string, config: ScheduleConfig): Date {
  let current = startOfDay(startDate);
  let daysAdded = 0;
  while (daysAdded < numDays) {
    current = addDays(current, 1);
    if (isWorkDay(current, personId, config)) daysAdded++;
  }
  return current;
}

// ===== Default Template =====

export const DEFAULT_VIDEO_TEMPLATE: WorkflowTemplate = {
  id: 'default-video-production',
  name: 'Video Production',
  phases: [
    { name: 'Script', defaultDuration: 2, dependsOn: [] },
    { name: 'Storyboard', defaultDuration: 2, dependsOn: ['Script'] },
    { name: 'Shoot', defaultDuration: 1, dependsOn: ['Script'], constraints: { allowedDays: [6] } },
    { name: 'Edit', defaultDuration: 2, dependsOn: ['Storyboard', 'Shoot'] },
    { name: 'Polish', defaultDuration: 0.5, dependsOn: ['Edit'] },
    { name: 'Review', defaultDuration: 0.5, dependsOn: ['Polish'] },
  ],
};

// ===== Project Creation =====

export function createProject(
  number: number,
  template: WorkflowTemplate,
  team: Person[],
  options: {
    title?: string;
    projectType?: string;
    isSponsored?: boolean;
    deadline?: string;
    priority?: number;
  } = {}
): Project {
  const phases: ProjectPhase[] = template.phases.map((tp: TemplatePhase) => ({
    name: tp.name,
    status: 'pending' as const,
    assigneeId: tp.defaultAssigneeId || (team[0]?.id ?? ''),
    durationDays: tp.defaultDuration,
    dependsOn: [...tp.dependsOn],
    constraints: tp.constraints ? { ...tp.constraints } : undefined,
    isManualOverride: false,
  }));

  return {
    id: `project-${number}-${Date.now()}`,
    number,
    title: options.title || `Project ${number}`,
    templateId: template.id,
    status: 'active',
    projectType: options.projectType || 'personal',
    isSponsored: options.isSponsored || false,
    isPaused: false,
    priority: options.priority ?? number,
    deadline: options.deadline,
    phases,
  };
}

// ===== Core Scheduling =====

export function scheduleProject(
  project: Project,
  startDate: Date,
  config: ScheduleConfig,
  existingProjects: Project[] = [],
  capacity: WorkCapacity[] = []
): Project {
  // Paused projects: clear dates
  if (project.isPaused) {
    return {
      ...project,
      phases: project.phases.map((p) => ({ ...p, startDate: undefined, endDate: undefined })),
      publishDate: undefined,
    };
  }

  const scheduled = { ...project, phases: project.phases.map((p) => ({ ...p })) };

  // Schedule each phase in order, respecting dependencies
  for (let i = 0; i < scheduled.phases.length; i++) {
    const phase = scheduled.phases[i];

    if (phase.isManualOverride && phase.startDate) {
      // Preserve manual overrides
      continue;
    }

    // Find the earliest start based on dependencies
    let earliestStart = startDate;

    if (phase.dependsOn.length > 0) {
      for (const depName of phase.dependsOn) {
        const depPhase = scheduled.phases.find((p) => p.name === depName);
        if (depPhase?.endDate) {
          const afterDep = addDays(parseISO(depPhase.endDate), 1);
          if (afterDep > earliestStart) earliestStart = afterDep;
        }
      }
    }

    // If phase has allowedDays constraint, find next allowed day
    if (phase.constraints?.allowedDays) {
      const allowedDate = findNextAllowedDay(
        earliestStart, phase.constraints.allowedDays, phase.assigneeId, config
      );

      // Check maxParallel constraint
      if (phase.constraints.maxParallel) {
        let candidate = allowedDate;
        let maxIter = 30;
        while (maxIter > 0) {
          const sameDayCount = existingProjects.filter((ep) =>
            ep.phases.some((ep2) =>
              ep2.name === phase.name && ep2.startDate &&
              isSameDay(parseISO(ep2.startDate), candidate)
            )
          ).length;
          if (sameDayCount < phase.constraints.maxParallel) break;
          candidate = findNextAllowedDay(addDays(candidate, 1), phase.constraints.allowedDays, phase.assigneeId, config);
          maxIter--;
        }
        phase.startDate = format(candidate, 'yyyy-MM-dd');
        phase.endDate = format(candidate, 'yyyy-MM-dd');
      } else {
        phase.startDate = format(allowedDate, 'yyyy-MM-dd');
        phase.endDate = format(allowedDate, 'yyyy-MM-dd');
      }
    } else {
      // Normal capacity-based scheduling
      const phaseStart = findNextDateWithCapacity(earliestStart, phase.assigneeId, config, capacity);
      const dates = schedulePhaseWithCapacity(
        phaseStart, phase.durationDays, phase.assigneeId, project.id, phase.name, config, capacity
      );
      phase.startDate = format(dates.start, 'yyyy-MM-dd');
      phase.endDate = format(dates.end, 'yyyy-MM-dd');
    }

    phase.status = 'pending';
  }

  // Publish date = day after last phase ends
  const lastPhase = scheduled.phases[scheduled.phases.length - 1];
  if (lastPhase?.endDate) {
    scheduled.publishDate = format(addDays(parseISO(lastPhase.endDate), 1), 'yyyy-MM-dd');
  }

  return scheduled;
}

export function scheduleAllProjects(projects: Project[], config: ScheduleConfig): Project[] {
  const sortedProjects = [...projects].sort((a, b) => {
    if (a.isPaused && !b.isPaused) return 1;
    if (!a.isPaused && b.isPaused) return -1;
    return a.priority - b.priority;
  });

  const scheduled: Project[] = [];
  const startDate = parseISO(config.startDate);
  const capacity: WorkCapacity[] = config.team.map((p) => ({
    personId: p.id,
    remainingCapacity: new Map(),
    allocations: new Map(),
  }));

  for (const project of sortedProjects) {
    const scheduledProject = scheduleProject(
      project, startDate, config,
      scheduled.filter((p) => !p.isPaused),
      capacity
    );
    scheduled.push(scheduledProject);
  }

  return scheduled;
}

// ===== Buffer Status =====

export function calculateBufferStatus(projects: Project[], config: ScheduleConfig): BufferStatus {
  const today = startOfDay(new Date());
  const readyProjects = projects.filter((p) =>
    p.status === 'completed' || (p.phases.length > 0 && p.phases.every((ph) => ph.status === 'completed'))
  );
  const inPipeline = projects.filter((p) => p.status !== 'completed' && p.status !== 'published');
  const windowStart = today;
  const windowEnd = addDays(today, config.publishWindowDays - 1);

  const nextProject = inPipeline[0];
  let daysUntilDeadline = config.publishWindowDays;
  if (nextProject?.publishDate) {
    daysUntilDeadline = differenceInDays(parseISO(nextProject.publishDate), today);
  }

  let safetyLevel: BufferStatus['safetyLevel'] = 'safe';
  if (readyProjects.length === 0) {
    if (daysUntilDeadline <= 2) safetyLevel = 'danger';
    else if (daysUntilDeadline <= 4) safetyLevel = 'warning';
  } else if (readyProjects.length < config.targetBufferVideos) {
    safetyLevel = 'warning';
  }

  return {
    videosReady: readyProjects.length,
    videosInPipeline: inPipeline.length,
    daysUntilDeadline,
    safetyLevel,
    nextPublishWindow: {
      start: format(windowStart, 'yyyy-MM-dd'),
      end: format(windowEnd, 'yyyy-MM-dd'),
    },
    projectedReadyDate: nextProject?.publishDate,
  };
}

// ===== Conflict Detection =====

export function detectConflicts(projects: Project[], config: ScheduleConfig): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];

  // Check for per-person overlaps (same person, same day, >1.0 units)
  const personPhases: Map<string, { projectId: string; phase: string; dates: Date[] }[]> = new Map();

  for (const project of projects) {
    for (const phase of project.phases) {
      if (!phase.startDate || !phase.endDate) continue;
      const dates = eachDayOfInterval({ start: parseISO(phase.startDate), end: parseISO(phase.endDate) });
      const existing = personPhases.get(phase.assigneeId) || [];
      existing.push({ projectId: project.id, phase: phase.name, dates });
      personPhases.set(phase.assigneeId, existing);
    }
  }

  for (const [personId, phases] of personPhases) {
    for (let i = 0; i < phases.length; i++) {
      for (let j = i + 1; j < phases.length; j++) {
        for (const d1 of phases[i].dates) {
          for (const d2 of phases[j].dates) {
            if (isSameDay(d1, d2)) {
              const person = config.team.find((p) => p.id === personId);
              conflicts.push({
                type: 'overlap',
                severity: 'warning',
                message: `${person?.name || personId} overlap: ${phases[i].phase} and ${phases[j].phase} on ${format(d1, 'MMM d')}`,
                affectedProjects: [phases[i].projectId, phases[j].projectId],
                affectedPersons: [personId],
                date: format(d1, 'yyyy-MM-dd'),
              });
            }
          }
        }
      }
    }
  }

  // Missed deadlines
  const today = new Date();
  for (const project of projects) {
    if (project.deadline && project.status !== 'completed' && project.status !== 'published') {
      const deadline = parseISO(project.deadline);
      if (isBefore(deadline, today)) {
        conflicts.push({
          type: 'missed_deadline',
          severity: 'error',
          message: `${project.title} missed its deadline of ${format(deadline, 'MMM d')}`,
          affectedProjects: [project.id],
          affectedPersons: [],
          date: project.deadline,
        });
      }
    }
  }

  return conflicts;
}

// ===== Resource Allocation =====

export function getResourceAllocation(
  projects: Project[],
  config: ScheduleConfig,
  dateRange: { start: Date; end: Date }
): ResourceAllocation[] {
  const allocations: ResourceAllocation[] = [];
  const days = eachDayOfInterval(dateRange);

  for (const day of days) {
    const dateStr = format(day, 'yyyy-MM-dd');
    for (const person of config.team) {
      for (const project of projects) {
        for (const phase of project.phases) {
          if (phase.assigneeId !== person.id) continue;
          if (phase.startDate && phase.endDate &&
              !isBefore(day, parseISO(phase.startDate)) &&
              !isAfter(day, parseISO(phase.endDate))) {
            allocations.push({
              date: dateStr,
              person,
              projectId: project.id,
              phase: phase.name,
              utilization: 100,
            });
          }
        }
      }
    }
  }

  return allocations;
}

// ===== Scenarios =====

export function applyScenario(
  projects: Project[],
  config: ScheduleConfig,
  changes: ScenarioChange[]
): ScenarioImpact {
  const modifiedConfig = { ...config, daysOff: [...config.daysOff], team: [...config.team] };
  let modifiedProjects = [...projects];
  const deadlinesAffected: ScenarioImpact['deadlinesAffected'] = [];

  for (const change of changes) {
    switch (change.type) {
      case 'day_off':
        modifiedConfig.daysOff.push({ personId: change.personId, date: change.date });
        break;
      case 'early_publish': {
        const idx = modifiedProjects.findIndex((p) => p.id === change.projectId);
        if (idx >= 0) {
          const oldDate = modifiedProjects[idx].publishDate;
          modifiedProjects[idx] = { ...modifiedProjects[idx], actualPublishDate: change.newDate, status: 'published' };
          if (oldDate) deadlinesAffected.push({ projectId: change.projectId, oldDate, newDate: change.newDate });
        }
        break;
      }
      case 'add_member':
        modifiedConfig.team.push(change.member);
        break;
      case 'skip_project':
        modifiedProjects = modifiedProjects.filter((p) => p.id !== change.projectId);
        break;
      case 'add_project': {
        const template = modifiedConfig.templates.find((t) => t.id === change.templateId) || modifiedConfig.templates[0];
        if (template) {
          const insertIdx = modifiedProjects.findIndex((p) => p.id === change.insertAfter);
          const newNumber = insertIdx >= 0 ? modifiedProjects[insertIdx].number + 0.5 : modifiedProjects.length + 1;
          const newProject = createProject(newNumber, template, modifiedConfig.team);
          modifiedProjects.splice(insertIdx + 1, 0, newProject);
        }
        break;
      }
    }
  }

  const unpublished = modifiedProjects.filter((p) => p.status !== 'published');
  const rescheduled = scheduleAllProjects(unpublished, modifiedConfig);

  for (let i = 0; i < Math.min(projects.length, rescheduled.length); i++) {
    const oldDate = projects[i].publishDate;
    const newDate = rescheduled[i].publishDate;
    if (oldDate !== newDate && oldDate && newDate) {
      deadlinesAffected.push({ projectId: projects[i].id, oldDate, newDate });
    }
  }

  const originalBuffer = calculateBufferStatus(projects, config);
  const newBuffer = calculateBufferStatus(rescheduled, modifiedConfig);
  const bufferChange = newBuffer.videosReady - originalBuffer.videosReady;
  const conflicts = detectConflicts(rescheduled, modifiedConfig);

  let recommendation = 'No significant impact.';
  if (conflicts.length > 0) recommendation = `Warning: ${conflicts.length} conflict(s) detected.`;
  else if (bufferChange < 0) recommendation = `Buffer decreases by ${Math.abs(bufferChange)}.`;
  else if (deadlinesAffected.length > 0) {
    const delayed = deadlinesAffected.filter((d) => parseISO(d.newDate) > parseISO(d.oldDate));
    if (delayed.length > 0) recommendation = `${delayed.length} project(s) will be delayed.`;
  }

  return { bufferChange, deadlinesAffected, conflicts, recommendation };
}

// ===== Calendar Events =====

const PHASE_COLORS = [
  '#8b5cf6', '#3b82f6', '#ef4444', '#f59e0b', '#22c55e',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
];

export function generateCalendarEvents(projects: Project[], config: ScheduleConfig): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  for (const project of projects) {
    for (let i = 0; i < project.phases.length; i++) {
      const phase = project.phases[i];
      if (!phase.startDate) continue;
      const person = config.team.find((p) => p.id === phase.assigneeId);
      events.push({
        id: `${project.id}-${phase.name}`,
        title: `P${project.number}: ${phase.name}`,
        start: phase.startDate,
        end: phase.endDate || phase.startDate,
        allDay: true,
        phaseName: phase.name,
        projectId: project.id,
        personId: person?.id,
        color: person?.color || PHASE_COLORS[i % PHASE_COLORS.length],
      });
    }

    if (project.publishDate) {
      events.push({
        id: `${project.id}-publish`,
        title: `P${project.number}: PUBLISH`,
        start: project.publishDate,
        end: project.publishDate,
        allDay: true,
        phaseName: 'publish',
        projectId: project.id,
        color: '#10b981',
      });
    }
  }

  return events;
}

export function generateICS(events: CalendarEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'PRODID:-//Content Pipeline Planner//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  ];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@content-planner`,
      `DTSTART;VALUE=DATE:${format(parseISO(event.start), 'yyyyMMdd')}`,
      `DTEND;VALUE=DATE:${format(addDays(parseISO(event.end), 1), 'yyyyMMdd')}`,
      `SUMMARY:${event.title}`,
      `CATEGORIES:${event.phaseName.toUpperCase()}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// ===== Cadence Analysis =====

export function analyzeCadence(
  targetDays: number,
  config: ScheduleConfig
): { feasible: boolean; bottleneck?: string; minPossibleDays: number; recommendation: string } {
  // Generic: find the longest chain of dependent phases
  const template = config.templates[0];
  if (!template) return { feasible: true, minPossibleDays: 1, recommendation: 'No template configured.' };

  // Calculate critical path (longest dependency chain)
  function getPhaseDuration(phaseName: string, visited: Set<string> = new Set()): number {
    if (visited.has(phaseName)) return 0;
    visited.add(phaseName);
    const phase = template.phases.find((p) => p.name === phaseName);
    if (!phase) return 0;
    const depMax = phase.dependsOn.reduce((max, dep) => Math.max(max, getPhaseDuration(dep, visited)), 0);
    return depMax + phase.defaultDuration;
  }

  const criticalPath = Math.max(...template.phases.map((p) => getPhaseDuration(p.name)));
  const minPossibleDays = Math.ceil(criticalPath);

  if (targetDays < minPossibleDays) {
    return {
      feasible: false,
      bottleneck: 'critical path duration',
      minPossibleDays,
      recommendation: `Target ${targetDays}-day cadence not feasible. Minimum is ${minPossibleDays} days based on phase dependencies.`,
    };
  }

  const slack = targetDays - minPossibleDays;
  return {
    feasible: true,
    minPossibleDays,
    recommendation: slack > 2
      ? `${targetDays}-day cadence is comfortable with ${slack} days buffer.`
      : `${targetDays}-day cadence is tight but achievable.`,
  };
}
```

- [ ] **Step 2: Verify it compiles with types.ts**

Run: `cd /tmp/content-crm && npx tsc --noEmit src/lib/scheduler.ts 2>&1 | head -10`
Expected: May show errors from other files importing old types, but scheduler.ts + types.ts should be clean together.

- [ ] **Step 3: Commit**

```bash
git add src/lib/scheduler.ts
git commit -m "feat: rewrite scheduler for generic workflow phases

Scheduler now iterates project.phases[] array instead of hardcoded phase names.
isWorkDay uses person.workDays instead of role-based config.
findNextAllowedDay replaces findNextShootDay for per-phase day constraints.
createProject builds from WorkflowTemplate instead of hardcoded phases."
```

---

### Task 3: Rewrite store.tsx — Project-based state management

**Files:**
- Rewrite: `src/lib/store.tsx`

Key changes: Video->Project rename, phases is now an array, `createVideo`->`createProject` takes a template, add template CRUD actions, remove `DEFAULT_CONSTRAINTS`.

- [ ] **Step 1: Write the new store.tsx**

Replace the entire file. The structure stays the same (Context + useReducer), but:
- Import `Project` instead of `Video`, `scheduleAllProjects` instead of `scheduleAllVideos`, etc.
- `initialTeam` uses `workDays: number[]` instead of `role: PersonRole`
- `initialConfig` includes `templates: [DEFAULT_VIDEO_TEMPLATE]` and `publishWindowDays`/`targetBufferVideos` at top level (not inside `constraints`)
- Actions rename: `ADD_VIDEO`->`ADD_PROJECT`, `REMOVE_VIDEO`->`REMOVE_PROJECT`, `UPDATE_VIDEO`->`UPDATE_PROJECT`, etc.
- Add actions: `ADD_TEMPLATE`, `UPDATE_TEMPLATE`, `REMOVE_TEMPLATE`
- `UPDATE_PHASE` payload changes: `phaseName` is now a string index lookup on `project.phases` by name
- `useVideos()`->`useProjects()`

The full store.tsx code is large (~500 lines). The agent implementing this task should:
1. Copy the existing store.tsx structure
2. Replace all `Video` references with `Project`
3. Replace `createVideo` calls with `createProject(number, template, team, options)`
4. Replace `scheduleAllVideos` with `scheduleAllProjects`
5. Update `initialTeam` to use `workDays` instead of `role`
6. Update `initialConfig` to include `templates` array and remove `constraints`
7. Add `ADD_TEMPLATE`, `UPDATE_TEMPLATE`, `REMOVE_TEMPLATE` actions
8. Update `UPDATE_PHASE` to find phase by name in array instead of keyed object
9. Rename hooks: `useVideos`->`useProjects`

- [ ] **Step 2: Verify compilation**

Run: `cd /tmp/content-crm && npx tsc --noEmit src/lib/store.tsx 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/lib/store.tsx
git commit -m "feat: rewrite store for project-based state management

Rename Video->Project throughout. Add template CRUD actions.
Team members use workDays[] instead of role. Phases are arrays."
```

---

### Task 4: Rewrite supabase.ts — schema migration + new tables

**Files:**
- Rewrite: `src/lib/supabase.ts`

Key changes:
- `videos` table -> `projects` table
- Add `templates` table
- `team` table: remove `role`, add `work_days`
- `videoToDb`/`dbToVideo` -> `projectToDb`/`dbToProject`
- Add `syncTemplates` function
- Auto-migration: detect old `videos` table and migrate

- [ ] **Step 1: Write the new supabase.ts**

The agent implementing this task should rewrite supabase.ts following the same pattern as the existing file but with:
1. Table name `projects` instead of `videos`
2. New `templates` table with `id TEXT PRIMARY KEY, name TEXT, phases JSONB`
3. `team` table with `work_days JSONB` instead of `role TEXT`
4. `projectToDb()` maps `Project` to DB format (phases as JSONB array)
5. `dbToProject()` maps DB row back to `Project`
6. `syncToSupabase()` also syncs templates
7. `loadFromSupabase()` also loads templates
8. Migration function that renames `videos`->`projects` if old schema detected

- [ ] **Step 2: Verify compilation**

Run: `cd /tmp/content-crm && npx tsc --noEmit src/lib/supabase.ts 2>&1 | head -10`

- [ ] **Step 3: Commit**

```bash
git add src/lib/supabase.ts
git commit -m "feat: update Supabase schema for projects and templates

Rename videos->projects table. Add templates table. Team uses work_days
instead of role. Includes auto-migration from old schema."
```

---

### Task 5: Update all UI components — Video->Project rename + dynamic phases

**Files:**
- Modify: `src/components/Dashboard.tsx`
- Modify: `src/components/Pipeline.tsx`
- Modify: `src/components/Calendar.tsx`
- Modify: `src/components/Timeline.tsx`
- Modify: `src/components/Simulator.tsx`
- Modify: `src/components/Resources.tsx`
- Modify: `src/components/Settings.tsx`
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/components/BufferGauge.tsx`
- Modify: `src/components/Help.tsx`
- Modify: `src/App.tsx`

This is primarily a rename + type adaptation task. The agent should:

1. **All components**: Replace `Video`->`Project`, `video`->`project`, `videos`->`projects`, `useVideos`->`useProjects`, `videoId`->`projectId`, `VideoType`->`string`
2. **All components**: Replace `video.phases.script` style access with `project.phases.find(p => p.name === 'Script')` or iterate `project.phases`
3. **Pipeline.tsx**: Kanban columns should be derived dynamically from the union of all project phase names instead of hardcoded 6 stages. Group projects by their current in-progress phase.
4. **Settings.tsx**: Add "Workflow Templates" section with template CRUD UI. Each template has a name and a list of phases that can be added/removed/reordered. Remove hardcoded constraint sliders (scriptDays, editDays, etc.). Keep publish window and buffer target. Simplify team section (remove role dropdown, add workDays checkboxes).
5. **Dashboard.tsx**: Update buffer logic to use `project.phases.every(p => p.status === 'completed')` for "ready" count
6. **Timeline.tsx**: Remove hardcoded creator/editor row grouping. Show all phases per project in sequence, colored by assignee.
7. **Calendar.tsx**: Use `phase.assigneeId` to look up person color instead of role-based color
8. **Resources.tsx**: Remove role-based grouping. Show all team members.
9. **Simulator.tsx**: Update scenario types (`add_editor`->`add_member`, `videoId`->`projectId`)
10. **Sidebar.tsx**: Minor label updates if any
11. **Help.tsx**: Update terminology

- [ ] **Step 1: Update each component file**

Work through each component, making the type changes. Start with simpler components (Sidebar, BufferGauge, Help) and move to complex ones (Pipeline, Settings, Timeline).

- [ ] **Step 2: Update App.tsx**

No structural changes needed, but update any type imports.

- [ ] **Step 3: Full build check**

Run: `cd /tmp/content-crm && npm run build 2>&1 | tail -20`
Expected: Build succeeds with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add src/components/ src/App.tsx
git commit -m "feat: update all UI components for project-based workflow

Rename Video->Project throughout all components.
Pipeline columns are now dynamic based on project phases.
Settings includes template editor UI.
Timeline/Calendar/Resources use assigneeId instead of role."
```

---

### Task 6: Update Settings.tsx — Template Editor UI

**Files:**
- Modify: `src/components/Settings.tsx`

This is the most important new UI. The Settings page needs a "Workflow Templates" section where the boss can:

1. See a list of templates
2. Create a new template (name + phases)
3. Edit an existing template
4. Delete a template (except the default)
5. Each template has an inline phase editor:
   - Add/remove phases
   - Set phase name, default duration, default assignee (dropdown), dependencies (multi-select of other phases)
   - Optional: allowed days checkboxes

Also simplify the team section:
- Remove "Role" dropdown
- Add "Work Days" as 7 checkboxes (Mon-Sun) per team member

Remove old constraint sliders (scriptDays, storyboardDays, etc.).

- [ ] **Step 1: Implement template editor UI in Settings**

The agent should add a new section to Settings.tsx with:
- A card listing all templates with Edit/Delete buttons
- An "Add Template" button that opens an inline editor
- The editor shows: template name input, then a table/list of phases with columns for Name, Duration, Assignee, Dependencies, and a delete button per row
- An "Add Phase" button at the bottom of the phases list
- Save/Cancel buttons

- [ ] **Step 2: Wire up to store actions**

Dispatch `ADD_TEMPLATE`, `UPDATE_TEMPLATE`, `REMOVE_TEMPLATE` actions.

- [ ] **Step 3: Update Add Project modal**

The add project modal (in Pipeline.tsx or wherever it lives) should now:
- Show a template picker dropdown
- Pre-fill phases from the selected template
- Allow editing phase assignments before creating

- [ ] **Step 4: Full build check**

Run: `cd /tmp/content-crm && npm run build 2>&1 | tail -20`
Expected: Build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/components/Settings.tsx src/components/Pipeline.tsx
git commit -m "feat: add template editor UI and template-based project creation

Settings now has Workflow Templates section with full CRUD.
Add Project modal picks a template and allows phase customization."
```

---

### Task 7: Update CLAUDE.md + final verification

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Update CLAUDE.md**

Update the project documentation to reflect:
- Project (not Video) terminology
- New types (WorkflowTemplate, ProjectPhase, etc.)
- New store actions (ADD_TEMPLATE, etc.)
- Updated scheduler function names
- Updated Supabase schema

- [ ] **Step 2: Full build + manual verification**

Run: `cd /tmp/content-crm && npm run build 2>&1`
Expected: Clean build, no errors.

Run: `cd /tmp/content-crm && npm run dev`
Open in browser, verify:
- Dashboard loads
- Pipeline shows dynamic columns
- Settings has template editor
- Creating a project from template works
- Scheduling calculates correct dates

- [ ] **Step 3: Commit and push**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md for customizable workflow engine"
git push origin main
```

---

## Task Dependency Order

```
Task 1 (types) → Task 2 (scheduler) → Task 3 (store) → Task 4 (supabase) → Task 5 (UI components) → Task 6 (template editor) → Task 7 (docs + verify)
```

Tasks 1-4 are the core refactor (data model + logic). Tasks 5-6 are UI adaptation. Task 7 is cleanup.

**Note:** The codebase will NOT compile between Tasks 1-4 because each task changes types that other files depend on. Only after Task 5 will the full build pass. Tasks 1-4 should be executed as a batch.
