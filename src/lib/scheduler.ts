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
  Person,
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
  if (project.isPaused) {
    return {
      ...project,
      phases: project.phases.map((p) => ({ ...p, startDate: undefined, endDate: undefined })),
      publishDate: undefined,
    };
  }

  const scheduled = { ...project, phases: project.phases.map((p) => ({ ...p })) };

  for (let i = 0; i < scheduled.phases.length; i++) {
    const phase = scheduled.phases[i];

    if (phase.isManualOverride && phase.startDate) {
      continue;
    }

    // Find earliest start based on dependencies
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

    // Phase with allowedDays constraint
    if (phase.constraints?.allowedDays) {
      let candidate = findNextAllowedDay(
        earliestStart, phase.constraints.allowedDays, phase.assigneeId, config
      );

      // Check maxParallel constraint
      if (phase.constraints.maxParallel) {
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
      }

      phase.startDate = format(candidate, 'yyyy-MM-dd');
      phase.endDate = format(candidate, 'yyyy-MM-dd');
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

  // Per-person overlap detection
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
  const template = config.templates[0];
  if (!template) return { feasible: true, minPossibleDays: 1, recommendation: 'No template configured.' };

  function getPhaseDuration(phaseName: string, visited: Set<string> = new Set()): number {
    if (visited.has(phaseName)) return 0;
    visited.add(phaseName);
    const phase = template.phases.find((p) => p.name === phaseName);
    if (!phase) return 0;
    const depMax = phase.dependsOn.reduce((max, dep) => Math.max(max, getPhaseDuration(dep, new Set(visited))), 0);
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
