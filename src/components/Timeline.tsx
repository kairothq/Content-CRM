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
import type { Video, CalendarEvent } from '../lib/types';

const phaseColors: Record<string, string> = {
  script: '#8b5cf6',
  storyboard: '#3b82f6',
  shoot: '#ef4444',
  edit: '#f59e0b',
  polish: '#22c55e',
  review: '#ec4899',
  publish: '#10b981',
};

export function Timeline() {
  const { state, dispatch } = useApp();
  const { videos, config } = state;

  const [weeksOffset, setWeeksOffset] = useState(0);
  const [draggedEvent, setDraggedEvent] = useState<CalendarEvent | null>(null);
  const [dragOverCell, setDragOverCell] = useState<{ videoId: string; date: string } | null>(null);

  // Calculate date range (4 weeks view)
  const today = new Date();
  const startDate = startOfWeek(addDays(today, weeksOffset * 7), {
    weekStartsOn: 1,
  });
  const endDate = addDays(startDate, 27); // 4 weeks

  const days = useMemo(
    () => eachDayOfInterval({ start: startDate, end: endDate }),
    [startDate, endDate]
  );

  const events = useMemo(
    () => generateCalendarEvents(videos, config),
    [videos, config]
  );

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

  // Drag handlers for phase blocks
  const handleDragStart = (e: React.DragEvent, event: CalendarEvent) => {
    if (event.category === 'publish') return; // Don't allow dragging publish events
    setDraggedEvent(event);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, videoId: string, date: Date) => {
    e.preventDefault();
    if (draggedEvent && draggedEvent.videoId === videoId) {
      setDragOverCell({ videoId, date: format(date, 'yyyy-MM-dd') });
    }
  };

  const handleDragLeave = () => {
    setDragOverCell(null);
  };

  const handleDrop = (e: React.DragEvent, videoId: string, date: Date) => {
    e.preventDefault();
    setDragOverCell(null);

    if (!draggedEvent || draggedEvent.videoId !== videoId) {
      setDraggedEvent(null);
      return;
    }

    // Check if this is a valid phase (not publish or analysis)
    const category = draggedEvent.category;
    if (category === 'publish' || category === 'analysis') {
      setDraggedEvent(null);
      return;
    }

    const validPhases = ['script', 'storyboard', 'shoot', 'edit', 'polish', 'review'] as const;
    if (!validPhases.includes(category as typeof validPhases[number])) {
      setDraggedEvent(null);
      return;
    }

    const phaseName = category as keyof Video['phases'];
    const video = videos.find((v) => v.id === videoId);
    if (!video) {
      setDraggedEvent(null);
      return;
    }

    const phase = video.phases[phaseName];
    const oldStart = phase.startDate ? parseISO(phase.startDate) : null;
    const newStart = date;

    if (!oldStart) {
      setDraggedEvent(null);
      return;
    }

    // Calculate new end date based on duration
    const daysDiff = differenceInDays(parseISO(phase.endDate || phase.startDate!), oldStart);
    const newEnd = addDays(newStart, daysDiff);

    // Dispatch update to move this phase
    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        videoId,
        phaseName,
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
  const handleAdjustDuration = (videoId: string, phaseName: keyof Video['phases'], delta: number) => {
    const video = videos.find((v) => v.id === videoId);
    if (!video) return;

    const phase = video.phases[phaseName];
    const newDuration = Math.max(0.5, phase.durationDays + delta);

    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        videoId,
        phaseName,
        updates: {
          durationDays: newDuration,
        },
      },
    });
  };

  // Non-published videos for rows
  const activeVideos = videos.filter((v) => v.status !== 'published' && !v.isPaused);
  // @ts-expect-error Reserved for future use
  const _pausedVideos = videos.filter((v) => v.isPaused);

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-bright">Timeline</h1>
          <p className="text-subtle mt-1">Visual schedule of all video production</p>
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
            <span className="text-sm font-semibold text-bright">Video</span>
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

        {/* Video Rows - 2 rows per video: Creator tasks and Editor tasks */}
        {activeVideos.map((video) => (
          <div key={video.id} className="border-b border-white/10 last:border-b-0">
            {/* Row 1: Creator tasks (script, shoot, review) */}
            <div className="flex border-b border-white/5">
              <div className="w-32 flex-shrink-0 p-2 bg-surface border-r border-white/5 flex items-center gap-2">
                <div
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: config.team.find(p => p.role === 'creator')?.color || '#e8ff47' }}
                />
                <span className="text-xs font-medium text-bright truncate">
                  {video.title}
                </span>
              </div>
              <div className="flex-1 flex">
                {days.map((day, i) => {
                  const isWeekend = getDay(day) === 0 || getDay(day) === 6;
                  const creatorEvents = getEventsForDay(day).filter(
                    (e) => e.videoId === video.id && ['script', 'shoot', 'review'].includes(e.category)
                  );
                  const dateStr = format(day, 'yyyy-MM-dd');
                  const isDropTarget = dragOverCell?.videoId === video.id && dragOverCell?.date === dateStr;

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
                      onDragOver={(e) => handleDragOver(e, video.id, day)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, video.id, day)}
                    >
                      {creatorEvents.map((event, idx) => {
                        const isDragging = draggedEvent?.id === event.id;
                        const canDrag = event.category !== 'publish';
                        const heightPercent = 100 / creatorEvents.length;
                        const isStartOfPhase = isSameDay(day, parseISO(event.start));
                        const phaseName = event.category as keyof Video['phases'];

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
                              backgroundColor: `${event.color}30`,
                              borderLeft: `2px solid ${event.color}`,
                            }}
                            title={`${event.title}${canDrag ? ' (drag to move)' : ''}`}
                          >
                            <span
                              className="text-[9px] font-medium truncate"
                              style={{ color: event.color }}
                            >
                              {event.category.charAt(0).toUpperCase()}
                            </span>
                            {/* Duration adjust buttons - show on first day of phase */}
                            {isStartOfPhase && canDrag && event.videoId && (
                              <div className="absolute -right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex flex-col gap-0.5 z-10">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAdjustDuration(event.videoId!, phaseName, 0.5);
                                  }}
                                  className="w-3 h-3 bg-accent text-black rounded-full flex items-center justify-center text-[8px] font-bold hover:scale-110 transition-transform"
                                  title="Add 0.5 days"
                                >
                                  +
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAdjustDuration(event.videoId!, phaseName, -0.5);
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

            {/* Row 2: Editor tasks (storyboard, edit, polish) */}
            <div className="flex">
              <div className="w-32 flex-shrink-0 p-2 bg-surface/70 border-r border-white/5 flex items-center gap-2 pl-6">
                <div
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: config.team.find(p => p.role === 'editor')?.color || '#70a1ff' }}
                />
                <span className="text-[10px] text-subtle truncate">Editor</span>
              </div>
              <div className="flex-1 flex">
                {days.map((day, i) => {
                  const isWeekend = getDay(day) === 0 || getDay(day) === 6;
                  const editorEvents = getEventsForDay(day).filter(
                    (e) => e.videoId === video.id && ['storyboard', 'edit', 'polish'].includes(e.category)
                  );
                  const dateStr = format(day, 'yyyy-MM-dd');
                  const isDropTarget = dragOverCell?.videoId === video.id && dragOverCell?.date === dateStr;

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
                      onDragOver={(e) => handleDragOver(e, video.id, day)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, video.id, day)}
                    >
                      {editorEvents.map((event, idx) => {
                        const isDragging = draggedEvent?.id === event.id;
                        const canDrag = event.category !== 'publish';
                        const heightPercent = 100 / editorEvents.length;
                        const isStartOfPhase = isSameDay(day, parseISO(event.start));
                        const phaseName = event.category as keyof Video['phases'];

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
                              backgroundColor: `${event.color}30`,
                              borderLeft: `2px solid ${event.color}`,
                            }}
                            title={`${event.title}${canDrag ? ' (drag to move)' : ''}`}
                          >
                            <span
                              className="text-[9px] font-medium truncate"
                              style={{ color: event.color }}
                            >
                              {event.category.charAt(0).toUpperCase()}
                            </span>
                            {/* Duration adjust buttons - show on first day of phase */}
                            {isStartOfPhase && canDrag && event.videoId && (
                              <div className="absolute -right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex flex-col gap-0.5 z-10">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAdjustDuration(event.videoId!, phaseName, 0.5);
                                  }}
                                  className="w-3 h-3 bg-accent text-black rounded-full flex items-center justify-center text-[8px] font-bold hover:scale-110 transition-transform"
                                  title="Add 0.5 days"
                                >
                                  +
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAdjustDuration(event.videoId!, phaseName, -0.5);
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
          </div>
        ))}

        {/* Team Row - Shows who's working */}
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

                  // Check if it's a work day for this person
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
          {Object.entries(phaseColors).map(([phase, color]) => (
            <div key={phase} className="flex items-center gap-2">
              <div
                className="w-4 h-4 rounded"
                style={{ backgroundColor: `${color}30`, borderLeft: `3px solid ${color}` }}
              />
              <span className="text-sm text-subtle capitalize">{phase}</span>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-danger/20 border-l-2 border-danger" />
            <span className="text-sm text-subtle">Saturday (Shoot Day)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
