import { useState, useCallback } from 'react';
import { format, parseISO, differenceInDays } from 'date-fns';
import {
  FileText,
  Lightbulb,
  Video,
  Scissors,
  CheckCircle2,
  Upload,
  Trash2,
  Plus,
  Clock,
  AlertTriangle,
  Briefcase,
  User,
  Edit3,
  Pause,
  Play,
} from 'lucide-react';
import { useApp } from '../lib/store';
import type { Video as VideoType, VideoStatus } from '../lib/types';

const stages: {
  id: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  statuses: VideoStatus[];
}[] = [
  {
    id: 'scripting',
    label: 'Scripting',
    icon: <FileText size={16} />,
    color: '#e8ff47',
    statuses: ['idea', 'scripting', 'script_done'],
  },
  {
    id: 'storyboard',
    label: 'Storyboard',
    icon: <Lightbulb size={16} />,
    color: '#70a1ff',
    statuses: ['storyboarding', 'storyboard_review', 'ready_to_shoot'],
  },
  {
    id: 'shooting',
    label: 'Shooting',
    icon: <Video size={16} />,
    color: '#ff4757',
    statuses: ['shooting', 'shot_done'],
  },
  {
    id: 'editing',
    label: 'Editing',
    icon: <Scissors size={16} />,
    color: '#ffa502',
    statuses: ['editing', 'edit_review', 'polishing'],
  },
  {
    id: 'ready',
    label: 'Ready',
    icon: <CheckCircle2 size={16} />,
    color: '#2ed573',
    statuses: ['ready'],
  },
  {
    id: 'published',
    label: 'Published',
    icon: <Upload size={16} />,
    color: '#a4b0be',
    statuses: ['published'],
  },
];

const statusOrder: VideoStatus[] = [
  'idea', 'scripting', 'script_done',
  'storyboarding', 'storyboard_review', 'ready_to_shoot',
  'shooting', 'shot_done',
  'editing', 'edit_review', 'polishing',
  'ready', 'published',
];

export function Pipeline() {
  const { state, dispatch } = useApp();
  const { videos } = state;
  const [draggedVideo, setDraggedVideo] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [dragOverVideo, setDragOverVideo] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoType | null>(null);

  const getVideosForStage = useCallback((statuses: VideoStatus[]) => {
    return videos
      .filter((v) => statuses.includes(v.status))
      .sort((a, b) => a.priority - b.priority); // Sort by priority
  }, [videos]);

  const handleDragStart = (e: React.DragEvent, videoId: string) => {
    setDraggedVideo(videoId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, stageId: string) => {
    e.preventDefault();
    setDragOverStage(stageId);
  };

  const handleDragLeave = () => {
    setDragOverStage(null);
  };

  const handleVideoDragOver = (e: React.DragEvent, videoId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (videoId !== draggedVideo) {
      setDragOverVideo(videoId);
    }
  };

  const handleVideoDragLeave = () => {
    setDragOverVideo(null);
  };

  const handleVideoDropOn = (e: React.DragEvent, targetVideoId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverVideo(null);
    setDragOverStage(null);

    if (!draggedVideo || draggedVideo === targetVideoId) {
      setDraggedVideo(null);
      return;
    }

    const sourceVideo = videos.find((v) => v.id === draggedVideo);
    const targetVideo = videos.find((v) => v.id === targetVideoId);
    if (!sourceVideo || !targetVideo) return;

    // Check if they're in the same stage (same status group)
    const sourceStage = stages.find((s) => s.statuses.includes(sourceVideo.status));
    const targetStage = stages.find((s) => s.statuses.includes(targetVideo.status));

    if (sourceStage && targetStage && sourceStage.id === targetStage.id) {
      // Same stage - swap priorities
      dispatch({
        type: 'SWAP_VIDEO_PRIORITY',
        payload: { videoId1: draggedVideo, videoId2: targetVideoId },
      });
    } else {
      // Different stage - move to target's stage status
      const newStatus = targetStage?.statuses[0] || targetVideo.status;
      if (newStatus === 'published') {
        dispatch({
          type: 'PUBLISH_VIDEO',
          payload: { id: draggedVideo, date: format(new Date(), 'yyyy-MM-dd') },
        });
      } else {
        dispatch({
          type: 'UPDATE_VIDEO_STATUS',
          payload: { id: draggedVideo, status: newStatus },
        });
      }
    }

    setDraggedVideo(null);
  };

  const handleDrop = (e: React.DragEvent, targetStatuses: VideoStatus[]) => {
    e.preventDefault();
    setDragOverStage(null);
    setDragOverVideo(null);

    if (!draggedVideo) return;

    const video = videos.find((v) => v.id === draggedVideo);
    if (!video) return;

    // Get first status of target stage
    const newStatus = targetStatuses[0];

    if (newStatus === 'published') {
      dispatch({
        type: 'PUBLISH_VIDEO',
        payload: { id: draggedVideo, date: format(new Date(), 'yyyy-MM-dd') },
      });
    } else {
      dispatch({
        type: 'UPDATE_VIDEO_STATUS',
        payload: { id: draggedVideo, status: newStatus },
      });
    }

    setDraggedVideo(null);
  };

  const handleDelete = (videoId: string) => {
    if (confirm('Are you sure you want to delete this video?')) {
      dispatch({ type: 'REMOVE_VIDEO', payload: videoId });
    }
  };

  const advanceVideo = (video: VideoType) => {
    const currentIndex = statusOrder.indexOf(video.status);
    if (currentIndex < statusOrder.length - 1) {
      const newStatus = statusOrder[currentIndex + 1];
      if (newStatus === 'published') {
        dispatch({
          type: 'PUBLISH_VIDEO',
          payload: { id: video.id, date: format(new Date(), 'yyyy-MM-dd') },
        });
      } else {
        dispatch({
          type: 'UPDATE_VIDEO_STATUS',
          payload: { id: video.id, status: newStatus },
        });
      }
    }
  };

  const handlePause = (videoId: string) => {
    dispatch({ type: 'TOGGLE_PAUSE_VIDEO', payload: videoId });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-bright font-display">Pipeline</h1>
          <p className="text-subtle text-sm mt-1">
            Drag videos between stages or click to advance
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="btn btn-primary"
        >
          <Plus size={16} />
          Add Video
        </button>
      </div>

      {/* Kanban Board */}
      <div className="flex gap-3 overflow-x-auto pb-4" style={{ minHeight: '70vh' }}>
        {stages.map((stage) => {
          const stageVideos = getVideosForStage(stage.statuses);
          const isDragOver = dragOverStage === stage.id;

          return (
            <div
              key={stage.id}
              className={`flex-shrink-0 w-64 rounded-xl border transition-colors ${
                isDragOver
                  ? 'border-accent bg-accent-dim'
                  : 'border-white/8 bg-deep'
              }`}
              onDragOver={(e) => handleDragOver(e, stage.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, stage.statuses)}
            >
              {/* Column Header */}
              <div
                className="p-3 border-b border-white/8 flex items-center justify-between"
                style={{ borderTopColor: stage.color, borderTopWidth: '2px', borderTopLeftRadius: '12px', borderTopRightRadius: '12px' }}
              >
                <div className="flex items-center gap-2">
                  <span style={{ color: stage.color }}>{stage.icon}</span>
                  <span className="font-medium text-sm text-bright">{stage.label}</span>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-surface text-subtle">
                  {stageVideos.length}
                </span>
              </div>

              {/* Cards */}
              <div className="p-2 space-y-2 min-h-[300px]">
                {stageVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    stageColor={stage.color}
                    isDragging={draggedVideo === video.id}
                    isDropTarget={dragOverVideo === video.id}
                    onDragStart={handleDragStart}
                    onDragOver={handleVideoDragOver}
                    onDragLeave={handleVideoDragLeave}
                    onDrop={handleVideoDropOn}
                    onDelete={handleDelete}
                    onAdvance={advanceVideo}
                    onEdit={setEditingVideo}
                    onPause={handlePause}
                  />
                ))}

                {stageVideos.length === 0 && (
                  <div className="text-center py-8 text-dim text-xs">
                    Drop here
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Video Modal */}
      {showAddModal && (
        <AddVideoModal onClose={() => setShowAddModal(false)} />
      )}

      {/* Edit Video Modal */}
      {editingVideo && (
        <EditVideoModal video={editingVideo} onClose={() => setEditingVideo(null)} />
      )}
    </div>
  );
}

function VideoCard({
  video,
  stageColor,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDelete,
  onAdvance,
  onEdit,
  onPause,
}: {
  video: VideoType;
  stageColor: string;
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent, id: string) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  onDelete: (id: string) => void;
  onAdvance: (video: VideoType) => void;
  onEdit: (video: VideoType) => void;
  onPause: (id: string) => void;
}) {
  const isClient = video.videoType === 'client';
  const hasDeadline = video.clientDeadline;
  const daysToDeadline = hasDeadline
    ? differenceInDays(parseISO(video.clientDeadline!), new Date())
    : null;
  const isUrgent = daysToDeadline !== null && daysToDeadline <= 5;

  return (
    <div
      draggable={!video.isPaused}
      onDragStart={(e) => !video.isPaused && onDragStart(e, video.id)}
      onDragOver={(e) => onDragOver(e, video.id)}
      onDragLeave={onDragLeave}
      onDrop={(e) => onDrop(e, video.id)}
      className={`group p-3 rounded-lg border transition-all ${
        isDropTarget
          ? 'border-accent bg-accent/10 scale-105'
          : video.isPaused
          ? 'opacity-60 bg-muted border-white/5'
          : isDragging
          ? 'opacity-50 scale-95 cursor-grabbing'
          : 'bg-surface border-white/8 hover:border-white/15 cursor-grab'
      } ${isUrgent && !video.isPaused && !isDropTarget ? 'border-danger/50' : ''}`}
    >
      {/* Paused Banner */}
      {video.isPaused && (
        <div className="flex items-center gap-1 text-xs text-warning mb-2 -mt-1">
          <Pause size={10} />
          <span className="font-medium">PAUSED</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0">
          <h4 className={`font-medium text-sm truncate ${video.isPaused ? 'text-subtle' : 'text-bright'}`}>
            {video.title}
          </h4>
          <div className="flex items-center gap-2 mt-1">
            {isClient ? (
              <span className="tag tag-client">
                <Briefcase size={10} className="mr-1" />
                Client
              </span>
            ) : (
              <span className="tag tag-personal">
                <User size={10} className="mr-1" />
                Personal
              </span>
            )}
            {video.isSponsored && (
              <span className="tag tag-sponsored">Sponsored</span>
            )}
          </div>
        </div>
        <div className="flex gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPause(video.id);
            }}
            className={`p-1 transition-all ${video.isPaused ? 'text-warning' : 'opacity-0 group-hover:opacity-100 text-subtle hover:text-warning'}`}
            title={video.isPaused ? 'Resume' : 'Pause'}
          >
            {video.isPaused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(video);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-subtle hover:text-accent transition-all"
          >
            <Edit3 size={14} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(video.id);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-subtle hover:text-danger transition-all"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Deadline Warning */}
      {hasDeadline && (
        <div className={`flex items-center gap-1.5 text-xs mb-2 ${
          isUrgent ? 'text-danger' : 'text-subtle'
        }`}>
          {isUrgent && <AlertTriangle size={12} />}
          <Clock size={12} />
          <span>Due {format(parseISO(video.clientDeadline!), 'MMM d')}</span>
          {daysToDeadline !== null && (
            <span className="font-mono">
              ({daysToDeadline <= 0 ? 'Overdue' : `${daysToDeadline}d`})
            </span>
          )}
        </div>
      )}

      {/* Ready Date */}
      {video.publishDate && video.status !== 'published' && (
        <div className="flex items-center gap-1.5 text-xs text-subtle">
          <span>Ready:</span>
          <span className="font-mono text-text">
            {format(parseISO(video.publishDate), 'MMM d')}
          </span>
        </div>
      )}

      {/* Quick Advance */}
      {video.status !== 'published' && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAdvance(video);
          }}
          className="w-full mt-2 py-1.5 text-xs font-medium rounded transition-colors hover:opacity-80"
          style={{
            backgroundColor: stageColor,
            color: '#000',
          }}
        >
          Advance →
        </button>
      )}
    </div>
  );
}

function AddVideoModal({ onClose }: { onClose: () => void }) {
  const { dispatch } = useApp();
  const [title, setTitle] = useState('');
  const [videoType, setVideoType] = useState<'personal' | 'client'>('personal');
  const [isSponsored, setIsSponsored] = useState(false);
  const [clientDeadline, setClientDeadline] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({
      type: 'ADD_VIDEO',
      payload: {
        isSponsored,
        videoType,
        title: title || undefined,
        clientDeadline: videoType === 'client' ? clientDeadline : undefined,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-2xl border border-white/10 w-full max-w-md p-6 animate-slide-up">
        <h2 className="text-xl font-bold text-bright mb-4">Add New Video</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-subtle mb-2">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video title..."
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVideoType('personal')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  videoType === 'personal'
                    ? 'bg-personal/20 text-personal border border-personal/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <User size={16} />
                Personal
              </button>
              <button
                type="button"
                onClick={() => setVideoType('client')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  videoType === 'client'
                    ? 'bg-client/20 text-client border border-client/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <Briefcase size={16} />
                Client
              </button>
            </div>
          </div>

          {videoType === 'client' && (
            <div>
              <label className="block text-sm text-subtle mb-2">Client Deadline</label>
              <input
                type="date"
                value={clientDeadline}
                onChange={(e) => setClientDeadline(e.target.value)}
                className="w-full"
              />
            </div>
          )}

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="sponsored"
              checked={isSponsored}
              onChange={(e) => setIsSponsored(e.target.checked)}
              className="w-4 h-4"
            />
            <label htmlFor="sponsored" className="text-sm text-text">
              Sponsored video
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 btn btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="flex-1 btn btn-primary">
              Add Video
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditVideoModal({ video, onClose }: { video: VideoType; onClose: () => void }) {
  const { dispatch } = useApp();
  const [title, setTitle] = useState(video.title);
  const [videoType, setVideoType] = useState<'personal' | 'client'>(video.videoType);
  const [isSponsored, setIsSponsored] = useState(video.isSponsored);
  const [clientDeadline, setClientDeadline] = useState(video.clientDeadline || '');
  const [status, setStatus] = useState<VideoStatus>(video.status);
  const [notes, setNotes] = useState(video.notes || '');
  const [showPhases, setShowPhases] = useState(false);

  // Phase durations
  const [phases, setPhases] = useState({
    script: { ...video.phases.script },
    storyboard: { ...video.phases.storyboard },
    shoot: { ...video.phases.shoot },
    edit: { ...video.phases.edit },
    polish: { ...video.phases.polish },
    review: { ...video.phases.review },
  });

  const updatePhaseDuration = (phaseName: keyof typeof phases, duration: number) => {
    setPhases((prev) => ({
      ...prev,
      [phaseName]: { ...prev[phaseName], durationDays: duration, isManualOverride: true },
    }));
  };

  const updatePhaseDate = (phaseName: keyof typeof phases, field: 'startDate' | 'endDate', value: string) => {
    setPhases((prev) => ({
      ...prev,
      [phaseName]: { ...prev[phaseName], [field]: value, isManualOverride: true },
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({
      type: 'UPDATE_VIDEO',
      payload: {
        ...video,
        title,
        videoType,
        isSponsored,
        clientDeadline: videoType === 'client' ? clientDeadline : undefined,
        status,
        notes: notes || undefined,
        phases,
      },
    });
    onClose();
  };

  const phaseLabels = {
    script: 'Script',
    storyboard: 'Storyboard',
    shoot: 'Shoot',
    edit: 'Edit',
    polish: 'Polish',
    review: 'Review',
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-2xl border border-white/10 w-full max-w-lg p-6 animate-slide-up max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-bold text-bright mb-4">Edit Video</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-subtle mb-2">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video title..."
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVideoType('personal')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  videoType === 'personal'
                    ? 'bg-personal/20 text-personal border border-personal/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <User size={16} />
                Personal
              </button>
              <button
                type="button"
                onClick={() => setVideoType('client')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  videoType === 'client'
                    ? 'bg-client/20 text-client border border-client/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <Briefcase size={16} />
                Client
              </button>
            </div>
          </div>

          {videoType === 'client' && (
            <div>
              <label className="block text-sm text-subtle mb-2">Client Deadline</label>
              <input
                type="date"
                value={clientDeadline}
                onChange={(e) => setClientDeadline(e.target.value)}
                className="w-full"
              />
            </div>
          )}

          <div>
            <label className="block text-sm text-subtle mb-2">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as VideoStatus)}
              className="w-full"
            >
              {statusOrder.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="edit-sponsored"
              checked={isSponsored}
              onChange={(e) => setIsSponsored(e.target.checked)}
              className="w-4 h-4"
            />
            <label htmlFor="edit-sponsored" className="text-sm text-text">
              Sponsored video
            </label>
          </div>

          {/* Phase Durations Toggle */}
          <div>
            <button
              type="button"
              onClick={() => setShowPhases(!showPhases)}
              className="text-sm text-accent hover:underline"
            >
              {showPhases ? '- Hide Phase Settings' : '+ Edit Phase Durations & Dates'}
            </button>
          </div>

          {/* Phase Duration Editing */}
          {showPhases && (
            <div className="bg-elevated rounded-lg p-4 space-y-3">
              <p className="text-xs text-subtle mb-2">
                Modify durations (days) or override specific dates. Manual changes won't be auto-adjusted.
              </p>
              {(Object.keys(phaseLabels) as (keyof typeof phases)[]).map((phaseName) => (
                <div key={phaseName} className="grid grid-cols-4 gap-2 items-center">
                  <span className="text-sm text-text">{phaseLabels[phaseName]}</span>
                  <div>
                    <input
                      type="number"
                      min={0.5}
                      max={10}
                      step={0.5}
                      value={phases[phaseName].durationDays}
                      onChange={(e) => updatePhaseDuration(phaseName, parseFloat(e.target.value))}
                      className="w-full text-xs py-1 px-2"
                      title="Duration (days)"
                    />
                  </div>
                  <div>
                    <input
                      type="date"
                      value={phases[phaseName].startDate || ''}
                      onChange={(e) => updatePhaseDate(phaseName, 'startDate', e.target.value)}
                      className="w-full text-xs py-1 px-1"
                      title="Start date"
                    />
                  </div>
                  <div>
                    <input
                      type="date"
                      value={phases[phaseName].endDate || ''}
                      onChange={(e) => updatePhaseDate(phaseName, 'endDate', e.target.value)}
                      className="w-full text-xs py-1 px-1"
                      title="End date"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-sm text-subtle mb-2">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add notes..."
              className="w-full h-20 bg-elevated border border-white/10 rounded-lg p-3 text-text resize-none"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 btn btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="flex-1 btn btn-primary">
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
