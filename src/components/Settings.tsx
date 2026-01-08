import { useState } from 'react';
import { Settings as SettingsIcon, Save, RotateCcw, Plus, Trash2, User, Database, Check, X, RefreshCw, CloudOff, Copy } from 'lucide-react';
import { useApp, useSupabase } from '../lib/store';
import { DEFAULT_CONSTRAINTS } from '../lib/scheduler';
import { CREATE_TABLES_SQL } from '../lib/supabase';
import type { ScheduleConstraints, Person } from '../lib/types';

export function Settings() {
  const { state, dispatch } = useApp();
  const { config } = state;
  const supabase = useSupabase();

  const [constraints, setConstraints] = useState<ScheduleConstraints>(
    config.constraints
  );
  const [hasChanges, setHasChanges] = useState(false);

  // New team member form
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'creator' | 'editor'>('editor');

  // Supabase connection form
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [showSql, setShowSql] = useState(false);

  const handleConstraintChange = (
    key: keyof ScheduleConstraints,
    value: number | number[] | boolean
  ) => {
    setConstraints({ ...constraints, [key]: value });
    setHasChanges(true);
  };

  const handleSave = () => {
    dispatch({
      type: 'UPDATE_CONFIG',
      payload: { constraints },
    });
    setHasChanges(false);
  };

  const handleReset = () => {
    setConstraints(DEFAULT_CONSTRAINTS);
    setHasChanges(true);
  };

  const handleAddTeamMember = () => {
    if (!newMemberName.trim()) return;

    const colors = ['#8b5cf6', '#3b82f6', '#ef4444', '#f59e0b', '#22c55e', '#ec4899'];
    const usedColors = config.team.map((p) => p.color);
    const availableColor = colors.find((c) => !usedColors.includes(c)) || '#6b7280';

    const newMember: Person = {
      id: `${newMemberRole}-${Date.now()}`,
      name: newMemberName,
      role: newMemberRole,
      color: availableColor,
    };

    dispatch({ type: 'ADD_TEAM_MEMBER', payload: newMember });
    setNewMemberName('');
  };

  const handleRemoveTeamMember = (personId: string) => {
    dispatch({ type: 'REMOVE_TEAM_MEMBER', payload: personId });
  };

  // Supabase handlers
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

  const handleSupabaseDisconnect = () => {
    supabase.disconnect();
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(CREATE_TABLES_SQL);
  };

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const toggleDay = (
    key: 'shootDays' | 'creatorWorkDays' | 'editorWorkDays',
    day: number
  ) => {
    const current = constraints[key];
    const newDays = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort();
    handleConstraintChange(key, newDays);
  };

  return (
    <div className="space-y-6 animate-slide-up max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-bright flex items-center gap-3">
            <SettingsIcon className="text-accent" />
            Settings
          </h1>
          <p className="text-subtle mt-1">Configure production constraints</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleReset}
            className="px-4 py-2 bg-elevated text-subtle rounded-lg hover:text-text transition-colors flex items-center gap-2"
          >
            <RotateCcw size={16} />
            Reset
          </button>
          {hasChanges && (
            <button
              onClick={handleSave}
              className="px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors flex items-center gap-2"
            >
              <Save size={16} />
              Save Changes
            </button>
          )}
        </div>
      </div>

      {/* Team Management */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
          <User size={20} />
          Team
        </h2>

        {/* Current Team */}
        <div className="space-y-3 mb-6">
          {config.team.map((person) => (
            <div
              key={person.id}
              className="flex items-center justify-between p-4 bg-elevated rounded-lg"
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold"
                  style={{ backgroundColor: person.color }}
                >
                  {person.name.charAt(0)}
                </div>
                <div>
                  <p className="font-medium text-bright">{person.name}</p>
                  <p className="text-sm text-subtle capitalize">{person.role}</p>
                </div>
              </div>
              {config.team.length > 2 && (
                <button
                  onClick={() => handleRemoveTeamMember(person.id)}
                  className="p-2 text-subtle hover:text-danger transition-colors"
                >
                  <Trash2 size={18} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add Team Member */}
        <div className="flex gap-3">
          <input
            type="text"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            placeholder="Name"
            className="flex-1 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text placeholder:text-muted"
          />
          <select
            value={newMemberRole}
            onChange={(e) => setNewMemberRole(e.target.value as 'creator' | 'editor')}
            className="bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
          >
            <option value="editor">Editor</option>
            <option value="creator">Creator</option>
          </select>
          <button
            onClick={handleAddTeamMember}
            disabled={!newMemberName.trim()}
            className="px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <Plus size={16} />
            Add
          </button>
        </div>
      </div>

      {/* Supabase Connection */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4 flex items-center gap-2">
          <Database size={20} />
          Database Sync (Supabase)
        </h2>

        {supabase.connected ? (
          <div className="space-y-4">
            {/* Connected Status */}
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
                  onClick={() => supabase.sync()}
                  disabled={supabase.loading}
                  className="px-3 py-2 bg-elevated text-text rounded-lg hover:bg-muted transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  <RefreshCw size={16} />
                  Sync Now
                </button>
                <button
                  onClick={handleSupabaseDisconnect}
                  className="px-3 py-2 bg-danger/20 text-danger rounded-lg hover:bg-danger/30 transition-colors flex items-center gap-2"
                >
                  <CloudOff size={16} />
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
            {/* Not Connected */}
            <p className="text-subtle text-sm">
              Connect to Supabase to persist your data across sessions. Your videos, schedule, and settings will be saved to the cloud.
            </p>

            {/* Connection Form */}
            <div className="space-y-3">
              <div>
                <label className="block text-sm text-subtle mb-1">
                  Project URL
                </label>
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
            <div className="mt-6 p-4 bg-elevated rounded-lg">
              <h3 className="font-medium text-bright mb-2">Setup Instructions</h3>
              <ol className="list-decimal list-inside text-sm text-subtle space-y-1">
                <li>Go to <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">supabase.com/dashboard</a></li>
                <li>Create or select your project</li>
                <li>Go to Settings &rarr; API</li>
                <li>Copy the Project URL and anon key</li>
                <li>Run the SQL below in the SQL Editor to create tables</li>
              </ol>

              <button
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

      {/* Shoot Constraints */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">Shoot Constraints</h2>

        <div className="space-y-6">
          {/* Shoot Days */}
          <div>
            <label className="block text-sm text-subtle mb-2">
              Shoot Days (when you can film)
            </label>
            <div className="flex gap-2">
              {dayNames.map((name, i) => (
                <button
                  key={i}
                  onClick={() => toggleDay('shootDays', i)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    constraints.shootDays.includes(i)
                      ? 'bg-danger text-white'
                      : 'bg-elevated text-subtle hover:text-text'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {/* Max Videos per Shoot */}
          <div>
            <label className="block text-sm text-subtle mb-2">
              Max Videos per Shoot Day
            </label>
            <input
              type="number"
              min={1}
              max={6}
              value={constraints.maxVideosPerShoot}
              onChange={(e) =>
                handleConstraintChange('maxVideosPerShoot', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>
        </div>
      </div>

      {/* Editor Constraints */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">Editor Constraints</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm text-subtle mb-2">
              Storyboard Days (per video)
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={constraints.storyboardDays}
              onChange={(e) =>
                handleConstraintChange('storyboardDays', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">
              Edit Days (per video)
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={constraints.editDays}
              onChange={(e) =>
                handleConstraintChange('editDays', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">
              Polish Days (per video)
            </label>
            <input
              type="number"
              min={0}
              max={3}
              value={constraints.polishDays}
              onChange={(e) =>
                handleConstraintChange('polishDays', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">
              Editor Work Days
            </label>
            <div className="flex gap-1">
              {dayNames.map((name, i) => (
                <button
                  key={i}
                  onClick={() => toggleDay('editorWorkDays', i)}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                    constraints.editorWorkDays.includes(i)
                      ? 'bg-info text-white'
                      : 'bg-elevated text-subtle hover:text-text'
                  }`}
                >
                  {name.charAt(0)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Creator Constraints */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">Creator Constraints</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm text-subtle mb-2">
              Script Days
            </label>
            <input
              type="number"
              min={0.5}
              max={5}
              step={0.5}
              value={constraints.scriptDays}
              onChange={(e) =>
                handleConstraintChange('scriptDays', parseFloat(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">
              Review Days
            </label>
            <input
              type="number"
              min={0.5}
              max={3}
              step={0.5}
              value={constraints.reviewDays}
              onChange={(e) =>
                handleConstraintChange('reviewDays', parseFloat(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm text-subtle mb-2">
              Creator Work Days
            </label>
            <div className="flex gap-2">
              {dayNames.map((name, i) => (
                <button
                  key={i}
                  onClick={() => toggleDay('creatorWorkDays', i)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    constraints.creatorWorkDays.includes(i)
                      ? 'bg-accent text-black font-medium'
                      : 'bg-elevated text-subtle hover:text-text'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Publishing Constraints */}
      <div className="bg-surface rounded-xl p-6 border border-white/5">
        <h2 className="text-lg font-semibold text-bright mb-4">
          Publishing Constraints
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm text-subtle mb-2">
              Publish Window (days)
            </label>
            <input
              type="number"
              min={5}
              max={14}
              value={constraints.publishWindowDays}
              onChange={(e) =>
                handleConstraintChange('publishWindowDays', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
            <p className="text-xs text-subtle mt-1">
              Rolling window for publishing commitment
            </p>
          </div>

          <div>
            <label className="block text-sm text-subtle mb-2">
              Target Buffer Videos
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={constraints.targetBufferVideos}
              onChange={(e) =>
                handleConstraintChange('targetBufferVideos', parseInt(e.target.value))
              }
              className="w-32 bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text font-mono"
            />
            <p className="text-xs text-subtle mt-1">
              Ideal number of ready-to-publish videos
            </p>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="storyboardOverlap"
              checked={constraints.storyboardCanOverlapScript}
              onChange={(e) =>
                handleConstraintChange('storyboardCanOverlapScript', e.target.checked)
              }
              className="w-4 h-4"
            />
            <label htmlFor="storyboardOverlap" className="text-sm text-text">
              Storyboard can start same day as script ends
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="editorOverlap"
              checked={constraints.editorCanOverlapWithSelf}
              onChange={(e) =>
                handleConstraintChange('editorCanOverlapWithSelf', e.target.checked)
              }
              className="w-4 h-4"
            />
            <label htmlFor="editorOverlap" className="text-sm text-text">
              Editor can work on multiple videos
            </label>
          </div>
        </div>
      </div>

      {/* Save Button (bottom) */}
      {hasChanges && (
        <div className="flex justify-end">
          <button
            onClick={handleSave}
            className="px-6 py-3 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors flex items-center gap-2 font-medium"
          >
            <Save size={18} />
            Save All Changes & Reschedule
          </button>
        </div>
      )}
    </div>
  );
}
