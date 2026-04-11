import { useState, useCallback, useMemo } from 'react';
import { format, parseISO, differenceInDays } from 'date-fns';
import {
  Trash2,
  Plus,
  Clock,
  AlertTriangle,
  Briefcase,
  User,
  Edit3,
  Pause,
  Play,
  Layers,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../lib/store';
import type { Project, ProjectPhase, WorkflowTemplate } from '../lib/types';

// Derive a stable color for a phase name
const PHASE_COLORS: Record<string, string> = {
  Script: '#e8ff47',
  Storyboard: '#70a1ff',
  Shoot: '#ff4757',
  Edit: '#ffa502',
  Polish: '#2ed573',
  Review: '#a4b0be',
};

function getPhaseColor(phaseName: string): string {
  return PHASE_COLORS[phaseName] ?? '#888888';
}

// Find the current "active" phase of a project — the first non-completed phase.
function getCurrentPhaseName(project: Project): string | null {
  const active = project.phases.find((p) => p.status !== 'completed');
  return active ? active.name : null;
}

// Collect every unique phase name that appears across all active (non-published) projects,
// preserving the first-seen ordering so columns stay stable.
function deriveColumns(projects: Project[]): string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const project of projects) {
    if (project.status === 'published') continue;
    for (const phase of project.phases) {
      if (!seen.has(phase.name)) {
        seen.add(phase.name);
        order.push(phase.name);
      }
    }
  }
  // Always include a "Published" bucket at the end
  if (!seen.has('Published')) order.push('Published');
  return order;
}

export function Pipeline() {
  const { state, dispatch } = useApp();
  const { projects, config } = state;
  const [draggedProject, setDraggedProject] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);
  const [dragOverProject, setDragOverProject] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // Derive columns dynamically from current projects
  const columns = useMemo(() => deriveColumns(projects), [projects]);

  // Map column name -> projects in that column
  const getProjectsForColumn = useCallback(
    (columnName: string) => {
      if (columnName === 'Published') {
        return projects
          .filter((p) => p.status === 'published')
          .sort((a, b) => a.priority - b.priority);
      }
      return projects
        .filter((p) => p.status !== 'published' && getCurrentPhaseName(p) === columnName)
        .sort((a, b) => a.priority - b.priority);
    },
    [projects]
  );

  // ---- Drag handlers ----
  const handleDragStart = (e: React.DragEvent, projectId: string) => {
    setDraggedProject(projectId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleColumnDragOver = (e: React.DragEvent, columnName: string) => {
    e.preventDefault();
    setDragOverColumn(columnName);
  };

  const handleColumnDragLeave = () => {
    setDragOverColumn(null);
  };

  const handleProjectDragOver = (e: React.DragEvent, projectId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (projectId !== draggedProject) setDragOverProject(projectId);
  };

  const handleProjectDragLeave = () => {
    setDragOverProject(null);
  };

  const handleDropOnProject = (e: React.DragEvent, targetProjectId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverProject(null);
    setDragOverColumn(null);

    if (!draggedProject || draggedProject === targetProjectId) {
      setDraggedProject(null);
      return;
    }

    const source = projects.find((p) => p.id === draggedProject);
    const target = projects.find((p) => p.id === targetProjectId);
    if (!source || !target) return;

    const sourceColumn = source.status === 'published' ? 'Published' : getCurrentPhaseName(source);
    const targetColumn = target.status === 'published' ? 'Published' : getCurrentPhaseName(target);

    if (sourceColumn === targetColumn) {
      // Same column — swap priorities
      dispatch({
        type: 'SWAP_PROJECT_PRIORITY',
        payload: { projectId1: draggedProject, projectId2: targetProjectId },
      });
    } else {
      // Different column — advance/move project to target column
      moveProjectToColumn(draggedProject, targetColumn);
    }

    setDraggedProject(null);
  };

  const handleDropOnColumn = (e: React.DragEvent, columnName: string) => {
    e.preventDefault();
    setDragOverColumn(null);
    setDragOverProject(null);
    if (!draggedProject) return;
    moveProjectToColumn(draggedProject, columnName);
    setDraggedProject(null);
  };

  // Move a project so its current active phase matches `columnName`
  const moveProjectToColumn = (projectId: string, columnName: string | null) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;

    if (columnName === 'Published') {
      dispatch({
        type: 'PUBLISH_PROJECT',
        payload: { id: projectId, date: format(new Date(), 'yyyy-MM-dd') },
      });
      return;
    }

    if (!columnName) return;

    // Mark all phases before the target as completed, target as in_progress, rest as pending
    const targetIndex = project.phases.findIndex((ph) => ph.name === columnName);
    if (targetIndex < 0) return;

    const updatedPhases = project.phases.map((ph, i) => ({
      ...ph,
      status: (i < targetIndex ? 'completed' : i === targetIndex ? 'in_progress' : 'pending') as ProjectPhase['status'],
    }));

    dispatch({
      type: 'UPDATE_PROJECT',
      payload: { ...project, phases: updatedPhases, status: 'active' },
    });
  };

  const handleDelete = (projectId: string) => {
    if (confirm('Are you sure you want to delete this project?')) {
      dispatch({ type: 'REMOVE_PROJECT', payload: projectId });
    }
  };

  const advanceProject = (project: Project) => {
    if (project.status === 'published') return;

    const activeIdx = project.phases.findIndex((ph) => ph.status !== 'completed');
    if (activeIdx < 0) {
      // All phases complete — publish
      dispatch({
        type: 'PUBLISH_PROJECT',
        payload: { id: project.id, date: format(new Date(), 'yyyy-MM-dd') },
      });
      return;
    }

    const isLast = activeIdx === project.phases.length - 1;
    if (isLast) {
      // Last phase — mark done and publish
      const updatedPhases = project.phases.map((ph, i) =>
        i === activeIdx ? { ...ph, status: 'completed' as const } : ph
      );
      dispatch({
        type: 'PUBLISH_PROJECT',
        payload: { id: { ...project, phases: updatedPhases }.id, date: format(new Date(), 'yyyy-MM-dd') },
      });
    } else {
      // Move to next phase
      const updatedPhases = project.phases.map((ph, i) => {
        if (i < activeIdx + 1) return { ...ph, status: 'completed' as const };
        if (i === activeIdx + 1) return { ...ph, status: 'in_progress' as const };
        return ph;
      });
      dispatch({
        type: 'UPDATE_PROJECT',
        payload: { ...project, phases: updatedPhases },
      });
    }
  };

  const handlePause = (projectId: string) => {
    dispatch({ type: 'TOGGLE_PAUSE_PROJECT', payload: projectId });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-bright font-display">Pipeline</h1>
          <p className="text-subtle text-sm mt-1">
            Drag projects between phases or click to advance
          </p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="btn btn-primary">
          <Plus size={16} />
          Add Project
        </button>
      </div>

      {/* Kanban Board */}
      <div className="flex gap-3 overflow-x-auto pb-4" style={{ minHeight: '70vh' }}>
        {columns.map((columnName) => {
          const colProjects = getProjectsForColumn(columnName);
          const isDragOver = dragOverColumn === columnName;
          const color = columnName === 'Published' ? '#a4b0be' : getPhaseColor(columnName);

          return (
            <div
              key={columnName}
              className={`flex-shrink-0 w-64 rounded-xl border transition-colors ${
                isDragOver ? 'border-accent bg-accent-dim' : 'border-white/8 bg-deep'
              }`}
              onDragOver={(e) => handleColumnDragOver(e, columnName)}
              onDragLeave={handleColumnDragLeave}
              onDrop={(e) => handleDropOnColumn(e, columnName)}
            >
              {/* Column Header */}
              <div
                className="p-3 border-b border-white/8 flex items-center justify-between"
                style={{
                  borderTopColor: color,
                  borderTopWidth: '2px',
                  borderTopLeftRadius: '12px',
                  borderTopRightRadius: '12px',
                }}
              >
                <div className="flex items-center gap-2">
                  <span style={{ color }} className="flex items-center">
                    <Layers size={14} />
                  </span>
                  <span className="font-medium text-sm text-bright">{columnName}</span>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-surface text-subtle">
                  {colProjects.length}
                </span>
              </div>

              {/* Cards */}
              <div className="p-2 space-y-2 min-h-[300px]">
                {colProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    columnColor={color}
                    isDragging={draggedProject === project.id}
                    isDropTarget={dragOverProject === project.id}
                    onDragStart={handleDragStart}
                    onDragOver={handleProjectDragOver}
                    onDragLeave={handleProjectDragLeave}
                    onDrop={handleDropOnProject}
                    onDelete={handleDelete}
                    onAdvance={advanceProject}
                    onEdit={setEditingProject}
                    onPause={handlePause}
                  />
                ))}

                {colProjects.length === 0 && (
                  <div className="text-center py-8 text-dim text-xs">Drop here</div>
                )}
              </div>
            </div>
          );
        })}

        {/* Empty state when no projects */}
        {columns.length <= 1 && projects.length === 0 && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-subtle">
            <Layers size={40} className="opacity-30" />
            <p>No projects yet. Add one to get started.</p>
            <button onClick={() => setShowAddModal(true)} className="btn btn-primary">
              <Plus size={16} />
              Add Project
            </button>
          </div>
        )}
      </div>

      {showAddModal && (
        <AddProjectModal
          templates={config.templates}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {editingProject && (
        <EditProjectModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
        />
      )}
    </div>
  );
}

// ---- Project Card ----

function ProjectCard({
  project,
  columnColor,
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
  project: Project;
  columnColor: string;
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent, id: string) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  onDelete: (id: string) => void;
  onAdvance: (project: Project) => void;
  onEdit: (project: Project) => void;
  onPause: (id: string) => void;
}) {
  const isClient = project.projectType === 'client';
  const hasDeadline = !!project.deadline;
  const daysToDeadline = hasDeadline
    ? differenceInDays(parseISO(project.deadline!), new Date())
    : null;
  const isUrgent = daysToDeadline !== null && daysToDeadline <= 5;

  // Phase mini-progress bar
  const totalPhases = project.phases.length;
  const completedPhases = project.phases.filter((p) => p.status === 'completed').length;
  const progressPct = totalPhases > 0 ? (completedPhases / totalPhases) * 100 : 0;

  return (
    <div
      draggable={!project.isPaused}
      onDragStart={(e) => !project.isPaused && onDragStart(e, project.id)}
      onDragOver={(e) => onDragOver(e, project.id)}
      onDragLeave={onDragLeave}
      onDrop={(e) => onDrop(e, project.id)}
      className={`group p-3 rounded-lg border transition-all ${
        isDropTarget
          ? 'border-accent bg-accent/10 scale-105'
          : project.isPaused
          ? 'opacity-60 bg-muted border-white/5'
          : isDragging
          ? 'opacity-50 scale-95 cursor-grabbing'
          : 'bg-surface border-white/8 hover:border-white/15 cursor-grab'
      } ${isUrgent && !project.isPaused && !isDropTarget ? 'border-danger/50' : ''}`}
    >
      {/* Paused Banner */}
      {project.isPaused && (
        <div className="flex items-center gap-1 text-xs text-warning mb-2 -mt-1">
          <Pause size={10} />
          <span className="font-medium">PAUSED</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0">
          <h4
            className={`font-medium text-sm truncate ${
              project.isPaused ? 'text-subtle' : 'text-bright'
            }`}
          >
            {project.title}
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
            {project.isSponsored && (
              <span className="tag tag-sponsored">Sponsored</span>
            )}
          </div>
        </div>
        <div className="flex gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPause(project.id);
            }}
            className={`p-1 transition-all ${
              project.isPaused
                ? 'text-warning'
                : 'opacity-0 group-hover:opacity-100 text-subtle hover:text-warning'
            }`}
            title={project.isPaused ? 'Resume' : 'Pause'}
          >
            {project.isPaused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(project);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-subtle hover:text-accent transition-all"
          >
            <Edit3 size={14} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(project.id);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-subtle hover:text-danger transition-all"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Phase progress bar */}
      {totalPhases > 0 && (
        <div className="mb-2">
          <div className="flex justify-between text-xs text-subtle mb-1">
            <span>
              {completedPhases}/{totalPhases} phases
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${progressPct}%`, backgroundColor: columnColor }}
            />
          </div>
        </div>
      )}

      {/* Deadline Warning */}
      {hasDeadline && (
        <div
          className={`flex items-center gap-1.5 text-xs mb-2 ${
            isUrgent ? 'text-danger' : 'text-subtle'
          }`}
        >
          {isUrgent && <AlertTriangle size={12} />}
          <Clock size={12} />
          <span>Due {format(parseISO(project.deadline!), 'MMM d')}</span>
          {daysToDeadline !== null && (
            <span className="font-mono">
              ({daysToDeadline <= 0 ? 'Overdue' : `${daysToDeadline}d`})
            </span>
          )}
        </div>
      )}

      {/* Publish date */}
      {project.publishDate && project.status !== 'published' && (
        <div className="flex items-center gap-1.5 text-xs text-subtle mb-2">
          <span>Ready:</span>
          <span className="font-mono text-text">
            {format(parseISO(project.publishDate), 'MMM d')}
          </span>
        </div>
      )}

      {/* Quick Advance */}
      {project.status !== 'published' && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAdvance(project);
          }}
          className="w-full mt-2 py-1.5 text-xs font-medium rounded flex items-center justify-center gap-1 transition-colors hover:opacity-80"
          style={{ backgroundColor: columnColor, color: '#000' }}
        >
          Advance
          <ChevronRight size={12} />
        </button>
      )}
    </div>
  );
}

// ---- Add Project Modal ----

function AddProjectModal({
  templates,
  onClose,
}: {
  templates: WorkflowTemplate[];
  onClose: () => void;
}) {
  const { dispatch } = useApp();
  const [title, setTitle] = useState('');
  const [projectType, setProjectType] = useState<'personal' | 'client'>('personal');
  const [isSponsored, setIsSponsored] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({
      type: 'ADD_PROJECT',
      payload: {
        templateId,
        isSponsored,
        projectType,
        title: title || undefined,
        deadline: projectType === 'client' && deadline ? deadline : undefined,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-2xl border border-white/10 w-full max-w-md p-6 animate-slide-up">
        <h2 className="text-xl font-bold text-bright mb-4">Add New Project</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Template picker */}
          {templates.length > 1 && (
            <div>
              <label className="block text-sm text-subtle mb-2">Template</label>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="w-full"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Selected template phase preview */}
          {templateId && (
            <div className="bg-elevated rounded-lg p-3">
              <p className="text-xs text-subtle mb-2">Phases from template:</p>
              <div className="flex flex-wrap gap-1">
                {(templates.find((t) => t.id === templateId)?.phases ?? []).map((ph) => (
                  <span
                    key={ph.name}
                    className="text-xs px-2 py-0.5 rounded-full border border-white/10 text-text"
                    style={{ borderColor: getPhaseColor(ph.name) + '66' }}
                  >
                    {ph.name} ({ph.defaultDuration}d)
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm text-subtle mb-2">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Project title..."
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setProjectType('personal')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  projectType === 'personal'
                    ? 'bg-personal/20 text-personal border border-personal/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <User size={16} />
                Personal
              </button>
              <button
                type="button"
                onClick={() => setProjectType('client')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  projectType === 'client'
                    ? 'bg-client/20 text-client border border-client/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <Briefcase size={16} />
                Client
              </button>
            </div>
          </div>

          {projectType === 'client' && (
            <div>
              <label className="block text-sm text-subtle mb-2">Client Deadline</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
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
              Sponsored project
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 btn btn-secondary">
              Cancel
            </button>
            <button type="submit" className="flex-1 btn btn-primary">
              Add Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---- Edit Project Modal ----

function EditProjectModal({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const { dispatch } = useApp();
  const [title, setTitle] = useState(project.title);
  const [projectType, setProjectType] = useState(project.projectType);
  const [isSponsored, setIsSponsored] = useState(project.isSponsored);
  const [deadline, setDeadline] = useState(project.deadline ?? '');
  const [notes, setNotes] = useState(project.notes ?? '');
  const [showPhases, setShowPhases] = useState(false);

  // Local copy of phases for editing
  const [phases, setPhases] = useState<ProjectPhase[]>(
    project.phases.map((ph) => ({ ...ph }))
  );

  const updatePhaseDuration = (phaseName: string, duration: number) => {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.name === phaseName
          ? { ...ph, durationDays: duration, isManualOverride: true }
          : ph
      )
    );
  };

  const updatePhaseDate = (
    phaseName: string,
    field: 'startDate' | 'endDate',
    value: string
  ) => {
    setPhases((prev) =>
      prev.map((ph) =>
        ph.name === phaseName
          ? { ...ph, [field]: value, isManualOverride: true }
          : ph
      )
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({
      type: 'UPDATE_PROJECT',
      payload: {
        ...project,
        title,
        projectType,
        isSponsored,
        deadline: deadline || undefined,
        notes: notes || undefined,
        phases,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-2xl border border-white/10 w-full max-w-lg p-6 animate-slide-up max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-bold text-bright mb-4">Edit Project</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-subtle mb-2">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Project title..."
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setProjectType('personal')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  projectType === 'personal'
                    ? 'bg-personal/20 text-personal border border-personal/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <User size={16} />
                Personal
              </button>
              <button
                type="button"
                onClick={() => setProjectType('client')}
                className={`flex-1 py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                  projectType === 'client'
                    ? 'bg-client/20 text-client border border-client/30'
                    : 'bg-elevated text-subtle border border-transparent'
                }`}
              >
                <Briefcase size={16} />
                Client
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">Deadline</label>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full"
            />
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
              Sponsored project
            </label>
          </div>

          {/* Phase editing toggle */}
          <div>
            <button
              type="button"
              onClick={() => setShowPhases(!showPhases)}
              className="text-sm text-accent hover:underline"
            >
              {showPhases ? '- Hide Phase Settings' : '+ Edit Phase Durations & Dates'}
            </button>
          </div>

          {showPhases && (
            <div className="bg-elevated rounded-lg p-4 space-y-3">
              <p className="text-xs text-subtle mb-2">
                Modify durations (days) or override specific start/end dates. Manual
                changes won't be auto-adjusted by the scheduler.
              </p>
              {phases.map((ph) => (
                <div key={ph.name} className="grid grid-cols-4 gap-2 items-center">
                  <span
                    className="text-sm font-medium truncate"
                    style={{ color: getPhaseColor(ph.name) }}
                  >
                    {ph.name}
                  </span>
                  <div>
                    <input
                      type="number"
                      min={0.5}
                      max={20}
                      step={0.5}
                      value={ph.durationDays}
                      onChange={(e) =>
                        updatePhaseDuration(ph.name, parseFloat(e.target.value))
                      }
                      className="w-full text-xs py-1 px-2"
                      title="Duration (days)"
                    />
                  </div>
                  <div>
                    <input
                      type="date"
                      value={ph.startDate ?? ''}
                      onChange={(e) =>
                        updatePhaseDate(ph.name, 'startDate', e.target.value)
                      }
                      className="w-full text-xs py-1 px-1"
                      title="Start date"
                    />
                  </div>
                  <div>
                    <input
                      type="date"
                      value={ph.endDate ?? ''}
                      onChange={(e) =>
                        updatePhaseDate(ph.name, 'endDate', e.target.value)
                      }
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
            <button type="button" onClick={onClose} className="flex-1 btn btn-secondary">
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
