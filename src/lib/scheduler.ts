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
  nextSaturday,
  eachDayOfInterval,
} from 'date-fns';
import type {
  Video,
  VideoPhase,
  ScheduleConfig,
  ScheduleConstraints,
  BufferStatus,
  ResourceAllocation,
  ScheduleConflict,
  CalendarEvent,
  ScenarioChange,
  ScenarioImpact,
} from './types';

// Work capacity tracking - each person has 1.0 work units per work day
interface WorkCapacity {
  personId: string;
  // date string -> remaining work units (starts at 1.0 for work days)
  remainingCapacity: Map<string, number>;
  // date string -> array of {videoId, phase, units} for tracking what's scheduled
  allocations: Map<string, { videoId: string; phase: string; units: number }[]>;
}

// Get remaining capacity for a person on a specific date
function getRemainingCapacity(
  date: Date,
  personId: string,
  capacity: WorkCapacity[],
  config: ScheduleConfig
): number {
  // Check if it's a work day first
  if (!isWorkDay(date, personId, config)) return 0;

  const personCap = capacity.find((c) => c.personId === personId);
  if (!personCap) return 1.0; // Default full capacity

  const dateStr = format(date, 'yyyy-MM-dd');
  const remaining = personCap.remainingCapacity.get(dateStr);
  return remaining !== undefined ? remaining : 1.0;
}

// Allocate work units for a person on a date
function allocateWork(
  date: Date,
  personId: string,
  videoId: string,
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
  allocations.push({ videoId, phase, units });
  personCap.allocations.set(dateStr, allocations);
}

// Schedule a phase and return the start and end dates
// Returns dates based on work capacity, not just calendar days
function schedulePhaseWithCapacity(
  startDate: Date,
  durationDays: number,
  personId: string,
  videoId: string,
  phaseName: string,
  config: ScheduleConfig,
  capacity: WorkCapacity[]
): { start: Date; end: Date } {
  let remainingWork = durationDays;
  let currentDate = startOfDay(startDate);
  let phaseStartDate: Date | null = null;
  let phaseEndDate: Date = currentDate;
  let maxIterations = 90; // Safety limit

  while (remainingWork > 0 && maxIterations > 0) {
    maxIterations--;

    // Skip non-work days
    if (!isWorkDay(currentDate, personId, config)) {
      currentDate = addDays(currentDate, 1);
      continue;
    }

    const available = getRemainingCapacity(currentDate, personId, capacity, config);

    if (available > 0) {
      // Set start date on first work day
      if (!phaseStartDate) {
        phaseStartDate = currentDate;
      }

      // Allocate work (up to available capacity or remaining work)
      const workToAllocate = Math.min(available, remainingWork);
      allocateWork(currentDate, personId, videoId, phaseName, workToAllocate, capacity);
      remainingWork -= workToAllocate;
      phaseEndDate = currentDate;

      // If we've used all capacity for today, move to next day
      if (workToAllocate >= available) {
        currentDate = addDays(currentDate, 1);
      }
    } else {
      // No capacity today, try next day
      currentDate = addDays(currentDate, 1);
    }
  }

  return {
    start: phaseStartDate || startDate,
    end: phaseEndDate,
  };
}

// Find next date where person has capacity
function findNextDateWithCapacity(
  startDate: Date,
  personId: string,
  config: ScheduleConfig,
  capacity: WorkCapacity[]
): Date {
  let current = startOfDay(startDate);
  let maxIterations = 60;

  while (maxIterations > 0) {
    if (
      isWorkDay(current, personId, config) &&
      getRemainingCapacity(current, personId, capacity, config) > 0
    ) {
      return current;
    }
    current = addDays(current, 1);
    maxIterations--;
  }
  return current;
}

// Default constraints based on user's requirements
// New defaults: Script 2d, Storyboard 2d (parallel), Shoot 1d (Sat), Edit 2d, Polish 0.5d, Review 0.5d
export const DEFAULT_CONSTRAINTS: ScheduleConstraints = {
  shootDays: [6], // Saturday only by default
  maxVideosPerShoot: 3,

  // Phase durations (supports decimals)
  scriptDays: 2,
  storyboardDays: 2,
  editDays: 2,
  polishDays: 0.5,
  reviewDays: 0.5,

  // Parallel processing
  storyboardCanOverlapScript: true, // Storyboard can start while script finishes
  editorCanOverlapWithCreator: true,
  editorCanOverlapWithSelf: true, // Editor can work on multiple videos (for parallel storyboard)

  publishWindowDays: 7,
  targetBufferVideos: 2,

  creatorWorkDays: [1, 2, 3, 4, 5, 6], // Mon-Sat
  editorWorkDays: [1, 2, 3, 4, 5], // Mon-Fri (Sunday off by default)
};

// Helper to check if a date is a work day for a person
export function isWorkDay(
  date: Date,
  personId: string,
  config: ScheduleConfig
): boolean {
  const dayOfWeek = getDay(date);
  const person = config.team.find((p) => p.id === personId);
  if (!person) return false;

  const workDays =
    person.role === 'creator'
      ? config.constraints.creatorWorkDays
      : config.constraints.editorWorkDays;

  // Check if day is a work day
  if (!workDays.includes(dayOfWeek)) return false;

  // Check if person has day off
  const dateStr = format(date, 'yyyy-MM-dd');
  const hasDayOff = config.daysOff.some(
    (d) => d.personId === personId && d.date === dateStr
  );

  return !hasDayOff;
}

// Find next available work day for a person
export function findNextWorkDay(
  startDate: Date,
  personId: string,
  config: ScheduleConfig
): Date {
  let current = startOfDay(startDate);
  let maxIterations = 30; // Safety limit

  while (!isWorkDay(current, personId, config) && maxIterations > 0) {
    current = addDays(current, 1);
    maxIterations--;
  }

  return current;
}

// Find next shoot day (Saturday)
export function findNextShootDay(startDate: Date, config: ScheduleConfig): Date {
  const shootDays = config.constraints.shootDays;
  let current = startOfDay(startDate);
  let maxIterations = 14;

  while (maxIterations > 0) {
    if (shootDays.includes(getDay(current))) {
      // Check if creator has day off
      const creator = config.team.find((p) => p.role === 'creator');
      if (creator && isWorkDay(current, creator.id, config)) {
        return current;
      }
    }
    current = addDays(current, 1);
    maxIterations--;
  }

  // Fallback to next Saturday
  return nextSaturday(startDate);
}

// Calculate work days between two dates for a person
export function countWorkDays(
  startDate: Date,
  endDate: Date,
  personId: string,
  config: ScheduleConfig
): number {
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  return days.filter((d) => isWorkDay(d, personId, config)).length;
}

// Add work days to a date (skipping non-work days)
export function addWorkDays(
  startDate: Date,
  numDays: number,
  personId: string,
  config: ScheduleConfig
): Date {
  let current = startOfDay(startDate);
  let daysAdded = 0;

  while (daysAdded < numDays) {
    current = addDays(current, 1);
    if (isWorkDay(current, personId, config)) {
      daysAdded++;
    }
  }

  return current;
}

// Create initial video with phases
export function createVideo(
  number: number,
  options: {
    isSponsored?: boolean;
    videoType?: 'personal' | 'client';
    title?: string;
    clientDeadline?: string;
    priority?: number;
  } = {}
): Video {
  const {
    isSponsored = false,
    videoType = 'personal',
    title,
    clientDeadline,
    priority,
  } = options;

  const defaultPhase = (
    assignee: 'creator' | 'editor',
    durationDays: number,
    dependsOn?: string[]
  ): VideoPhase => ({
    name: '',
    status: 'pending',
    assignee,
    durationDays,
    dependsOn,
    isManualOverride: false,
  });

  return {
    id: `video-${number}-${Date.now()}`,
    number,
    title: title || `Video ${number}`,
    status: 'idea',
    videoType,
    isSponsored,
    isPaused: false,
    priority: priority ?? number, // Default priority is video number
    clientDeadline,
    phases: {
      // Script: 2 days by creator
      script: { ...defaultPhase('creator', DEFAULT_CONSTRAINTS.scriptDays), name: 'script' },
      // Storyboard: 2 days by editor, can start same day script ends (parallel)
      storyboard: {
        ...defaultPhase('editor', DEFAULT_CONSTRAINTS.storyboardDays, []),
        name: 'storyboard',
      },
      // Shoot: 1 day by creator, needs script done (Saturday by default)
      shoot: { ...defaultPhase('creator', 1, ['script']), name: 'shoot' },
      // Edit: 2 days by editor, needs shoot done
      edit: {
        ...defaultPhase('editor', DEFAULT_CONSTRAINTS.editDays, ['shoot']),
        name: 'edit',
      },
      // Polish: 0.5 days by editor
      polish: { ...defaultPhase('editor', DEFAULT_CONSTRAINTS.polishDays, ['edit']), name: 'polish' },
      // Review: 0.5 days by creator
      review: { ...defaultPhase('creator', DEFAULT_CONSTRAINTS.reviewDays, ['polish']), name: 'review' },
    },
  };
}

// Helper to add work days supporting decimal values (reserved for future use)
// @ts-expect-error Reserved for future use
function _addWorkDaysDecimal(
  startDate: Date,
  numDays: number,
  personId: string,
  config: ScheduleConfig
): Date {
  // For decimal days, we round up (0.5 days = 1 day on calendar)
  const wholeDays = Math.ceil(numDays);
  if (wholeDays <= 0) return startDate;

  let current = startOfDay(startDate);
  let daysAdded = 0;

  // Start date counts as day 1 if it's a work day
  if (isWorkDay(current, personId, config)) {
    daysAdded = 1;
  }

  while (daysAdded < wholeDays) {
    current = addDays(current, 1);
    if (isWorkDay(current, personId, config)) {
      daysAdded++;
    }
  }

  return current;
}

// Schedule a single video based on constraints with work capacity tracking
export function scheduleVideo(
  video: Video,
  startDate: Date,
  config: ScheduleConfig,
  existingVideos: Video[] = [],
  capacity: WorkCapacity[] = []
): Video {
  // Skip paused videos - clear their dates
  if (video.isPaused) {
    return {
      ...video,
      phases: {
        script: { ...video.phases.script, startDate: undefined, endDate: undefined },
        storyboard: { ...video.phases.storyboard, startDate: undefined, endDate: undefined },
        shoot: { ...video.phases.shoot, startDate: undefined, endDate: undefined },
        edit: { ...video.phases.edit, startDate: undefined, endDate: undefined },
        polish: { ...video.phases.polish, startDate: undefined, endDate: undefined },
        review: { ...video.phases.review, startDate: undefined, endDate: undefined },
      },
      publishDate: undefined,
    };
  }

  const { constraints } = config;
  const creator = config.team.find((p) => p.role === 'creator');
  const editor = config.team.find((p) => p.role === 'editor');

  if (!creator || !editor) {
    throw new Error('Team must have both creator and editor');
  }

  const scheduled = { ...video, phases: { ...video.phases } };

  // 1. SCRIPT - Creator works on script (uses work capacity)
  const scriptPhase = scheduled.phases.script;
  let scriptDates: { start: Date; end: Date };

  if (scriptPhase.isManualOverride && scriptPhase.startDate) {
    scriptDates = {
      start: parseISO(scriptPhase.startDate),
      end: scriptPhase.endDate ? parseISO(scriptPhase.endDate) : parseISO(scriptPhase.startDate),
    };
  } else {
    const scriptStart = findNextDateWithCapacity(startDate, creator.id, config, capacity);
    scriptDates = schedulePhaseWithCapacity(
      scriptStart, scriptPhase.durationDays, creator.id, video.id, 'script', config, capacity
    );
  }

  scheduled.phases.script = {
    ...scriptPhase,
    startDate: format(scriptDates.start, 'yyyy-MM-dd'),
    endDate: format(scriptDates.end, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 2. STORYBOARD - Editor works on storyboard AFTER script is done
  const storyboardPhase = scheduled.phases.storyboard;
  let storyboardDates: { start: Date; end: Date };

  if (storyboardPhase.isManualOverride && storyboardPhase.startDate) {
    storyboardDates = {
      start: parseISO(storyboardPhase.startDate),
      end: storyboardPhase.endDate ? parseISO(storyboardPhase.endDate) : parseISO(storyboardPhase.startDate),
    };
  } else {
    // Storyboard starts day after script ends
    const earliestStoryboard = addDays(scriptDates.end, 1);
    const storyboardStart = findNextDateWithCapacity(earliestStoryboard, editor.id, config, capacity);
    storyboardDates = schedulePhaseWithCapacity(
      storyboardStart, storyboardPhase.durationDays, editor.id, video.id, 'storyboard', config, capacity
    );
  }

  scheduled.phases.storyboard = {
    ...storyboardPhase,
    startDate: format(storyboardDates.start, 'yyyy-MM-dd'),
    endDate: format(storyboardDates.end, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 3. SHOOT - On Saturday, after script is done (does NOT need storyboard)
  const shootPhase = scheduled.phases.shoot;
  let shootDate: Date;

  if (shootPhase.isManualOverride && shootPhase.startDate) {
    shootDate = parseISO(shootPhase.startDate);
  } else {
    // Shoot needs script done, find next shoot day
    const earliestShoot = addDays(scriptDates.end, 1);
    shootDate = findNextShootDay(earliestShoot, config);

    // Check if we can batch with other videos (max per Saturday)
    const shootsOnDay = existingVideos.filter(
      (v) =>
        v.phases.shoot.startDate &&
        isSameDay(parseISO(v.phases.shoot.startDate), shootDate)
    );

    if (shootsOnDay.length >= constraints.maxVideosPerShoot) {
      shootDate = findNextShootDay(addDays(shootDate, 1), config);
    }
  }

  scheduled.phases.shoot = {
    ...shootPhase,
    startDate: format(shootDate, 'yyyy-MM-dd'),
    endDate: format(shootDate, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 4. EDIT - Editor works on edit AFTER both storyboard AND shoot are done
  const editPhase = scheduled.phases.edit;
  let editDates: { start: Date; end: Date };

  if (editPhase.isManualOverride && editPhase.startDate) {
    editDates = {
      start: parseISO(editPhase.startDate),
      end: editPhase.endDate ? parseISO(editPhase.endDate) : parseISO(editPhase.startDate),
    };
  } else {
    // Edit starts after BOTH storyboard AND shoot are done
    const afterStoryboard = addDays(storyboardDates.end, 1);
    const afterShoot = addDays(shootDate, 1);
    const earliestEdit = afterStoryboard > afterShoot ? afterStoryboard : afterShoot;
    const editStart = findNextDateWithCapacity(earliestEdit, editor.id, config, capacity);
    editDates = schedulePhaseWithCapacity(
      editStart, editPhase.durationDays, editor.id, video.id, 'edit', config, capacity
    );
  }

  scheduled.phases.edit = {
    ...editPhase,
    startDate: format(editDates.start, 'yyyy-MM-dd'),
    endDate: format(editDates.end, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 5. POLISH - Editor works on polish AFTER edit
  const polishPhase = scheduled.phases.polish;
  let polishDates: { start: Date; end: Date };

  if (polishPhase.isManualOverride && polishPhase.startDate) {
    polishDates = {
      start: parseISO(polishPhase.startDate),
      end: polishPhase.endDate ? parseISO(polishPhase.endDate) : parseISO(polishPhase.startDate),
    };
  } else {
    // Polish starts day after edit ends
    const earliestPolish = addDays(editDates.end, 1);
    const polishStart = findNextDateWithCapacity(earliestPolish, editor.id, config, capacity);
    polishDates = schedulePhaseWithCapacity(
      polishStart, polishPhase.durationDays, editor.id, video.id, 'polish', config, capacity
    );
  }

  scheduled.phases.polish = {
    ...polishPhase,
    startDate: format(polishDates.start, 'yyyy-MM-dd'),
    endDate: format(polishDates.end, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 6. REVIEW - Creator reviews AFTER polish is done
  const reviewPhase = scheduled.phases.review;
  let reviewDates: { start: Date; end: Date };

  if (reviewPhase.isManualOverride && reviewPhase.startDate) {
    reviewDates = {
      start: parseISO(reviewPhase.startDate),
      end: reviewPhase.endDate ? parseISO(reviewPhase.endDate) : parseISO(reviewPhase.startDate),
    };
  } else {
    // Review starts day after polish ends
    const earliestReview = addDays(polishDates.end, 1);
    const reviewStart = findNextDateWithCapacity(earliestReview, creator.id, config, capacity);
    reviewDates = schedulePhaseWithCapacity(
      reviewStart, reviewPhase.durationDays, creator.id, video.id, 'review', config, capacity
    );
  }

  scheduled.phases.review = {
    ...reviewPhase,
    startDate: format(reviewDates.start, 'yyyy-MM-dd'),
    endDate: format(reviewDates.end, 'yyyy-MM-dd'),
    status: 'pending',
  };

  // 7. PUBLISH DATE - Day after review is complete
  const publishDate = addDays(reviewDates.end, 1);
  scheduled.publishDate = format(publishDate, 'yyyy-MM-dd');

  return scheduled;
}

// Schedule multiple videos with proper work capacity tracking
export function scheduleAllVideos(
  videos: Video[],
  config: ScheduleConfig
): Video[] {
  // Sort by priority (lower number = higher priority)
  // Paused videos go to the end
  const sortedVideos = [...videos].sort((a, b) => {
    if (a.isPaused && !b.isPaused) return 1;
    if (!a.isPaused && b.isPaused) return -1;
    return a.priority - b.priority;
  });

  const scheduled: Video[] = [];
  const startDate = parseISO(config.startDate);

  // Initialize work capacity tracking for all team members
  const capacity: WorkCapacity[] = config.team.map((p) => ({
    personId: p.id,
    remainingCapacity: new Map(),
    allocations: new Map(),
  }));

  for (const video of sortedVideos) {
    // Schedule video (paused videos will get cleared dates)
    const scheduledVideo = scheduleVideo(
      video,
      startDate,
      config,
      scheduled.filter((v) => !v.isPaused),
      capacity
    );

    scheduled.push(scheduledVideo);
  }

  return scheduled;
}

// Calculate buffer status
export function calculateBufferStatus(
  videos: Video[],
  config: ScheduleConfig
): BufferStatus {
  const today = startOfDay(new Date());
  const readyVideos = videos.filter((v) => v.status === 'ready');
  const inPipeline = videos.filter(
    (v) => v.status !== 'ready' && v.status !== 'published'
  );

  // Find next publish window
  const windowStart = today;
  const windowEnd = addDays(today, config.constraints.publishWindowDays - 1);

  // Calculate days until we need a video ready
  const nextVideo = inPipeline[0];
  let daysUntilDeadline = config.constraints.publishWindowDays;

  if (nextVideo?.publishDate) {
    daysUntilDeadline = differenceInDays(
      parseISO(nextVideo.publishDate),
      today
    );
  }

  // Determine safety level
  let safetyLevel: BufferStatus['safetyLevel'] = 'safe';

  if (readyVideos.length === 0) {
    if (daysUntilDeadline <= 2) {
      safetyLevel = 'danger';
    } else if (daysUntilDeadline <= 4) {
      safetyLevel = 'warning';
    }
  } else if (readyVideos.length < config.constraints.targetBufferVideos) {
    safetyLevel = 'warning';
  }

  return {
    videosReady: readyVideos.length,
    videosInPipeline: inPipeline.length,
    daysUntilDeadline,
    safetyLevel,
    nextPublishWindow: {
      start: format(windowStart, 'yyyy-MM-dd'),
      end: format(windowEnd, 'yyyy-MM-dd'),
    },
    projectedReadyDate: nextVideo?.publishDate,
  };
}

// Detect schedule conflicts
export function detectConflicts(
  videos: Video[],
  config: ScheduleConfig
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const editor = config.team.find((p) => p.role === 'editor');

  if (!editor) return conflicts;

  // Check for editor overlaps
  const editorPhases: { videoId: string; phase: string; dates: Date[] }[] = [];

  for (const video of videos) {
    for (const phaseName of ['storyboard', 'edit', 'polish'] as const) {
      const phase = video.phases[phaseName];
      if (phase.startDate && phase.endDate) {
        const dates = eachDayOfInterval({
          start: parseISO(phase.startDate),
          end: parseISO(phase.endDate),
        });
        editorPhases.push({ videoId: video.id, phase: phaseName, dates });
      }
    }
  }

  // Find overlapping dates
  for (let i = 0; i < editorPhases.length; i++) {
    for (let j = i + 1; j < editorPhases.length; j++) {
      const phase1 = editorPhases[i];
      const phase2 = editorPhases[j];

      for (const date1 of phase1.dates) {
        for (const date2 of phase2.dates) {
          if (isSameDay(date1, date2)) {
            conflicts.push({
              type: 'overlap',
              severity: 'error',
              message: `Editor overlap: ${phase1.videoId} (${phase1.phase}) and ${phase2.videoId} (${phase2.phase}) on ${format(date1, 'MMM d')}`,
              affectedVideos: [phase1.videoId, phase2.videoId],
              affectedPersons: [editor.id],
              date: format(date1, 'yyyy-MM-dd'),
            });
          }
        }
      }
    }
  }

  // Check for missed deadlines
  const today = new Date();
  for (const video of videos) {
    if (
      video.publishDate &&
      video.status !== 'ready' &&
      video.status !== 'published'
    ) {
      const deadline = parseISO(video.publishDate);
      if (isBefore(deadline, today)) {
        conflicts.push({
          type: 'missed_deadline',
          severity: 'error',
          message: `${video.title} missed its deadline of ${format(deadline, 'MMM d')}`,
          affectedVideos: [video.id],
          affectedPersons: [],
          date: video.publishDate,
        });
      }
    }
  }

  return conflicts;
}

// Calculate resource allocation per day
export function getResourceAllocation(
  videos: Video[],
  config: ScheduleConfig,
  dateRange: { start: Date; end: Date }
): ResourceAllocation[] {
  const allocations: ResourceAllocation[] = [];
  const days = eachDayOfInterval(dateRange);

  for (const day of days) {
    const dateStr = format(day, 'yyyy-MM-dd');

    for (const person of config.team) {
      for (const video of videos) {
        const phases =
          person.role === 'creator'
            ? (['script', 'shoot', 'review'] as const)
            : (['storyboard', 'edit', 'polish'] as const);

        for (const phaseName of phases) {
          const phase = video.phases[phaseName];
          if (
            phase.startDate &&
            phase.endDate &&
            !isBefore(day, parseISO(phase.startDate)) &&
            !isAfter(day, parseISO(phase.endDate))
          ) {
            allocations.push({
              date: dateStr,
              person,
              videoId: video.id,
              phase: phaseName,
              utilization: 100,
            });
          }
        }
      }
    }
  }

  return allocations;
}

// Apply what-if scenario and calculate impact
export function applyScenario(
  videos: Video[],
  config: ScheduleConfig,
  changes: ScenarioChange[]
): ScenarioImpact {
  const modifiedConfig = { ...config, daysOff: [...config.daysOff] };
  let modifiedVideos = [...videos];
  const deadlinesAffected: ScenarioImpact['deadlinesAffected'] = [];

  for (const change of changes) {
    switch (change.type) {
      case 'day_off':
        modifiedConfig.daysOff.push({
          personId: change.personId,
          date: change.date,
        });
        break;

      case 'early_publish':
        const videoIdx = modifiedVideos.findIndex(
          (v) => v.id === change.videoId
        );
        if (videoIdx >= 0) {
          const oldDate = modifiedVideos[videoIdx].publishDate;
          modifiedVideos[videoIdx] = {
            ...modifiedVideos[videoIdx],
            actualPublishDate: change.newDate,
            status: 'published',
          };
          if (oldDate) {
            deadlinesAffected.push({
              videoId: change.videoId,
              oldDate,
              newDate: change.newDate,
            });
          }
        }
        break;

      case 'add_editor':
        modifiedConfig.team.push(change.editor);
        break;

      case 'skip_video':
        modifiedVideos = modifiedVideos.filter((v) => v.id !== change.videoId);
        break;

      case 'add_video':
        const insertIdx = modifiedVideos.findIndex(
          (v) => v.id === change.insertAfter
        );
        const newNumber =
          insertIdx >= 0
            ? modifiedVideos[insertIdx].number + 0.5
            : modifiedVideos.length + 1;
        const newVideo = createVideo(newNumber, { isSponsored: change.isSponsored });
        modifiedVideos.splice(insertIdx + 1, 0, newVideo);
        break;
    }
  }

  // Reschedule all videos with new constraints
  const rescheduled = scheduleAllVideos(
    modifiedVideos.map((v) => createVideo(v.number, {
      isSponsored: v.isSponsored,
      videoType: v.videoType,
      title: v.title,
      clientDeadline: v.clientDeadline,
    })),
    modifiedConfig
  );

  // Compare deadlines
  for (let i = 0; i < Math.min(videos.length, rescheduled.length); i++) {
    const oldPublishDate = videos[i].publishDate;
    const newPublishDate = rescheduled[i].publishDate;
    if (
      oldPublishDate !== newPublishDate &&
      oldPublishDate &&
      newPublishDate
    ) {
      deadlinesAffected.push({
        videoId: videos[i].id,
        oldDate: oldPublishDate,
        newDate: newPublishDate,
      });
    }
  }

  // Calculate buffer change
  const originalBuffer = calculateBufferStatus(videos, config);
  const newBuffer = calculateBufferStatus(rescheduled, modifiedConfig);
  const bufferChange = newBuffer.videosReady - originalBuffer.videosReady;

  // Detect new conflicts
  const conflicts = detectConflicts(rescheduled, modifiedConfig);

  // Generate recommendation
  let recommendation = 'No significant impact.';
  if (conflicts.length > 0) {
    recommendation = `Warning: ${conflicts.length} conflict(s) detected. Review schedule.`;
  } else if (bufferChange < 0) {
    recommendation = `Buffer decreases by ${Math.abs(bufferChange)}. Consider adjusting.`;
  } else if (deadlinesAffected.length > 0) {
    const delayed = deadlinesAffected.filter(
      (d) => parseISO(d.newDate) > parseISO(d.oldDate)
    );
    if (delayed.length > 0) {
      recommendation = `${delayed.length} video(s) will be delayed.`;
    }
  }

  return {
    bufferChange,
    deadlinesAffected,
    conflicts,
    recommendation,
  };
}

// Generate calendar events from scheduled videos
export function generateCalendarEvents(
  videos: Video[],
  config: ScheduleConfig
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const colors = {
    script: '#8b5cf6',
    storyboard: '#3b82f6',
    shoot: '#ef4444',
    edit: '#f59e0b',
    polish: '#22c55e',
    review: '#ec4899',
    publish: '#10b981',
  };

  for (const video of videos) {
    const phaseNames = [
      'script',
      'storyboard',
      'shoot',
      'edit',
      'polish',
      'review',
    ] as const;

    for (const phaseName of phaseNames) {
      const phase = video.phases[phaseName];
      if (phase.startDate) {
        const person = config.team.find((p) => p.role === phase.assignee);
        events.push({
          id: `${video.id}-${phaseName}`,
          title: `V${video.number}: ${phaseName.charAt(0).toUpperCase() + phaseName.slice(1)}`,
          start: phase.startDate,
          end: phase.endDate || phase.startDate,
          allDay: true,
          category: phaseName,
          videoId: video.id,
          personId: person?.id,
          color: colors[phaseName],
        });
      }
    }

    // Publish event
    if (video.publishDate) {
      events.push({
        id: `${video.id}-publish`,
        title: `V${video.number}: PUBLISH`,
        start: video.publishDate,
        end: video.publishDate,
        allDay: true,
        category: 'publish',
        videoId: video.id,
        color: colors.publish,
      });
    }
  }

  return events;
}

// Generate ICS calendar file content
export function generateICS(events: CalendarEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Content Pipeline Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@content-planner`,
      `DTSTART;VALUE=DATE:${format(parseISO(event.start), 'yyyyMMdd')}`,
      `DTEND;VALUE=DATE:${format(addDays(parseISO(event.end), 1), 'yyyyMMdd')}`,
      `SUMMARY:${event.title}`,
      `CATEGORIES:${event.category.toUpperCase()}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Calculate optimal cadence based on constraints
export function analyzesCadence(
  targetDays: number,
  config: ScheduleConfig
): {
  feasible: boolean;
  bottleneck?: string;
  minPossibleDays: number;
  recommendation: string;
} {
  const { constraints } = config;

  // Calculate minimum time for editor work
  const editorMinDays =
    constraints.storyboardDays + constraints.editDays + constraints.polishDays;

  // Calculate minimum time including shoot constraint
  // Shoot is weekly (Saturday), so minimum cadence is constrained by that
  const shootConstraintDays = 7; // Can only shoot once per week

  const minPossibleDays = Math.max(editorMinDays, shootConstraintDays);

  if (targetDays < minPossibleDays) {
    let bottleneck = 'editor capacity';
    if (shootConstraintDays > editorMinDays) {
      bottleneck = 'shoot days (Saturday only)';
    }

    return {
      feasible: false,
      bottleneck,
      minPossibleDays,
      recommendation: `Target ${targetDays}-day cadence not feasible. Minimum is ${minPossibleDays} days due to ${bottleneck}. Consider: adding another editor, or allowing mid-week shoots.`,
    };
  }

  // Check if we have slack
  const slack = targetDays - minPossibleDays;

  return {
    feasible: true,
    minPossibleDays,
    recommendation:
      slack > 2
        ? `${targetDays}-day cadence is comfortable with ${slack} days buffer.`
        : `${targetDays}-day cadence is tight but achievable. Minimal slack.`,
  };
}
