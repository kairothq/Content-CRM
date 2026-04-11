import { useMemo, useState } from 'react';
import {
  format,
  parseISO,
  eachDayOfInterval,
  addDays,
  startOfWeek,
  isToday,
  getDay,
  differenceInDays,
  isSameDay,
} from 'date-fns';
import { Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../lib/store';
import { generateCalendarEvents, generateICS, isWorkDay } from '../lib/scheduler';
import type { CalendarEvent } from '../lib/types';

// Index-based color palette matching scheduler's PHASE_COLORS
const PHASE_COLORS = [
  '#8b5cf6', '#3b82f6', '#ef4444', '#f59e0b', '#22c55e',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
];

const PUBLISH_COLOR = '#10b981';

export function Timeline() {
  const { state, dispatch } = useApp();
  const { projects, config } = state;

  const [weeksOffset, setWeeksOffset] = useState(0);
  const [draggedEvent, setDraggedEvent] = useState<CalendarEvent | null>(null);
  const [dragOverCell, setDragOverCell] = useState<{ projectId: string; date: string } | null>(null);

  // Calculate date range (4 weeks view)
  const today = new Date();
  const startDate = startOfWeek(addDays(today, weeksOffset * 7), { weekStartsOn: 1 });
  const endDate = addDays(startDate, 27);

  const days = useMemo(
    () => eachDayOfInterval({ start: startDate, end: endDate }),
    [startDate, endDate]
  );

  const events = useMemo(
    () => generateCalendarEvents(projects, config),
    [projects, config]
  );

  // Map phase name -> color index, built from the template/project phase order
  const phaseColorIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (const project of projects) {
      project.phases.forEach((ph, idx) => {
        if (!map.has(ph.name)) map.set(ph.name, idx);
      });
    }
    return map;
  }, [projects]);

  const getPhaseColor = (phaseName: string): string => {
    if (phaseName === 'publish') return PUBLISH_COLOR;
    const idx = phaseColorIndex.get(phaseName) ?? 0;
    return PHASE_COLORS[idx % PHASE_COLORS.length];
  };

  // Get events for a specific day
  const getEventsForDay = (day: Date) => {
    return events.filter((event) => {
      const eventStart = parseISO(event.start);
      const eventEnd = parseISO(event.end);
      return day >= eventStart && day <= eventEnd;
    });
  };

  // Export to ICS
  const handleExport = () => {
    const ics = generateICS(events);
    const blob = new Blob([ics], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'content-schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, event: CalendarEvent) => {
    if (event.phaseName === 'publish') return;
    setDraggedEvent(event);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, projectId: string, date: Date) => {
    e.preventDefault();
    if (draggedEvent && draggedEvent.projectId === projectId) {
      setDragOverCell({ projectId, date: format(date, 'yyyy-MM-dd') });
    }
  };

  const handleDragLeave = () => {
    setDragOverCell(null);
  };

  const handleDrop = (e: React.DragEvent, projectId: string, date: Date) => {
    e.preventDefault();
    setDragOverCell(null);

    if (!draggedEvent || draggedEvent.projectId !== projectId) {
      setDraggedEvent(null);
      return;
    }

    if (draggedEvent.phaseName === 'publish') {
      setDraggedEvent(null);
      return;
    }

    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      setDraggedEvent(null);
      return;
    }

    const phase = project.phases.find((ph) => ph.name === draggedEvent.phaseName);
    if (!phase?.startDate) {
      setDraggedEvent(null);
      return;
    }

    const oldStart = parseISO(phase.startDate);
    const newStart = date;
    const daysDiff = differenceInDays(parseISO(phase.endDate || phase.startDate), oldStart);
    const newEnd = addDays(newStart, daysDiff);

    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        projectId,
        phaseName: draggedEvent.phaseName,
        updates: {
          startDate: format(newStart, 'yyyy-MM-dd'),
          endDate: format(newEnd, 'yyyy-MM-dd'),
          isManualOverride: true,
        },
      },
    });

    setDraggedEvent(null);
  };

  // Adjust phase duration
  const handleAdjustDuration = (projectId: string, phaseName: string, delta: number) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;

    const phase = project.phases.find((ph) => ph.name === phaseName);
    if (!phase) return;

    const newDuration = Math.max(0.5, phase.durationDays + delta);

    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        projectId,
        phaseName,
        updates: { durationDays: newDuration },
      },
    });
  };

  // Build per-person rows for each project dynamically
  // Group phases by assigneeId so each assignee gets their own row
  const getProjectPersonRows = (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return [];

    const assigneeMap = new Map<string, string[]>(); // assigneeId -> phaseNames
    project.phases.forEach((ph) => {
      const existing = assigneeMap.get(ph.assigneeId) || [];
      assigneeMap.set(ph.assigneeId, [...existing, ph.name]);
    });

    return Array.from(assigneeMap.entries()).map(([assigneeId, phaseNames]) => ({
      assigneeId,
      phaseNames,
      person: config.team.find((p) => p.id === assigneeId),
    }));
  };

  // Active (non-published, non-paused) projects
  const activeProjects = projects.filter((p) => p.status !== 'published' && !p.isPaused);

  // Derive unique phase names for legend
  const uniquePhaseNames = useMemo(() => {
    const seen = new Map<string, number>();
    for (const project of projects) {
      project.phases.forEach((ph, idx) => {
        if (!seen.has(ph.name)) seen.set(ph.name, idx);
      });
    }
    return Array.from(seen.entries());
  }, [projects]);

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-bright">Timeline</h1>
          <p className="text-subtle mt-1">Visual schedule of all project production</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-surface rounded-lg p-1">
            <button
              onClick={() => setWeeksOffset((w) => w - 1)}
              className="p-2 hover:bg-elevated rounded transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              onClick={() => setWeeksOffset(0)}
              className="px-3 py-2 hover:bg-elevated rounded transition-colors text-sm font-medium"
            >
              Today
            </button>
            <button
              onClick={() => setWeeksOffset((w) => w + 1)}
              className="p-2 hover:bg-elevated rounded transition-colors"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            onClick={handleExport}
            className="px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors flex items-center gap-2"
          >
            <Download size={16} />
            Export .ics
          </button>
        </div>
      </div>

      {/* Timeline Grid */}
      <div className="bg-deep rounded-xl border border-white/5 overflow-hidden">
        {/* Header Row - Days */}
        <div className="flex border-b border-white/5">
          <div className="w-32 flex-shrink-0 p-3 bg-surface border-r border-white/5">
            <span className="text-sm font-semibold text-bright">Project</span>
          </div>
          <div className="flex-1 flex">
            {days.map((day, i) => {
              const isWeekend = getDay(day) === 0 || getDay(day) === 6;
              const isSaturday = getDay(day) === 6;

              return (
                <div
                  key={i}
                  className={`flex-1 min-w-[40px] p-2 text-center border-r border-white/5 last:border-r-0 ${
                    isToday(day)
                      ? 'bg-accent/20'
                      : isWeekend
                      ? 'bg-surface/50'
                      : ''
                  }`}
                >
                  <p className="text-[10px] text-subtle uppercase">
                    {format(day, 'EEE')}
                  </p>
                  <p
                    className={`text-sm font-mono ${
                      isToday(day)
                        ? 'text-accent font-bold'
                        : isSaturday
                        ? 'text-danger'
                        : 'text-text'
                    }`}
                  >
                    {format(day, 'd')}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Project Rows — one sub-row per assignee, built dynamically */}
        {activeProjects.map((project) => {
          const personRows = getProjectPersonRows(project.id);
          return (
            <div key={project.id} className="border-b border-white/10 last:border-b-0">
              {personRows.map((row, rowIdx) => (
                <div
                  key={row.assigneeId}
                  className={`flex ${rowIdx < personRows.length - 1 ? 'border-b border-white/5' : ''}`}
                >
                  {/* Label cell */}
                  <div
                    className={`w-32 flex-shrink-0 p-2 border-r border-white/5 flex items-center gap-2 ${
                      rowIdx === 0 ? 'bg-surface' : 'bg-surface/70 pl-6'
                    }`}
                  >
                    <div
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: row.person?.color || '#888' }}
                    />
                    <span className={`truncate ${rowIdx === 0 ? 'text-xs font-medium text-bright' : 'text-[10px] text-subtle'}`}>
                      {rowIdx === 0 ? project.title : (row.person?.name || row.assigneeId)}
                    </span>
                  </div>

                  {/* Day cells */}
                  <div className="flex-1 flex">
                    {days.map((day, i) => {
                      const isWeekend = getDay(day) === 0 || getDay(day) === 6;
                      const dateStr = format(day, 'yyyy-MM-dd');
                      const isDropTarget =
                        dragOverCell?.projectId === project.id &&
                        dragOverCell?.date === dateStr;

                      // Events for this row: match project + this assignee's phases
                      const rowEvents = getEventsForDay(day).filter(
                        (e) =>
                          e.projectId === project.id &&
                          row.phaseNames.includes(e.phaseName)
                      );

                      return (
                        <div
                          key={i}
                          className={`flex-1 min-w-[40px] min-h-[36px] border-r border-white/5 last:border-r-0 relative transition-colors ${
                            isDropTarget
                              ? 'bg-accent/30 ring-2 ring-accent ring-inset'
                              : isToday(day)
                              ? 'bg-accent/10'
                              : isWeekend
                              ? 'bg-surface/30'
                              : ''
                          }`}
                          onDragOver={(e) => handleDragOver(e, project.id, day)}
                          onDragLeave={handleDragLeave}
                          onDrop={(e) => handleDrop(e, project.id, day)}
                        >
                          {rowEvents.map((event, idx) => {
                            const isDragging = draggedEvent?.id === event.id;
                            const canDrag = event.phaseName !== 'publish';
                            const heightPercent = 100 / rowEvents.length;
                            const isStartOfPhase = isSameDay(day, parseISO(event.start));
                            const phaseColor = getPhaseColor(event.phaseName);

                            return (
                              <div
                                key={event.id}
                                draggable={canDrag}
                                onDragStart={(e) => handleDragStart(e, event)}
                                className={`absolute left-0.5 right-0.5 rounded flex items-center justify-center transition-all group ${
                                  canDrag ? 'cursor-grab hover:ring-1 hover:ring-white/30' : ''
                                } ${isDragging ? 'opacity-50 scale-95' : ''}`}
                                style={{
                                  top: `${idx * heightPercent + 2}%`,
                                  height: `${heightPercent - 4}%`,
                                  backgroundColor: `${phaseColor}30`,
                                  borderLeft: `2px solid ${phaseColor}`,
                                }}
                                title={`${event.title}${canDrag ? ' (drag to move)' : ''}`}
                              >
                                <span
                                  className="text-[9px] font-medium truncate"
                                  style={{ color: phaseColor }}
                                >
                                  {event.phaseName.charAt(0).toUpperCase()}
                                </span>
                                {/* Duration adjust buttons */}
                                {isStartOfPhase && canDrag && event.projectId && (
                                  <div className="absolute -right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex flex-col gap-0.5 z-10">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAdjustDuration(event.projectId!, event.phaseName, 0.5);
                                      }}
                                      className="w-3 h-3 bg-accent text-black rounded-full flex items-center justify-center text-[8px] font-bold hover:scale-110 transition-transform"
                                      title="Add 0.5 days"
                                    >
                                      +
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAdjustDuration(event.projectId!, event.phaseName, -0.5);
                                      }}
                                      className="w-3 h-3 bg-danger text-white rounded-full flex items-center justify-center text-[8px] font-bold hover:scale-110 transition-transform"
                                      title="Remove 0.5 days"
                                    >
                                      -
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          );
        })}

        {/* Team availability rows */}
        <div className="border-t border-white/10">
          {config.team.map((person) => (
            <div key={person.id} className="flex border-b border-white/5 last:border-b-0">
              <div className="w-32 flex-shrink-0 p-3 bg-elevated border-r border-white/5 flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: person.color }}
                />
                <span className="text-sm text-subtle truncate">{person.name}</span>
              </div>
              <div className="flex-1 flex">
                {days.map((day, i) => {
                  const personEvents = getEventsForDay(day).filter(
                    (e) => e.personId === person.id
                  );
                  const isPersonWorkDay = isWorkDay(day, person.id, config);
                  const hasWork = personEvents.length > 0;

                  return (
                    <div
                      key={i}
                      className={`flex-1 min-w-[40px] min-h-[40px] border-r border-white/5 last:border-r-0 flex items-center justify-center ${
                        !isPersonWorkDay
                          ? 'bg-surface/30'
                          : isToday(day)
                          ? 'bg-accent/10'
                          : ''
                      }`}
                    >
                      {!isPersonWorkDay ? (
                        <span className="text-[9px] text-muted">OFF</span>
                      ) : hasWork ? (
                        <div
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: person.color }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="bg-surface rounded-xl p-4 border border-white/5">
        <h3 className="text-sm font-semibold text-bright mb-3">Legend</h3>
        <div className="flex flex-wrap gap-4">
          {uniquePhaseNames.map(([phaseName, idx]) => {
            const color = PHASE_COLORS[idx % PHASE_COLORS.length];
            return (
              <div key={phaseName} className="flex items-center gap-2">
                <div
                  className="w-4 h-4 rounded"
                  style={{ backgroundColor: `${color}30`, borderLeft: `3px solid ${color}` }}
                />
                <span className="text-sm text-subtle capitalize">{phaseName}</span>
              </div>
            );
          })}
          <div className="flex items-center gap-2">
            <div
              className="w-4 h-4 rounded"
              style={{ backgroundColor: `${PUBLISH_COLOR}30`, borderLeft: `3px solid ${PUBLISH_COLOR}` }}
            />
            <span className="text-sm text-subtle">Publish</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-subtle">Team:</span>
            {config.team.map((person) => (
              <div key={person.id} className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: person.color }} />
                <span className="text-sm text-subtle">{person.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
