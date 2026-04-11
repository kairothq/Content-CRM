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
} from 'lucide-react';
import { useApp } from '../lib/store';
import type { Person } from '../lib/types';

// Index-based color palette for phases (matches scheduler's PHASE_COLORS)
const PHASE_COLORS = [
  '#8b5cf6', '#3b82f6', '#ef4444', '#f59e0b', '#22c55e',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
];

interface DayTask {
  projectId: string;
  projectTitle: string;
  projectNumber: number;
  phaseName: string;
  phaseIndex: number;
  person: Person;
  isStart: boolean;
  isEnd: boolean;
}

export function Calendar() {
  const { state, dispatch } = useApp();
  const { projects, config } = state;
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [draggedTask, setDraggedTask] = useState<DayTask | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  // Get all days in the current month view (including padding days)
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const startDay = getDay(monthStart);

    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
    const paddingBefore = Array(startDay).fill(null);
    const totalDays = paddingBefore.length + daysInMonth.length;
    const paddingAfter = Array((7 - (totalDays % 7)) % 7).fill(null);

    return [...paddingBefore, ...daysInMonth, ...paddingAfter];
  }, [currentMonth]);

  // Get tasks for each day — iterates project.phases array dynamically
  const getTasksForDay = (date: Date): DayTask[] => {
    const tasks: DayTask[] = [];
    const dateStr = format(date, 'yyyy-MM-dd');

    for (const project of projects) {
      if (project.status === 'published') continue;

      project.phases.forEach((phase, phaseIndex) => {
        if (!phase.startDate || !phase.endDate) return;

        const startDate = parseISO(phase.startDate);
        const endDate = parseISO(phase.endDate);

        if (date >= startDate && date <= endDate) {
          const person = config.team.find((p) => p.id === phase.assigneeId);
          if (person) {
            tasks.push({
              projectId: project.id,
              projectTitle: project.title,
              projectNumber: project.number,
              phaseName: phase.name,
              phaseIndex,
              person,
              isStart: isSameDay(date, startDate),
              isEnd: isSameDay(date, endDate),
            });
          }
        }
      });

      // Publish date marker
      if (project.publishDate && dateStr === project.publishDate) {
        const firstPerson = config.team[0];
        if (firstPerson) {
          tasks.push({
            projectId: project.id,
            projectTitle: project.title,
            projectNumber: project.number,
            phaseName: 'publish',
            phaseIndex: -1,
            person: firstPerson,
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

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, task: DayTask) => {
    if (task.phaseName === 'publish') return;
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

    if (!draggedTask || draggedTask.phaseName === 'publish') {
      setDraggedTask(null);
      return;
    }

    const project = projects.find((p) => p.id === draggedTask.projectId);
    if (!project) {
      setDraggedTask(null);
      return;
    }

    const phaseData = project.phases.find((ph) => ph.name === draggedTask.phaseName);
    if (!phaseData?.startDate) {
      setDraggedTask(null);
      return;
    }

    const oldStart = parseISO(phaseData.startDate);
    const newStart = date;
    const daysDiff = differenceInDays(
      parseISO(phaseData.endDate || phaseData.startDate),
      oldStart
    );
    const newEnd = addDays(newStart, daysDiff);

    dispatch({
      type: 'UPDATE_PHASE',
      payload: {
        projectId: draggedTask.projectId,
        phaseName: draggedTask.phaseName,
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

  // Derive unique phase names from all projects for the legend
  const allPhaseNames = useMemo(() => {
    const names = new Set<string>();
    for (const project of projects) {
      project.phases.forEach((ph) => names.add(ph.name));
    }
    return Array.from(names);
  }, [projects]);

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
        <div className="flex items-center gap-4 flex-wrap">
          <span className="text-subtle">Phases:</span>
          {allPhaseNames.map((name, idx) => (
            <div key={name} className="flex items-center gap-1">
              <div
                className="w-2 h-2 rounded-sm"
                style={{ backgroundColor: PHASE_COLORS[idx % PHASE_COLORS.length] }}
              />
              <span className="text-text">{name}</span>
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
            const isDayOff = config.daysOff.some((d) => d.date === dateStr);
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

                {/* Tasks */}
                <div className="space-y-0.5 max-h-[90px] overflow-y-auto scrollbar-thin">
                  {Array.from(tasksByPerson.entries()).map(([personId, personTasks]) => {
                    const person = config.team.find((p) => p.id === personId);
                    return (
                      <div key={personId} className="space-y-0.5">
                        {personTasks.map((task, i) => {
                          const canDrag = task.phaseName !== 'publish';
                          const isDragging =
                            draggedTask?.projectId === task.projectId &&
                            draggedTask?.phaseName === task.phaseName;
                          const phaseColor =
                            task.phaseIndex >= 0
                              ? PHASE_COLORS[task.phaseIndex % PHASE_COLORS.length]
                              : '#10b981';

                          return (
                            <div
                              key={`${task.projectId}-${task.phaseName}-${i}`}
                              draggable={canDrag}
                              onDragStart={(e) => handleDragStart(e, task)}
                              className={`flex items-center gap-1 px-1 py-0.5 rounded text-[10px] truncate transition-all ${
                                canDrag ? 'cursor-grab hover:ring-1 hover:ring-white/30' : ''
                              } ${isDragging ? 'opacity-50 scale-95' : ''}`}
                              style={{
                                backgroundColor: `${phaseColor}20`,
                                borderLeft: `2px solid ${person?.color || '#888'}`,
                              }}
                              title={`${task.projectTitle}: ${task.phaseName}${canDrag ? ' (drag to move)' : ''}`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: phaseColor }}
                              />
                              <span className="text-text truncate">
                                P{task.projectNumber}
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
                    {todayTasks.map((task, i) => {
                      const phaseColor =
                        task.phaseIndex >= 0
                          ? PHASE_COLORS[task.phaseIndex % PHASE_COLORS.length]
                          : '#10b981';
                      return (
                        <li
                          key={`${task.projectId}-${task.phaseName}-${i}`}
                          className="flex items-center gap-2 text-sm"
                        >
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: phaseColor }}
                          />
                          <span className="text-text">
                            {task.projectTitle}:{' '}
                            <span className="capitalize">{task.phaseName}</span>
                          </span>
                        </li>
                      );
                    })}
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
