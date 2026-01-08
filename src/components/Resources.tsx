import { useMemo } from 'react';
import {
  format,
  parseISO,
  eachDayOfInterval,
  addDays,
  startOfWeek,
  isToday,
  getDay,
} from 'date-fns';
import { Users, Calendar, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../lib/store';
import { getResourceAllocation, isWorkDay } from '../lib/scheduler';

export function Resources() {
  const { state, dispatch } = useApp();
  const { videos, config } = state;

  // Calculate date range (2 weeks)
  const today = new Date();
  const startDate = startOfWeek(today, { weekStartsOn: 1 });
  const endDate = addDays(startDate, 13);

  const days = useMemo(
    () => eachDayOfInterval({ start: startDate, end: endDate }),
    [startDate, endDate]
  );

  const allocations = useMemo(
    () => getResourceAllocation(videos, config, { start: startDate, end: endDate }),
    [videos, config, startDate, endDate]
  );

  // Calculate utilization per person per day
  const getPersonDayAllocation = (personId: string, date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return allocations.filter(
      (a) => a.person.id === personId && a.date === dateStr
    );
  };

  // Calculate weekly stats
  const getWeeklyStats = (personId: string) => {
    const person = config.team.find((p) => p.id === personId);
    if (!person) return { workDays: 0, busyDays: 0, idleDays: 0, utilization: 0 };

    let workDays = 0;
    let busyDays = 0;

    days.forEach((day) => {
      if (isWorkDay(day, personId, config)) {
        workDays++;
        const dayAllocations = getPersonDayAllocation(personId, day);
        if (dayAllocations.length > 0) {
          busyDays++;
        }
      }
    });

    const idleDays = workDays - busyDays;
    const utilization = workDays > 0 ? Math.round((busyDays / workDays) * 100) : 0;

    return { workDays, busyDays, idleDays, utilization };
  };

  // Handle adding day off
  const handleAddDayOff = (personId: string, date: string) => {
    dispatch({
      type: 'ADD_DAY_OFF',
      payload: { personId, date },
    });
  };

  // Handle removing day off
  const handleRemoveDayOff = (personId: string, date: string) => {
    dispatch({
      type: 'REMOVE_DAY_OFF',
      payload: { personId, date },
    });
  };

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-bright flex items-center gap-3">
          <Users className="text-accent" />
          Resources
        </h1>
        <p className="text-subtle mt-1">
          Team availability and workload distribution
        </p>
      </div>

      {/* Team Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {config.team.map((person) => {
          const stats = getWeeklyStats(person.id);
          const isOverloaded = stats.utilization > 90;
          const isIdle = stats.utilization < 50;

          return (
            <div
              key={person.id}
              className={`bg-surface rounded-xl p-6 border ${
                isOverloaded
                  ? 'border-danger/30'
                  : isIdle
                  ? 'border-warning/30'
                  : 'border-white/5'
              }`}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-bold text-white"
                    style={{ backgroundColor: person.color }}
                  >
                    {person.name.charAt(0)}
                  </div>
                  <div>
                    <h3 className="font-semibold text-bright">{person.name}</h3>
                    <p className="text-sm text-subtle capitalize">{person.role}</p>
                  </div>
                </div>
                {isOverloaded && (
                  <div className="flex items-center gap-1 text-danger">
                    <AlertTriangle size={16} />
                    <span className="text-xs font-medium">Overloaded</span>
                  </div>
                )}
                {isIdle && (
                  <div className="flex items-center gap-1 text-warning">
                    <AlertTriangle size={16} />
                    <span className="text-xs font-medium">Underutilized</span>
                  </div>
                )}
              </div>

              {/* Utilization Bar */}
              <div className="mb-4">
                <div className="flex items-center justify-between text-sm mb-1">
                  <span className="text-subtle">2-Week Utilization</span>
                  <span
                    className={`font-mono font-bold ${
                      isOverloaded
                        ? 'text-danger'
                        : isIdle
                        ? 'text-warning'
                        : 'text-safe'
                    }`}
                  >
                    {stats.utilization}%
                  </span>
                </div>
                <div className="h-2 bg-elevated rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isOverloaded
                        ? 'bg-danger'
                        : isIdle
                        ? 'bg-warning'
                        : 'bg-safe'
                    }`}
                    style={{ width: `${stats.utilization}%` }}
                  />
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 bg-elevated rounded-lg">
                  <p className="text-xs text-subtle">Work Days</p>
                  <p className="text-lg font-bold text-bright font-mono">
                    {stats.workDays}
                  </p>
                </div>
                <div className="p-2 bg-elevated rounded-lg">
                  <p className="text-xs text-subtle">Busy Days</p>
                  <p className="text-lg font-bold text-safe font-mono">
                    {stats.busyDays}
                  </p>
                </div>
                <div className="p-2 bg-elevated rounded-lg">
                  <p className="text-xs text-subtle">Idle Days</p>
                  <p
                    className={`text-lg font-bold font-mono ${
                      stats.idleDays > 3 ? 'text-warning' : 'text-subtle'
                    }`}
                  >
                    {stats.idleDays}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Detailed Calendar View */}
      <div className="bg-surface rounded-xl border border-white/5 overflow-hidden">
        <div className="p-4 border-b border-white/5">
          <h2 className="font-semibold text-bright flex items-center gap-2">
            <Calendar size={18} />
            Daily Breakdown
          </h2>
          <p className="text-sm text-subtle mt-1">
            Click on a day to toggle time off. Shows task assignments.
          </p>
        </div>

        {/* Calendar Header */}
        <div className="flex border-b border-white/5">
          <div className="w-32 flex-shrink-0 p-3 bg-elevated border-r border-white/5">
            <span className="text-sm font-semibold text-bright">Team</span>
          </div>
          <div className="flex-1 flex">
            {days.map((day, i) => {
              const isWeekend = getDay(day) === 0 || getDay(day) === 6;
              const isSaturday = getDay(day) === 6;

              return (
                <div
                  key={i}
                  className={`flex-1 min-w-[60px] p-2 text-center border-r border-white/5 last:border-r-0 ${
                    isToday(day)
                      ? 'bg-accent/20'
                      : isWeekend
                      ? 'bg-elevated/50'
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

        {/* Person Rows */}
        {config.team.map((person) => (
          <div
            key={person.id}
            className="flex border-b border-white/5 last:border-b-0"
          >
            {/* Person Name */}
            <div className="w-32 flex-shrink-0 p-3 bg-elevated border-r border-white/5 flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: person.color }}
              />
              <span className="text-sm font-medium text-bright truncate">
                {person.name}
              </span>
            </div>

            {/* Day Cells */}
            <div className="flex-1 flex">
              {days.map((day, i) => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const isWeekend = getDay(day) === 0 || getDay(day) === 6;
                const isDayOff = config.daysOff.some(
                  (d) => d.personId === person.id && d.date === dateStr
                );
                const dayAllocations = getPersonDayAllocation(person.id, day);
                const isWorkingDay = isWorkDay(day, person.id, config);

                return (
                  <div
                    key={i}
                    onClick={() => {
                      if (isDayOff) {
                        handleRemoveDayOff(person.id, dateStr);
                      } else if (isWorkingDay || !isWeekend) {
                        handleAddDayOff(person.id, dateStr);
                      }
                    }}
                    className={`flex-1 min-w-[60px] min-h-[80px] p-1 border-r border-white/5 last:border-r-0 cursor-pointer transition-colors ${
                      isDayOff
                        ? 'bg-danger/20 hover:bg-danger/30'
                        : isToday(day)
                        ? 'bg-accent/10 hover:bg-accent/20'
                        : isWeekend
                        ? 'bg-elevated/30 hover:bg-elevated/50'
                        : 'hover:bg-elevated/30'
                    }`}
                  >
                    {isDayOff ? (
                      <div className="h-full flex items-center justify-center">
                        <span className="text-xs text-danger font-medium">OFF</span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {dayAllocations.map((alloc, j) => {
                          const video = videos.find((v) => v.id === alloc.videoId);
                          return (
                            <div
                              key={j}
                              className="px-1 py-0.5 rounded text-[10px] truncate"
                              style={{
                                backgroundColor: `${person.color}30`,
                                color: person.color,
                              }}
                              title={`${video?.title}: ${alloc.phase}`}
                            >
                              V{video?.number}: {alloc.phase.slice(0, 3)}
                            </div>
                          );
                        })}
                        {dayAllocations.length === 0 && isWorkingDay && (
                          <div className="h-full flex items-center justify-center">
                            <span className="text-[10px] text-muted">—</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Days Off List */}
      {config.daysOff.length > 0 && (
        <div className="bg-surface rounded-xl p-6 border border-white/5">
          <h2 className="font-semibold text-bright mb-4">Scheduled Days Off</h2>
          <div className="flex flex-wrap gap-2">
            {config.daysOff.map((dayOff, i) => {
              const person = config.team.find((p) => p.id === dayOff.personId);
              return (
                <div
                  key={i}
                  className="flex items-center gap-2 px-3 py-2 bg-elevated rounded-lg"
                >
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: person?.color }}
                  />
                  <span className="text-sm text-text">{person?.name}</span>
                  <span className="text-sm font-mono text-subtle">
                    {format(parseISO(dayOff.date), 'MMM d')}
                  </span>
                  <button
                    onClick={() => handleRemoveDayOff(dayOff.personId, dayOff.date)}
                    className="text-subtle hover:text-danger transition-colors"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recommendations */}
      <div className="bg-accent/10 border border-accent/30 rounded-xl p-6">
        <h2 className="font-semibold text-accent mb-3 flex items-center gap-2">
          <CheckCircle2 size={18} />
          Resource Optimization Tips
        </h2>
        <ul className="space-y-2 text-sm text-text">
          <li>
            • <strong>Saturday shoots</strong>: Plan to batch 2-3 videos per session
          </li>
          <li>
            • <strong>Editor pipelining</strong>: Start storyboard while previous
            video is in editing
          </li>
          <li>
            • <strong>Buffer building</strong>: Aim for 2 videos ready before
            considering faster cadence
          </li>
          <li>
            • <strong>Analysis sessions</strong>: Schedule bi-weekly review blocks
            with your editor
          </li>
        </ul>
      </div>
    </div>
  );
}
