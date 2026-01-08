import { useState, useMemo } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  parseISO,
  getDay,
  isToday,
  differenceInDays,
  addDays,
} from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  FileText,
  Lightbulb,
  Video as VideoIcon,
  Scissors,
  Sparkles,
  CheckCircle,
} from 'lucide-react';
import { useApp } from '../lib/store';
import type { Person, Video } from '../lib/types';

const phaseIcons: Record<string, React.ReactNode> = {
  script: <FileText size={12} />,
  storyboard: <Lightbulb size={12} />,
  shoot: <VideoIcon size={12} />,
  edit: <Scissors size={12} />,
  polish: <Sparkles size={12} />,
  review: <CheckCircle size={12} />,
};

const phaseColors: Record<string, string> = {
  script: '#e8ff47',
  storyboard: '#70a1ff',
  shoot: '#ff4757',
  edit: '#ffa502',
  polish: '#2ed573',
  review: '#ff6b9d',
};

interface DayTask {
  videoId: string;
  videoTitle: string;
  videoNumber: number;
  phase: string;
  person: Person;
  isStart: boolean;
  isEnd: boolean;
}

export function Calendar() {
  const { state, dispatch } = useApp();
  const { videos, config } = state;
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [draggedTask, setDraggedTask] = useState<DayTask | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  // Get all days in the current month view (including padding days)
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const startDay = getDay(monthStart);

    // Get days of current month
    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

    // Add padding days from previous month
    const paddingBefore = Array(startDay).fill(null);

    // Add padding days after to complete the last week
    const totalDays = paddingBefore.length + daysInMonth.length;
    const paddingAfter = Array((7 - (totalDays % 7)) % 7).fill(null);

    return [...paddingBefore, ...daysInMonth, ...paddingAfter];
  }, [currentMonth]);

  // Get tasks for each day
  const getTasksForDay = (date: Date): DayTask[] => {
    const tasks: DayTask[] = [];
    const dateStr = format(date, 'yyyy-MM-dd');

    for (const video of videos) {
      if (video.status === 'published') continue;

      const phases = ['script', 'storyboard', 'shoot', 'edit', 'polish', 'review'] as const;

      for (const phaseName of phases) {
        const phase = video.phases[phaseName];
        if (!phase.startDate || !phase.endDate) continue;

        const startDate = parseISO(phase.startDate);
        const endDate = parseISO(phase.endDate);

        // Check if this date falls within the phase
        if (date >= startDate && date <= endDate) {
          const person = config.team.find(p => p.role === phase.assignee);
          if (person) {
            tasks.push({
              videoId: video.id,
              videoTitle: video.title,
              videoNumber: video.number,
              phase: phaseName,
              person,
              isStart: isSameDay(date, startDate),
              isEnd: isSameDay(date, endDate),
            });
          }
        }
      }

      // Check for publish date
      if (video.publishDate && dateStr === video.publishDate) {
        const creator = config.team.find(p => p.role === 'creator');
        if (creator) {
          tasks.push({
            videoId: video.id,
            videoTitle: video.title,
            videoNumber: video.number,
            phase: 'publish',
            person: creator,
            isStart: true,
            isEnd: true,
          });
        }
      }
    }

    return tasks;
  };

  // Group tasks by person
  const groupTasksByPerson = (tasks: DayTask[]): Map<string, DayTask[]> => {
    const grouped = new Map<string, DayTask[]>();
    for (const task of tasks) {
      const existing = grouped.get(task.person.id) || [];
      grouped.set(task.person.id, [...existing, task]);
    }
    return grouped;
  };

  // Drag handlers for task cards
  const handleDragStart = (e: React.DragEvent, task: DayTask) => {
    if (task.phase === 'publish') return; // Don't allow dragging publish events
    setDraggedTask(task);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, date: Date) => {
    e.preventDefault();
    if (draggedTask) {
      setDragOverDate(format(date, 'yyyy-MM-dd'));
    }
  };

  const handleDragLeave = () => {
    setDragOverDate(null);
  };

  const handleDrop = (e: React.DragEvent, date: Date) => {
    e.preventDefault();
    setDragOverDate(null);

    if (!draggedTask) {
      return;
    }

    // Check if this is a valid phase (not publish)
    const phase = draggedTask.phase;
    if (phase === 'publish') {
      setDraggedTask(null);
      return;
    }

    const validPhases = ['script', 'storyboard', 'shoot', 'edit', 'polish', 'review'] as const;
    if (!validPhases.includes(phase as typeof validPhases[number])) {
      setDraggedTask(null);
      return;
    }

    const phaseName = phase as keyof Video['phases'];
    const video = videos.find((v) => v.id === draggedTask.videoId);
    if (!video) {
      setDraggedTask(null);
      return;
    }

    const phaseData = video.phases[phaseName];
    const oldStart = phaseData.startDate ? parseISO(phaseData.startDate) : null;
    const newStart = date;

    if (!oldStart) {
      setDraggedTask(null);
      return;
    }

    // Calculate new end date based on duration
    const daysDiff = differenceInDays(parseISO(phaseData.endDate || phaseData.startDate!), oldStart);
    const newEnd = addDays(newStart, daysDiff);

    // Dispatch update to move this phase
    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        videoId: draggedTask.videoId,
        phaseName,
        updates: {
          startDate: format(newStart, 'yyyy-MM-dd'),
          endDate: format(newEnd, 'yyyy-MM-dd'),
          isManualOverride: true,
        },
      },
    });

    setDraggedTask(null);
  };

  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const goToToday = () => setCurrentMonth(new Date());

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-bright font-display">Calendar</h1>
          <p className="text-subtle text-sm mt-1">
            Monthly view of tasks by person
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={goToToday}
            className="px-3 py-2 bg-elevated text-text rounded-lg hover:bg-muted transition-colors text-sm"
          >
            Today
          </button>
          <button
            onClick={prevMonth}
            className="p-2 bg-elevated rounded-lg hover:bg-muted transition-colors"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-lg font-semibold text-bright min-w-[160px] text-center">
            {format(currentMonth, 'MMMM yyyy')}
          </span>
          <button
            onClick={nextMonth}
            className="p-2 bg-elevated rounded-lg hover:bg-muted transition-colors"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs">
        <div className="flex items-center gap-4">
          <span className="text-subtle">Phases:</span>
          {Object.entries(phaseColors).map(([phase, color]) => (
            <div key={phase} className="flex items-center gap-1">
              <span style={{ color }}>{phaseIcons[phase]}</span>
              <span className="text-text capitalize">{phase}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 ml-auto">
          <span className="text-subtle">Team:</span>
          {config.team.map((person) => (
            <div key={person.id} className="flex items-center gap-1">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: person.color }}
              />
              <span className="text-text">{person.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-deep rounded-xl border border-white/5 overflow-hidden">
        {/* Day headers */}
        <div className="grid grid-cols-7 border-b border-white/10">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
            <div
              key={day}
              className="p-3 text-center text-sm font-medium text-subtle border-r border-white/5 last:border-r-0"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Calendar days */}
        <div className="grid grid-cols-7">
          {calendarDays.map((day, index) => {
            if (!day) {
              return (
                <div
                  key={`empty-${index}`}
                  className="min-h-[120px] bg-void/50 border-r border-b border-white/5"
                />
              );
            }

            const tasks = getTasksForDay(day);
            const tasksByPerson = groupTasksByPerson(tasks);
            const isCurrentMonth = isSameMonth(day, currentMonth);
            const isTodayDate = isToday(day);
            const dateStr = format(day, 'yyyy-MM-dd');
            const isDayOff = config.daysOff.some(
              (d) => d.date === dateStr
            );
            const isDropTarget = dragOverDate === dateStr;

            return (
              <div
                key={day.toISOString()}
                className={`min-h-[120px] border-r border-b border-white/5 p-1 transition-colors ${
                  isDropTarget
                    ? 'bg-accent/20 ring-2 ring-accent ring-inset'
                    : !isCurrentMonth
                    ? 'bg-void/50'
                    : ''
                } ${isDayOff ? 'bg-danger/5' : ''}`}
                onDragOver={(e) => handleDragOver(e, day)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, day)}
              >
                {/* Day number */}
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-xs font-mono px-1.5 py-0.5 rounded ${
                      isTodayDate
                        ? 'bg-accent text-black font-bold'
                        : isCurrentMonth
                        ? 'text-text'
                        : 'text-dim'
                    }`}
                  >
                    {format(day, 'd')}
                  </span>
                  {isDayOff && (
                    <span className="text-[10px] text-danger">OFF</span>
                  )}
                </div>

                {/* Tasks - scrollable container showing all tasks */}
                <div className="space-y-0.5 max-h-[90px] overflow-y-auto scrollbar-thin">
                  {Array.from(tasksByPerson.entries()).map(([personId, personTasks]) => {
                    const person = config.team.find((p) => p.id === personId);
                    return (
                      <div key={personId} className="space-y-0.5">
                        {personTasks.map((task, i) => {
                          const canDrag = task.phase !== 'publish';
                          const isDragging = draggedTask?.videoId === task.videoId && draggedTask?.phase === task.phase;

                          return (
                            <div
                              key={`${task.videoId}-${task.phase}-${i}`}
                              draggable={canDrag}
                              onDragStart={(e) => handleDragStart(e, task)}
                              className={`flex items-center gap-1 px-1 py-0.5 rounded text-[10px] truncate transition-all ${
                                canDrag ? 'cursor-grab hover:ring-1 hover:ring-white/30' : ''
                              } ${isDragging ? 'opacity-50 scale-95' : ''}`}
                              style={{
                                backgroundColor: `${phaseColors[task.phase] || '#888'}20`,
                                borderLeft: `2px solid ${person?.color || '#888'}`,
                              }}
                              title={`${task.videoTitle}: ${task.phase}${canDrag ? ' (drag to move)' : ''}`}
                            >
                              <span style={{ color: phaseColors[task.phase] }}>
                                {phaseIcons[task.phase]}
                              </span>
                              <span className="text-text truncate">
                                V{task.videoNumber}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Today's Tasks Summary */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
          <CalendarIcon className="text-accent" size={20} />
          Today's Tasks ({format(new Date(), 'EEEE, MMM d')})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {config.team.map((person) => {
            const todayTasks = getTasksForDay(new Date()).filter(
              (t) => t.person.id === person.id
            );

            return (
              <div
                key={person.id}
                className="bg-elevated rounded-lg p-4 border-l-4"
                style={{ borderLeftColor: person.color }}
              >
                <h3 className="font-medium text-bright mb-2">{person.name}</h3>
                {todayTasks.length === 0 ? (
                  <p className="text-subtle text-sm">No tasks scheduled</p>
                ) : (
                  <ul className="space-y-2">
                    {todayTasks.map((task, i) => (
                      <li
                        key={`${task.videoId}-${task.phase}-${i}`}
                        className="flex items-center gap-2 text-sm"
                      >
                        <span style={{ color: phaseColors[task.phase] }}>
                          {phaseIcons[task.phase]}
                        </span>
                        <span className="text-text">
                          {task.videoTitle}: <span className="capitalize">{task.phase}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
