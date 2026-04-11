import { useState, useMemo } from 'react';
import { format, parseISO, addDays } from 'date-fns';
import {
  FlaskConical,
  Calendar,
  UserMinus,
  Zap,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../lib/store';
import { applyScenario, analyzeCadence } from '../lib/scheduler';
import type { ScenarioChange, ScenarioImpact, Person } from '../lib/types';

type ScenarioType = 'day_off' | 'early_publish' | 'add_member' | 'change_cadence';

export function Simulator() {
  const { state } = useApp();
  const { projects, config } = state;

  const [scenarioType, setScenarioType] = useState<ScenarioType>('day_off');
  const [changes, setChanges] = useState<ScenarioChange[]>([]);
  const [impact, setImpact] = useState<ScenarioImpact | null>(null);

  // Form state for different scenario types
  const [dayOffPerson, setDayOffPerson] = useState(config.team[0]?.id ?? '');
  const [dayOffDate, setDayOffDate] = useState(
    format(addDays(new Date(), 1), 'yyyy-MM-dd')
  );
  const [earlyPublishProject, setEarlyPublishProject] = useState(
    projects.find((p) => p.status !== 'published')?.id ?? ''
  );
  const [earlyPublishDate, setEarlyPublishDate] = useState(
    format(new Date(), 'yyyy-MM-dd')
  );
  const [newCadence, setNewCadence] = useState(7);

  // Add a change to the scenario
  const addChange = () => {
    let newChange: ScenarioChange | null = null;

    switch (scenarioType) {
      case 'day_off':
        newChange = { type: 'day_off', personId: dayOffPerson, date: dayOffDate };
        break;
      case 'early_publish':
        newChange = {
          type: 'early_publish',
          projectId: earlyPublishProject,
          newDate: earlyPublishDate,
        };
        break;
      case 'add_member': {
        const newMember: Person = {
          id: `member-${Date.now()}`,
          name: 'New Member',
          color: '#10b981',
          workDays: [1, 2, 3, 4, 5],
        };
        newChange = { type: 'add_member', member: newMember };
        break;
      }
      case 'change_cadence':
        // change_cadence is not a ScenarioChange type in the new model — handled locally
        break;
    }

    if (newChange) {
      setChanges([...changes, newChange]);
    }
  };

  const removeChange = (index: number) => {
    setChanges(changes.filter((_, i) => i !== index));
  };

  const runSimulation = () => {
    const result = applyScenario(projects, config, changes);
    setImpact(result);
  };

  // Cadence analysis using the fixed export name
  const cadenceAnalysis = useMemo(
    () => ({
      days4: analyzeCadence(4, config),
      days5: analyzeCadence(5, config),
      days6: analyzeCadence(6, config),
      days7: analyzeCadence(7, config),
    }),
    [config]
  );

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-bright flex items-center gap-3">
          <FlaskConical className="text-accent" />
          What-If Simulator
        </h1>
        <p className="text-subtle mt-1">
          Test scenarios and see how they affect your schedule
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scenario Builder */}
        <div className="bg-surface rounded-xl p-6 border border-white/5">
          <h2 className="text-lg font-semibold text-bright mb-4">Build Scenario</h2>

          {/* Scenario Type Selector */}
          <div className="flex flex-wrap gap-2 mb-6">
            {[
              { id: 'day_off', label: 'Day Off', icon: <UserMinus size={16} /> },
              { id: 'early_publish', label: 'Early Publish', icon: <Zap size={16} /> },
              { id: 'add_member', label: 'Add Member', icon: <Plus size={16} /> },
              { id: 'change_cadence', label: 'Change Cadence', icon: <Calendar size={16} /> },
            ].map((type) => (
              <button
                key={type.id}
                onClick={() => setScenarioType(type.id as ScenarioType)}
                className={`px-3 py-2 rounded-lg flex items-center gap-2 transition-colors ${
                  scenarioType === type.id
                    ? 'bg-accent text-black font-medium'
                    : 'bg-elevated text-subtle hover:text-text'
                }`}
              >
                {type.icon}
                {type.label}
              </button>
            ))}
          </div>

          {/* Scenario Form */}
          <div className="space-y-4">
            {scenarioType === 'day_off' && (
              <>
                <div>
                  <label className="block text-sm text-subtle mb-2">Who?</label>
                  <select
                    value={dayOffPerson}
                    onChange={(e) => setDayOffPerson(e.target.value)}
                    className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
                  >
                    {config.team.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-subtle mb-2">Date</label>
                  <input
                    type="date"
                    value={dayOffDate}
                    onChange={(e) => setDayOffDate(e.target.value)}
                    className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
                  />
                </div>
              </>
            )}

            {scenarioType === 'early_publish' && (
              <>
                <div>
                  <label className="block text-sm text-subtle mb-2">Project</label>
                  <select
                    value={earlyPublishProject}
                    onChange={(e) => setEarlyPublishProject(e.target.value)}
                    className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
                  >
                    {projects
                      .filter((p) => p.status !== 'published')
                      .map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.title}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-subtle mb-2">Publish Date</label>
                  <input
                    type="date"
                    value={earlyPublishDate}
                    onChange={(e) => setEarlyPublishDate(e.target.value)}
                    className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
                  />
                </div>
              </>
            )}

            {scenarioType === 'add_member' && (
              <div className="p-4 bg-elevated rounded-lg">
                <p className="text-text">
                  Add a new team member. This will show how workload can be
                  distributed with an additional person.
                </p>
              </div>
            )}

            {scenarioType === 'change_cadence' && (
              <div>
                <label className="block text-sm text-subtle mb-2">
                  Target Cadence (days between publishes)
                </label>
                <input
                  type="number"
                  min={3}
                  max={14}
                  value={newCadence}
                  onChange={(e) => setNewCadence(parseInt(e.target.value))}
                  className="w-full bg-elevated border border-white/10 rounded-lg px-4 py-2 text-text"
                />
                <p className="text-xs text-subtle mt-2">
                  Cadence changes are shown in the feasibility panel on the right.
                </p>
              </div>
            )}

            {scenarioType !== 'change_cadence' && (
              <button
                onClick={addChange}
                className="w-full px-4 py-2 bg-accent text-black font-medium rounded-lg hover:bg-accent/80 transition-colors"
              >
                Add to Scenario
              </button>
            )}
          </div>

          {/* Current Changes */}
          {changes.length > 0 && (
            <div className="mt-6 pt-6 border-t border-white/10">
              <h3 className="text-sm font-semibold text-bright mb-3">
                Scenario Changes
              </h3>
              <div className="space-y-2">
                {changes.map((change, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-3 bg-elevated rounded-lg"
                  >
                    <span className="text-sm text-text">
                      {formatChange(change, config.team, projects)}
                    </span>
                    <button
                      onClick={() => removeChange(i)}
                      className="p-1 text-subtle hover:text-danger transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>

              <button
                onClick={runSimulation}
                className="w-full mt-4 px-4 py-3 bg-warning text-void font-semibold rounded-lg hover:bg-warning/80 transition-colors flex items-center justify-center gap-2"
              >
                <FlaskConical size={18} />
                Run Simulation
              </button>
            </div>
          )}
        </div>

        {/* Results */}
        <div className="space-y-6">
          {/* Simulation Results */}
          <AnimatePresence mode="wait">
            {impact && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="bg-surface rounded-xl p-6 border border-white/5"
              >
                <h2 className="text-lg font-semibold text-bright mb-4">
                  Impact Analysis
                </h2>

                {/* Buffer Change */}
                <div className="flex items-center gap-4 mb-4 p-4 bg-elevated rounded-lg">
                  {impact.bufferChange > 0 ? (
                    <TrendingUp className="text-safe" size={24} />
                  ) : impact.bufferChange < 0 ? (
                    <TrendingDown className="text-danger" size={24} />
                  ) : (
                    <CheckCircle2 className="text-info" size={24} />
                  )}
                  <div>
                    <p className="text-sm text-subtle">Buffer Change</p>
                    <p
                      className={`text-xl font-bold ${
                        impact.bufferChange > 0
                          ? 'text-safe'
                          : impact.bufferChange < 0
                          ? 'text-danger'
                          : 'text-text'
                      }`}
                    >
                      {impact.bufferChange > 0 ? '+' : ''}
                      {impact.bufferChange} projects
                    </p>
                  </div>
                </div>

                {/* Recommendation */}
                <div className="p-4 bg-accent/10 border border-accent/30 rounded-lg mb-4">
                  <p className="text-accent font-medium">{impact.recommendation}</p>
                </div>

                {/* Deadlines Affected */}
                {impact.deadlinesAffected.length > 0 && (
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-bright mb-2">
                      Deadlines Shifted
                    </h3>
                    <div className="space-y-2">
                      {impact.deadlinesAffected.map((d, i) => {
                        const project = projects.find((p) => p.id === d.projectId);
                        const isDelayed = parseISO(d.newDate) > parseISO(d.oldDate);
                        return (
                          <div
                            key={i}
                            className="flex items-center justify-between p-2 bg-elevated rounded"
                          >
                            <span className="text-sm text-text">{project?.title}</span>
                            <span
                              className={`text-xs font-mono ${
                                isDelayed ? 'text-danger' : 'text-safe'
                              }`}
                            >
                              {format(parseISO(d.oldDate), 'MMM d')} →{' '}
                              {format(parseISO(d.newDate), 'MMM d')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Conflicts */}
                {impact.conflicts.length > 0 && (
                  <div className="p-4 bg-danger/10 border border-danger/30 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle className="text-danger" size={18} />
                      <span className="font-semibold text-danger">
                        Conflicts Detected
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {impact.conflicts.map((c, i) => (
                        <li key={i} className="text-sm text-text">
                          • {c.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Cadence Analysis */}
          <div className="bg-surface rounded-xl p-6 border border-white/5">
            <h2 className="text-lg font-semibold text-bright mb-4">
              Cadence Feasibility
            </h2>
            <p className="text-subtle text-sm mb-4">
              Can you sustain these publishing frequencies with current resources?
            </p>

            <div className="space-y-3">
              {[
                { days: 4, analysis: cadenceAnalysis.days4 },
                { days: 5, analysis: cadenceAnalysis.days5 },
                { days: 6, analysis: cadenceAnalysis.days6 },
                { days: 7, analysis: cadenceAnalysis.days7 },
              ].map(({ days, analysis }) => (
                <div
                  key={days}
                  className={`p-4 rounded-lg border ${
                    analysis.feasible
                      ? 'bg-safe/10 border-safe/30'
                      : 'bg-danger/10 border-danger/30'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-bright">
                      {days}-day cadence
                    </span>
                    <span
                      className={`text-sm font-medium ${
                        analysis.feasible ? 'text-safe' : 'text-danger'
                      }`}
                    >
                      {analysis.feasible ? 'Feasible' : 'Not Feasible'}
                    </span>
                  </div>
                  <p className="text-sm text-subtle">{analysis.recommendation}</p>
                  {analysis.bottleneck && (
                    <p className="text-xs text-danger mt-1">
                      Bottleneck: {analysis.bottleneck}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatChange(
  change: ScenarioChange,
  team: { id: string; name: string }[],
  projects: { id: string; title: string }[]
): string {
  switch (change.type) {
    case 'day_off': {
      const person = team.find((p) => p.id === change.personId);
      return `${person?.name ?? 'Unknown'} takes ${format(parseISO(change.date), 'MMM d')} off`;
    }
    case 'early_publish': {
      const project = projects.find((p) => p.id === change.projectId);
      return `Publish "${project?.title ?? 'Unknown'}" on ${format(parseISO(change.newDate), 'MMM d')}`;
    }
    case 'add_member':
      return `Add new team member: ${change.member.name}`;
    case 'skip_project': {
      const project = projects.find((p) => p.id === change.projectId);
      return `Skip "${project?.title ?? 'Unknown'}"`;
    }
    case 'add_project':
      return `Add project from template after position ${change.insertAfter}`;
    default:
      return 'Unknown change';
  }
}
