import { useState } from 'react';
import {
  Settings as SettingsIcon,
  Plus,
  Trash2,
  User,
  Database,
  Check,
  X,
  RefreshCw,
  CloudOff,
  Copy,
  ChevronDown,
  ChevronRight,
  Layers,
} from 'lucide-react';
import { useApp, useConfig, useSupabase } from '../lib/store';
import { CREATE_TABLES_SQL } from '../lib/supabase';
import type { Person, WorkflowTemplate, TemplatePhase } from '../lib/types';

// ─── Constants ────────────────────────────────────────────────────────────────

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PRESET_COLORS = [
  '#8b5cf6', '#3b82f6', '#ef4444', '#f59e0b',
  '#22c55e', '#ec4899', '#14b8a6', '#f97316',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function newPhase(): TemplatePhase {
  return { name: '', defaultDuration: 1, defaultAssigneeId: undefined, dependsOn: [], constraints: undefined };
}

function generateId() {
  return `tmpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// ─── DayCheckboxGroup ────────────────────────────────────────────────────────

function DayCheckboxGroup({
  selected,
  onChange,
  size = 'md',
}: {
  selected: number[];
  onChange: (days: number[]) => void;
  size?: 'sm' | 'md';
}) {
  const toggle = (day: number) => {
    const next = selected.includes(day)
      ? selected.filter((d) => d !== day)
      : [...selected, day].sort((a, b) => a - b);
    onChange(next);
  };

  const btnBase =
    size === 'sm'
      ? 'w-7 h-7 rounded text-xs font-medium transition-colors'
      : 'px-2 py-1 rounded-lg text-xs font-medium transition-colors';

  return (
    <div className="flex gap-1">
      {DAY_NAMES.map((name, i) => (
        <button
          key={i}
          type="button"
          onClick={() => toggle(i)}
          className={`${btnBase} ${
            selected.includes(i)
              ? 'bg-accent text-black'
              : 'bg-elevated text-subtle hover:text-text'
          }`}
        >
          {size === 'sm' ? name.charAt(0) : name}
        </button>
      ))}
    </div>
  );
}

// ─── TemplateEditor ───────────────────────────────────────────────────────────

function TemplateEditor({
  template,
  teamMembers,
  onSave,
  onCancel,
}: {
  template: WorkflowTemplate;
  teamMembers: Person[];
  onSave: (t: WorkflowTemplate) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(template.name);
  const [phases, setPhases] = useState<TemplatePhase[]>(
    template.phases.map((p) => ({ ...p, dependsOn: [...p.dependsOn] }))
  );

  const updatePhase = (idx: number, patch: Partial<TemplatePhase>) => {
    setPhases((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const deletePhase = (idx: number) => {
    const removed = phases[idx].name;
    setPhases((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((p) => ({
          ...p,
          dependsOn: p.dependsOn.filter((d) => d !== removed),
        }))
    );
  };

  const addPhase = () => setPhases((prev) => [...prev, newPhase()]);

  const toggleDependency = (phaseIdx: number, depName: string) => {
    const current = phases[phaseIdx].dependsOn;
    const next = current.includes(depName)
      ? current.filter((d) => d !== depName)
      : [...current, depName];
    updatePhase(phaseIdx, { dependsOn: next });
  };

  const toggleAllowedDay = (phaseIdx: number, day: number) => {
    const current = phases[phaseIdx].constraints?.allowedDays ?? [];
    const next = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b);
    updatePhase(phaseIdx, {
      constraints: next.length > 0 ? { ...phases[phaseIdx].constraints, allowedDays: next } : undefined,
    });
  };

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({ ...template, name: name.trim(), phases });
  };

  // Phase names available as dependencies (excluding the current phase itself)
  const phaseNames = phases.map((p) => p.name).filter(Boolean);

  return (
    <div className="space-y-4">
      {/* Template name */}
      <div>
        <label className="block text-xs text-subtle mb-1">Template Name</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full max-w-sm bg-elevated border border-white/10 rounded-lg px-3 py-2 text-text placeholder:text-muted text-sm"
          placeholder="e.g. YouTube Video"
        />
      </div>

      {/* Phases table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-subtle border-b border-white/10">
              <th className="pb-2 pr-3 font-medium">Phase Name</th>
              <th className="pb-2 pr-3 font-medium">Duration (days)</th>
              <th className="pb-2 pr-3 font-medium">Default Assignee</th>
              <th className="pb-2 pr-3 font-medium">Dependencies</th>
              <th className="pb-2 pr-3 font-medium">Allowed Days</th>
              <th className="pb-2 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {phases.map((phase, idx) => {
              const otherPhaseNames = phaseNames.filter((n) => n !== phase.name);
              return (
                <tr key={idx} className="align-top">
                  {/* Name */}
                  <td className="py-2 pr-3">
                    <input
                      type="text"
                      value={phase.name}
                      onChange={(e) => {
                        const oldName = phase.name;
                        const newName = e.target.value;
                        // Update references in other phases' dependsOn
                        setPhases((prev) =>
                          prev.map((p, i) => {
                            if (i === idx) return { ...p, name: newName };
                            return {
                              ...p,
                              dependsOn: p.dependsOn.map((d) =>
                                d === oldName ? newName : d
                              ),
                            };
                          })
                        );
                      }}
                      className="w-28 bg-elevated border border-white/10 rounded-lg px-2 py-1 text-text placeholder:text-muted text-sm"
                      placeholder="Phase name"
                    />
                  </td>

                  {/* Duration */}
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={phase.defaultDuration}
                      onChange={(e) =>
                        updatePhase(idx, { defaultDuration: parseFloat(e.target.value) || 0.5 })
                      }
                      className="w-20 bg-elevated border border-white/10 rounded-lg px-2 py-1 text-text font-mono text-sm"
                    />
                  </td>

                  {/* Default Assignee */}
                  <td className="py-2 pr-3">
                    <select
                      value={phase.defaultAssigneeId ?? ''}
                      onChange={(e) =>
                        updatePhase(idx, {
                          defaultAssigneeId: e.target.value || undefined,
                        })
                      }
                      className="bg-elevated border border-white/10 rounded-lg px-2 py-1 text-text text-sm"
                    >
                      <option value="">— none —</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Dependencies */}
                  <td className="py-2 pr-3">
                    {otherPhaseNames.length === 0 ? (
                      <span className="text-muted text-xs">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {otherPhaseNames.map((depName) => (
                          <label
                            key={depName}
                            className="flex items-center gap-1 text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={phase.dependsOn.includes(depName)}
                              onChange={() => toggleDependency(idx, depName)}
                              className="w-3 h-3 accent-accent"
                            />
                            <span className="text-subtle">{depName}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </td>

                  {/* Allowed Days */}
                  <td className="py-2 pr-3">
                    <div className="flex gap-0.5">
                      {DAY_NAMES.map((dayName, dayIdx) => {
                        const allowed = phase.constraints?.allowedDays;
                        const isSet = allowed !== undefined;
                        const isActive = allowed?.includes(dayIdx) ?? false;
                        return (
                          <button
                            key={dayIdx}
                            type="button"
                            title={isSet ? undefined : 'Click to restrict to specific days'}
                            onClick={() => toggleAllowedDay(idx, dayIdx)}
                            className={`w-6 h-6 rounded text-xs font-medium transition-colors ${
                              isActive
                                ? 'bg-info/80 text-white'
                                : 'bg-elevated text-muted hover:text-text'
                            }`}
                          >
                            {dayName.charAt(0)}
                          </button>
                        );
                      })}
                    </div>
                    {phase.constraints?.allowedDays && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePhase(idx, { constraints: undefined })
                        }
                        className="text-xs text-muted hover:text-subtle mt-0.5"
                      >
                        clear
                      </button>
                    )}
                  </td>

                  {/* Delete */}
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => deletePhase(idx)}
                      className="p-1 text-subtle hover:text-danger transition-colors"
                      title="Delete phase"
                    >
                      <X size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add Phase */}
      <button
        type="button"
        onClick={addPhase}
        className="flex items-center gap-2 text-sm text-subtle hover:text-text transition-colors"
      >
        <Plus size={14} />
        Add Phase
      </button>

      {/* Save / Cancel */}
      <div className="flex items-center gap-2 pt-2 border-t border-white/10">
        <button
          type="button"
          onClick={handleSave}
          disabled={!name.trim()}
          className="px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center gap-2"
        >
          <Check size={14} />
          Save Template
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-elevated text-subtle rounded-lg hover:text-text transition-colors text-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── Main Settings component ──────────────────────────────────────────────────

export function Settings() {
  const { dispatch } = useApp();
  const config = useConfig();
  const supabase = useSupabase();

  // ── Workflow templates state ──
  const [expandedTemplateId, setExpandedTemplateId] = useState<string | null>(null);
  const [addingTemplate, setAddingTemplate] = useState(false);

  // ── Team state ──
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberColor, setNewMemberColor] = useState(PRESET_COLORS[0]);
  const [newMemberWorkDays, setNewMemberWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);

  // ── Supabase state ──
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [showSql, setShowSql] = useState(false);

  // ── Template handlers ──

  const handleSaveTemplate = (template: WorkflowTemplate) => {
    const exists = config.templates.some((t) => t.id === template.id);
    dispatch({ type: exists ? 'UPDATE_TEMPLATE' : 'ADD_TEMPLATE', payload: template });
    setExpandedTemplateId(null);
    setAddingTemplate(false);
  };

  const handleDeleteTemplate = (id: string) => {
    dispatch({ type: 'REMOVE_TEMPLATE', payload: id });
    if (expandedTemplateId === id) setExpandedTemplateId(null);
  };

  const handleStartAddTemplate = () => {
    setAddingTemplate(true);
    setExpandedTemplateId(null);
  };

  const newBlankTemplate = (): WorkflowTemplate => ({
    id: generateId(),
    name: 'New Template',
    phases: [],
  });

  // ── Team handlers ──

  const handleAddTeamMember = () => {
    if (!newMemberName.trim()) return;
    const member: Person = {
      id: `member-${Date.now()}`,
      name: newMemberName.trim(),
      color: newMemberColor,
      workDays: newMemberWorkDays,
    };
    dispatch({ type: 'ADD_TEAM_MEMBER', payload: member });
    setNewMemberName('');
    setNewMemberColor(PRESET_COLORS[0]);
    setNewMemberWorkDays([1, 2, 3, 4, 5]);
  };

  const handleRemoveMember = (id: string) => {
    dispatch({ type: 'REMOVE_TEAM_MEMBER', payload: id });
  };

  const handleUpdateMemberColor = (person: Person, color: string) => {
    dispatch({ type: 'UPDATE_TEAM_MEMBER', payload: { ...person, color } });
  };

  const handleUpdateMemberWorkDays = (person: Person, workDays: number[]) => {
    dispatch({ type: 'UPDATE_TEAM_MEMBER', payload: { ...person, workDays } });
  };

  // ── Publishing handlers ──

  const handlePublishWindowChange = (value: number) => {
    dispatch({ type: 'UPDATE_CONFIG', payload: { publishWindowDays: value } });
  };

  const handleTargetBufferChange = (value: number) => {
    dispatch({ type: 'UPDATE_CONFIG', payload: { targetBufferVideos: value } });
  };

  // ── Supabase handlers ──

  const handleSupabaseConnect = async () => {
    if (!supabaseUrl.trim() || !supabaseKey.trim()) return;
    setIsConnecting(true);
    const success = await supabase.connect(supabaseUrl.trim(), supabaseKey.trim());
    setIsConnecting(false);
    if (success) {
      setSupabaseUrl('');
      setSupabaseKey('');
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(CREATE_TABLES_SQL);
  };

  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 animate-slide-up max-w-4xl">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-bright flex items-center gap-3">
          <SettingsIcon className="text-accent" />
          Settings
        </h1>
        <p className="text-subtle mt-1">Configure your workflow templates and team</p>
      </div>

      {/* ── Workflow Templates ─────────────────────────────────────────────── */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-bright flex items-center gap-2">
            <Layers size={20} />
            Workflow Templates
          </h2>
          <button
            type="button"
            onClick={handleStartAddTemplate}
            className="px-3 py-1.5 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors text-sm flex items-center gap-2"
          >
            <Plus size={14} />
            Add Template
          </button>
        </div>

        {/* New template form */}
        {addingTemplate && (
          <div className="mb-4 p-4 bg-elevated rounded-lg border border-white/10">
            <p className="text-sm font-medium text-bright mb-3">New Template</p>
            <TemplateEditor
              template={newBlankTemplate()}
              teamMembers={config.team}
              onSave={handleSaveTemplate}
              onCancel={() => setAddingTemplate(false)}
            />
          </div>
        )}

        {/* Existing templates */}
        <div className="space-y-2">
          {config.templates.map((template, idx) => {
            const isExpanded = expandedTemplateId === template.id;
            const isFirst = idx === 0;

            return (
              <div
                key={template.id}
                className="rounded-lg border border-white/10 overflow-hidden"
              >
                {/* Template header row */}
                <div className="flex items-center justify-between px-4 py-3 bg-elevated hover:bg-elevated/80 transition-colors">
                  <button
                    type="button"
                    className="flex items-center gap-3 flex-1 text-left"
                    onClick={() =>
                      setExpandedTemplateId(isExpanded ? null : template.id)
                    }
                  >
                    {isExpanded ? (
                      <ChevronDown size={16} className="text-subtle shrink-0" />
                    ) : (
                      <ChevronRight size={16} className="text-subtle shrink-0" />
                    )}
                    <span className="font-medium text-bright">{template.name}</span>
                    <span className="text-xs text-muted">
                      {template.phases.length} phase{template.phases.length !== 1 ? 's' : ''}
                    </span>
                    {isFirst && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-accent/20 text-accent">
                        default
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(template.id)}
                    disabled={isFirst}
                    title={isFirst ? 'Cannot delete the default template' : 'Delete template'}
                    className="p-1.5 text-subtle hover:text-danger transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                {/* Expanded editor */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 bg-surface border-t border-white/10">
                    <TemplateEditor
                      template={template}
                      teamMembers={config.team}
                      onSave={handleSaveTemplate}
                      onCancel={() => setExpandedTemplateId(null)}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {config.templates.length === 0 && !addingTemplate && (
            <p className="text-sm text-muted py-4 text-center">
              No templates yet. Add one to get started.
            </p>
          )}
        </div>
      </div>

      {/* ── Team ──────────────────────────────────────────────────────────── */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
          <User size={20} />
          Team
        </h2>

        {/* Existing members */}
        <div className="space-y-3 mb-6">
          {config.team.map((person) => (
            <div
              key={person.id}
              className="flex items-center gap-4 p-4 bg-elevated rounded-lg"
            >
              {/* Avatar */}
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold shrink-0 text-sm"
                style={{ backgroundColor: person.color }}
              >
                {person.name.charAt(0)}
              </div>

              {/* Name */}
              <p className="font-medium text-bright w-28 shrink-0">{person.name}</p>

              {/* Color picker */}
              <div className="flex items-center gap-1.5">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleUpdateMemberColor(person, c)}
                    className={`w-5 h-5 rounded-full transition-transform hover:scale-110 ${
                      person.color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-elevated' : ''
                    }`}
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>

              {/* Work days */}
              <div className="flex-1">
                <DayCheckboxGroup
                  selected={person.workDays}
                  onChange={(days) => handleUpdateMemberWorkDays(person, days)}
                  size="sm"
                />
              </div>

              {/* Remove */}
              {config.team.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveMember(person.id)}
                  className="p-1.5 text-subtle hover:text-danger transition-colors shrink-0"
                  title="Remove member"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add member form */}
        <div className="p-4 bg-elevated rounded-lg space-y-3">
          <p className="text-sm font-medium text-bright">Add Team Member</p>
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="block text-xs text-subtle mb-1">Name</label>
              <input
                type="text"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTeamMember()}
                placeholder="Name"
                className="bg-surface border border-white/10 rounded-lg px-3 py-2 text-text placeholder:text-muted text-sm w-40"
              />
            </div>

            <div>
              <label className="block text-xs text-subtle mb-1">Color</label>
              <div className="flex gap-1.5 items-center h-9">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewMemberColor(c)}
                    className={`w-5 h-5 rounded-full transition-transform hover:scale-110 ${
                      newMemberColor === c ? 'ring-2 ring-white ring-offset-1 ring-offset-elevated' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-subtle mb-1">Work Days</label>
              <DayCheckboxGroup
                selected={newMemberWorkDays}
                onChange={setNewMemberWorkDays}
                size="sm"
              />
            </div>

            <button
              type="button"
              onClick={handleAddTeamMember}
              disabled={!newMemberName.trim()}
              className="px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 text-sm h-9"
            >
              <Plus size={14} />
              Add
            </button>
          </div>
        </div>
      </div>

      {/* ── Publishing ────────────────────────────────────────────────────── */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">Publishing</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm text-subtle mb-1">
              Publish Window (days)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={config.publishWindowDays}
              onChange={(e) => handlePublishWindowChange(parseInt(e.target.value) || 1)}
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
            <p className="text-xs text-muted mt-1">
              Rolling window for publishing commitment
            </p>
          </div>

          <div>
            <label className="block text-sm text-subtle mb-1">
              Target Buffer Videos
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={config.targetBufferVideos}
              onChange={(e) => handleTargetBufferChange(parseInt(e.target.value) || 1)}
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
            <p className="text-xs text-muted mt-1">
              Ideal number of ready-to-publish videos
            </p>
          </div>
        </div>
      </div>

      {/* ── Supabase ──────────────────────────────────────────────────────── */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
          <Database size={20} />
          Database Sync (Supabase)
        </h2>

        {supabase.connected ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-success/10 border border-success/30 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-success/20 flex items-center justify-center">
                  <Check className="text-success" size={20} />
                </div>
                <div>
                  <p className="font-medium text-bright">Connected to Supabase</p>
                  <p className="text-sm text-subtle">
                    {supabase.lastSynced
                      ? `Last synced: ${new Date(supabase.lastSynced).toLocaleTimeString()}`
                      : 'Syncing...'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {supabase.loading && (
                  <RefreshCw className="text-accent animate-spin" size={18} />
                )}
                <button
                  type="button"
                  onClick={() => supabase.sync()}
                  disabled={supabase.loading}
                  className="px-3 py-2 bg-elevated text-text rounded-lg hover:bg-muted transition-colors disabled:opacity-50 flex items-center gap-2 text-sm"
                >
                  <RefreshCw size={15} />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={() => supabase.disconnect()}
                  className="px-3 py-2 bg-danger/20 text-danger rounded-lg hover:bg-danger/30 transition-colors flex items-center gap-2 text-sm"
                >
                  <CloudOff size={15} />
                  Disconnect
                </button>
              </div>
            </div>

            {supabase.error && (
              <div className="p-3 bg-danger/10 border border-danger/30 rounded-lg text-danger text-sm">
                Error: {supabase.error}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-subtle text-sm">
              Connect to Supabase to persist your data across sessions. Your projects, schedule, and settings will be saved to the cloud.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-sm text-subtle mb-1">Project URL</label>
                <input
                  type="text"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
                  placeholder="https://your-project.supabase.co"
                  className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text placeholder:text-muted"
                />
              </div>
              <div>
                <label className="block text-sm text-subtle mb-1">
                  Anon Key (public)
                </label>
                <input
                  type="password"
                  value={supabaseKey}
                  onChange={(e) => setSupabaseKey(e.target.value)}
                  placeholder="eyJ..."
                  className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text placeholder:text-muted font-mono text-sm"
                />
              </div>

              {supabase.error && (
                <div className="p-3 bg-danger/10 border border-danger/30 rounded-lg text-danger text-sm flex items-center gap-2">
                  <X size={16} />
                  {supabase.error}
                </div>
              )}

              <button
                type="button"
                onClick={handleSupabaseConnect}
                disabled={!supabaseUrl.trim() || !supabaseKey.trim() || isConnecting}
                className="w-full px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isConnecting ? (
                  <>
                    <RefreshCw className="animate-spin" size={16} />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Database size={16} />
                    Connect
                  </>
                )}
              </button>
            </div>

            {/* Setup Instructions */}
            <div className="mt-4 p-4 bg-elevated rounded-lg">
              <h3 className="font-medium text-bright mb-2">Setup Instructions</h3>
              <ol className="list-decimal list-inside text-sm text-subtle space-y-1">
                <li>
                  Go to{' '}
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    supabase.com/dashboard
                  </a>
                </li>
                <li>Create or select your project</li>
                <li>Go to Settings &rarr; API</li>
                <li>Copy the Project URL and anon key</li>
                <li>Run the SQL below in the SQL Editor to create tables</li>
              </ol>

              <button
                type="button"
                onClick={() => setShowSql(!showSql)}
                className="mt-3 text-sm text-accent hover:underline"
              >
                {showSql ? 'Hide SQL' : 'Show SQL to create tables'}
              </button>

              {showSql && (
                <div className="mt-3 relative">
                  <pre className="bg-void/50 p-3 rounded-lg text-xs text-subtle overflow-x-auto max-h-60 overflow-y-auto">
                    {CREATE_TABLES_SQL}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="absolute top-2 right-2 p-2 bg-elevated rounded hover:bg-muted transition-colors"
                    title="Copy SQL"
                  >
                    <Copy size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
