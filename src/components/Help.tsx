import { X, FileText, Kanban, Calendar, CalendarDays, FlaskConical, Users, Settings } from 'lucide-react';

interface HelpProps {
  onClose: () => void;
}

export function Help({ onClose }: HelpProps) {
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-2xl border border-white/10 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-surface border-b border-white/10 p-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-bright">How to Use Content Pipeline Planner</h2>
          <button
            onClick={onClose}
            className="p-2 text-subtle hover:text-text transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        <div className="p-6 space-y-8">
          {/* Overview */}
          <section>
            <h3 className="text-lg font-semibold text-bright mb-3">Overview</h3>
            <p className="text-text leading-relaxed">
              This tool helps you plan and track your content production pipeline.
              It automatically schedules projects based on your constraints (shoot days,
              editor availability, etc.) and shows you what needs to be done and when.
            </p>
          </section>

          {/* Key Concepts */}
          <section>
            <h3 className="text-lg font-semibold text-bright mb-3">Key Concepts</h3>
            <div className="space-y-4">
              <div className="bg-elevated rounded-lg p-4">
                <h4 className="font-medium text-accent mb-2">Project Phases</h4>
                <p className="text-subtle text-sm mb-2">Each project goes through these phases:</p>
                <ol className="text-sm text-text space-y-1 ml-4 list-decimal">
                  <li><strong>Script</strong> - You write the script (1-2 days)</li>
                  <li><strong>Storyboard</strong> - Editor creates storyboard (2 days)</li>
                  <li><strong>Shoot</strong> - You shoot the footage (Saturdays only, max 3 projects)</li>
                  <li><strong>Edit</strong> - Editor edits the footage (2 days)</li>
                  <li><strong>Polish</strong> - Editor adds finishing touches (1 day)</li>
                  <li><strong>Review</strong> - You review and approve (1 day)</li>
                  <li><strong>Ready</strong> - Project is ready to publish</li>
                </ol>
              </div>

              <div className="bg-elevated rounded-lg p-4">
                <h4 className="font-medium text-accent mb-2">Project Types</h4>
                <ul className="text-sm text-text space-y-1 ml-4 list-disc">
                  <li><span className="text-personal">Personal</span> - Your regular content</li>
                  <li><span className="text-client">Client</span> - Client work with hard deadlines</li>
                  <li><span className="text-warning">Sponsored</span> - Projects with sponsor commitments</li>
                </ul>
              </div>

              <div className="bg-elevated rounded-lg p-4">
                <h4 className="font-medium text-accent mb-2">Project Status</h4>
                <ul className="text-sm text-text space-y-1 ml-4 list-disc">
                  <li><strong>Active</strong> - Project is currently in production</li>
                  <li><strong>Paused</strong> - Project is on hold</li>
                  <li><strong>Completed</strong> - All phases done, ready to publish</li>
                  <li><strong>Published</strong> - Project has been published</li>
                </ul>
              </div>
            </div>
          </section>

          {/* Views */}
          <section>
            <h3 className="text-lg font-semibold text-bright mb-3">Views</h3>
            <div className="space-y-3">
              <ViewCard
                icon={<FileText size={20} />}
                title="Dashboard"
                description="Overview of your buffer status, upcoming deadlines, and quick stats. The buffer gauge shows how many projects are ready to publish."
              />
              <ViewCard
                icon={<Kanban size={20} />}
                title="Pipeline"
                description="Kanban board showing projects in each stage. Drag cards to move between stages, click the edit icon to modify details, or use 'Advance' to move to the next status."
              />
              <ViewCard
                icon={<Calendar size={20} />}
                title="Calendar"
                description="Monthly view showing what tasks are scheduled for each day and who is working on them. Great for seeing the big picture."
              />
              <ViewCard
                icon={<CalendarDays size={20} />}
                title="Timeline"
                description="Gantt-style view showing project phases across time. Navigate weeks with arrows and export to .ics for calendar integration."
              />
              <ViewCard
                icon={<FlaskConical size={20} />}
                title="What-If Simulator"
                description="Test scenarios like taking days off, adding projects, or changing cadence. See how changes affect your schedule before committing."
              />
              <ViewCard
                icon={<Users size={20} />}
                title="Resources"
                description="View team workload and availability. See who is working on what and identify potential bottlenecks."
              />
              <ViewCard
                icon={<Settings size={20} />}
                title="Settings"
                description="Configure constraints like shoot days, work days, and team members. Add days off and adjust durations."
              />
            </div>
          </section>

          {/* Tips */}
          <section>
            <h3 className="text-lg font-semibold text-bright mb-3">Tips</h3>
            <ul className="text-sm text-text space-y-2 ml-4 list-disc">
              <li>
                <strong>Buffer is key:</strong> Aim to have 2+ projects in "Completed" status at all times.
                The buffer gauge on the Dashboard shows your safety level.
              </li>
              <li>
                <strong>Plan shoots carefully:</strong> You can only shoot on Saturdays (max 3 projects).
                Script multiple projects before each shoot day.
              </li>
              <li>
                <strong>Client projects have priority:</strong> Projects with client deadlines show warnings
                when the deadline is approaching.
              </li>
              <li>
                <strong>Use What-If:</strong> Before taking a day off or adding a rush project,
                use the simulator to see the impact on your schedule.
              </li>
              <li>
                <strong>Edit projects:</strong> Click the edit icon (pencil) on any project card
                in the Pipeline to change title, type, deadline, or status.
              </li>
            </ul>
          </section>

          {/* Scheduling Logic */}
          <section>
            <h3 className="text-lg font-semibold text-bright mb-3">How Scheduling Works</h3>
            <p className="text-text text-sm leading-relaxed">
              When you add a project, the system automatically calculates the earliest possible
              dates for each phase based on:
            </p>
            <ul className="text-sm text-text space-y-1 ml-4 mt-2 list-disc">
              <li>Your work days and days off</li>
              <li>Editor's availability (can't overlap on multiple projects)</li>
              <li>Shoot day constraints (Saturdays only)</li>
              <li>Phase dependencies (e.g., edit can't start before shoot)</li>
            </ul>
            <p className="text-subtle text-sm mt-2">
              The "Ready by" date shown on each project card is when you can expect the project
              to be ready for publishing.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function ViewCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex gap-4 bg-elevated rounded-lg p-4">
      <div className="text-accent flex-shrink-0">{icon}</div>
      <div>
        <h4 className="font-medium text-bright">{title}</h4>
        <p className="text-subtle text-sm mt-1">{description}</p>
      </div>
    </div>
  );
}
