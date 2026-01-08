import { useMemo } from 'react';
import { format, parseISO, differenceInDays } from 'date-fns';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  TrendingUp,
  Calendar,
  Video,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../lib/store';
import { calculateBufferStatus, detectConflicts } from '../lib/scheduler';
import { BufferGauge } from './BufferGauge';

export function Dashboard() {
  const { state, dispatch } = useApp();
  const { videos, config } = state;

  const bufferStatus = useMemo(
    () => calculateBufferStatus(videos, config),
    [videos, config]
  );

  const conflicts = useMemo(
    () => detectConflicts(videos, config),
    [videos, config]
  );

  const publishedVideos = videos.filter((v) => v.status === 'published');
  const readyVideos = videos.filter((v) => v.status === 'ready');
  const inProgressVideos = videos.filter(
    (v) => v.status !== 'published' && v.status !== 'ready' && v.status !== 'idea'
  );

  // Next video to be ready
  const nextVideo = inProgressVideos[0];

  // Upcoming deadlines
  const upcomingDeadlines = videos
    .filter((v) => v.publishDate && v.status !== 'published')
    .sort((a, b) => {
      if (!a.publishDate || !b.publishDate) return 0;
      return parseISO(a.publishDate).getTime() - parseISO(b.publishDate).getTime();
    })
    .slice(0, 3);

  return (
    <div className="space-y-8 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-bright">Mission Control</h1>
        <p className="text-subtle mt-1">Content production status at a glance</p>
      </div>

      {/* Buffer Gauge - Hero Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <BufferGauge status={bufferStatus} />
        </div>

        {/* Quick Stats */}
        <div className="space-y-4">
          <StatCard
            icon={<CheckCircle2 className="text-safe" />}
            label="Ready to Publish"
            value={readyVideos.length}
            sublabel={`Target: ${config.constraints.targetBufferVideos}`}
            status={readyVideos.length >= config.constraints.targetBufferVideos ? 'safe' : 'warning'}
          />
          <StatCard
            icon={<Clock className="text-info" />}
            label="In Pipeline"
            value={inProgressVideos.length}
            sublabel="Videos being worked on"
          />
          <StatCard
            icon={<Video className="text-accent" />}
            label="Published"
            value={publishedVideos.length}
            sublabel="Total videos shipped"
          />
        </div>
      </div>

      {/* Alerts */}
      {conflicts.length > 0 && (
        <div className="bg-danger/10 border border-danger/30 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <AlertTriangle className="text-danger" size={20} />
            <h3 className="font-semibold text-danger">Schedule Conflicts</h3>
          </div>
          <ul className="space-y-2">
            {conflicts.map((conflict, i) => (
              <li key={i} className="text-sm text-text flex items-start gap-2">
                <span className="text-danger">•</span>
                {conflict.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Next Up */}
        <div className="bg-surface rounded-xl p-6 border border-white/5">
          <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
            <TrendingUp size={20} className="text-accent" />
            Next Video Progress
          </h2>

          {nextVideo ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xl font-bold text-bright">{nextVideo.title}</span>
                <span className="px-3 py-1 rounded-full text-xs font-mono bg-accent/20 text-accent">
                  {nextVideo.status.replace('_', ' ')}
                </span>
              </div>

              {/* Phase Progress */}
              <div className="space-y-3">
                {Object.entries(nextVideo.phases).map(([name, phase]) => (
                  <PhaseRow key={name} name={name} phase={phase} />
                ))}
              </div>

              {nextVideo.publishDate && (
                <div className="pt-4 border-t border-white/10 flex items-center justify-between">
                  <span className="text-subtle">Expected Ready</span>
                  <span className="font-mono text-bright">
                    {format(parseISO(nextVideo.publishDate), 'EEE, MMM d')}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-subtle">No videos in progress</p>
          )}
        </div>

        {/* Upcoming Deadlines */}
        <div className="bg-surface rounded-xl p-6 border border-white/5">
          <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
            <Calendar size={20} className="text-warning" />
            Upcoming Deadlines
          </h2>

          {upcomingDeadlines.length > 0 ? (
            <div className="space-y-3">
              {upcomingDeadlines.map((video) => (
                <DeadlineRow key={video.id} video={video} />
              ))}
            </div>
          ) : (
            <p className="text-subtle">No upcoming deadlines</p>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">Quick Actions</h2>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => dispatch({ type: 'ADD_VIDEO', payload: { isSponsored: false, videoType: 'personal' } })}
            className="px-4 py-2 bg-accent/20 text-accent rounded-lg hover:bg-accent/30 transition-colors flex items-center gap-2"
          >
            <Video size={16} />
            Add Video
          </button>
          <button
            onClick={() => dispatch({ type: 'SET_VIEW', payload: 'simulator' })}
            className="px-4 py-2 bg-elevated text-text rounded-lg hover:bg-muted transition-colors flex items-center gap-2"
          >
            <ArrowRight size={16} />
            Run What-If
          </button>
          <button
            onClick={() => dispatch({ type: 'SET_VIEW', payload: 'timeline' })}
            className="px-4 py-2 bg-elevated text-text rounded-lg hover:bg-muted transition-colors flex items-center gap-2"
          >
            <Calendar size={16} />
            View Timeline
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sublabel,
  status,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sublabel: string;
  status?: 'safe' | 'warning' | 'danger';
}) {
  const statusClasses = {
    safe: 'border-safe/30 bg-safe/5',
    warning: 'border-warning/30 bg-warning/5',
    danger: 'border-danger/30 bg-danger/5',
  };

  return (
    <div
      className={`bg-surface rounded-xl p-4 border ${
        status ? statusClasses[status] : 'border-white/5'
      }`}
    >
      <div className="flex items-center gap-3">
        {icon}
        <div>
          <p className="text-xs text-subtle uppercase tracking-wider">{label}</p>
          <p className="text-2xl font-bold text-bright">{value}</p>
          <p className="text-xs text-subtle">{sublabel}</p>
        </div>
      </div>
    </div>
  );
}

function PhaseRow({
  name,
  phase,
}: {
  name: string;
  phase: { status: string; startDate?: string; endDate?: string };
}) {
  const statusColors = {
    pending: 'bg-muted',
    in_progress: 'bg-info',
    completed: 'bg-safe',
    blocked: 'bg-danger',
  };

  return (
    <div className="flex items-center gap-3">
      <div
        className={`w-2 h-2 rounded-full ${
          statusColors[phase.status as keyof typeof statusColors] || 'bg-muted'
        }`}
      />
      <span className="text-sm text-text capitalize flex-1">{name}</span>
      {phase.startDate && (
        <span className="text-xs font-mono text-subtle">
          {format(parseISO(phase.startDate), 'MMM d')}
          {phase.endDate && phase.endDate !== phase.startDate && (
            <> - {format(parseISO(phase.endDate), 'MMM d')}</>
          )}
        </span>
      )}
    </div>
  );
}

function DeadlineRow({ video }: { video: { id: string; title: string; publishDate?: string } }) {
  if (!video.publishDate) return null;

  const daysUntil = differenceInDays(parseISO(video.publishDate), new Date());
  const urgency =
    daysUntil <= 2 ? 'danger' : daysUntil <= 5 ? 'warning' : 'safe';

  const urgencyColors = {
    safe: 'text-safe',
    warning: 'text-warning',
    danger: 'text-danger',
  };

  return (
    <div className="flex items-center justify-between p-3 bg-elevated rounded-lg">
      <span className="font-medium text-text">{video.title}</span>
      <div className="text-right">
        <p className="font-mono text-sm text-bright">
          {format(parseISO(video.publishDate), 'EEE, MMM d')}
        </p>
        <p className={`text-xs ${urgencyColors[urgency]}`}>
          {daysUntil === 0
            ? 'Today'
            : daysUntil === 1
            ? 'Tomorrow'
            : `${daysUntil} days`}
        </p>
      </div>
    </div>
  );
}
