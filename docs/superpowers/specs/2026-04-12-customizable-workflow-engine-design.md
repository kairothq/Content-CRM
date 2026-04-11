# Customizable Workflow Engine

## Problem

The scheduling engine is hardcoded to a 6-phase video production pipeline with fixed "creator"/"editor" roles. The scheduling math is solid but trapped inside rigid assumptions — making the app useless for anything other than video production.

## Goal

Make the workflow engine customizable so a boss can define their own phases, assign any team member to any phase, and get solid date calculations for any type of project (video, podcast, design, etc.).

## Scope

- Boss POV only (no team member views or auth)
- Workflow templates with per-project overrides
- Generic team members (no hardcoded roles)
- Dynamic scheduler that reads phase config per project
- All existing views adapted to dynamic phases

## Out of Scope

- Auth/login
- Team member self-service
- Notifications/reminders
- File attachments
- Real-time collaboration

---

## Data Model

### WorkflowTemplate (NEW)

```typescript
interface WorkflowTemplate {
  id: string
  name: string                      // "Video Production", "Podcast"
  phases: TemplatePhase[]           // ordered list
}

interface TemplatePhase {
  name: string                      // "Script", "Edit", etc.
  defaultDuration: number           // days (supports decimals like 0.5)
  defaultAssigneeId?: string        // team member ID (optional default)
  dependsOn: string[]               // phase names that must finish first
  constraints?: PhaseConstraints    // optional day/parallel restrictions
}

interface PhaseConstraints {
  allowedDays?: number[]            // 0=Sun..6=Sat — restricts to these days
  maxParallel?: number              // max concurrent projects in this phase
}
```

### Person (CHANGED — simplified)

```typescript
interface Person {
  id: string
  name: string
  color: string                     // hex color for UI
  workDays: number[]                // e.g. [1,2,3,4,5] for Mon-Fri
}
```

Removes: `role: PersonRole` (was 'creator' | 'editor')

Work days move from role-level config (`creatorWorkDays`, `editorWorkDays`) to per-person config.

### Project (RENAMED from Video)

```typescript
interface Project {
  id: string
  number: number
  title: string
  templateId?: string               // which template it was created from
  status: ProjectStatus             // 'active' | 'paused' | 'completed' | 'published'
  projectType: string               // 'personal' | 'client' (extensible)
  isSponsored: boolean
  isPaused: boolean
  priority: number
  deadline?: string                 // ISO date
  phases: ProjectPhase[]            // ordered, per-project (copied from template + edited)
  publishDate?: string
  actualPublishDate?: string
  notes?: string
}

type ProjectStatus = 'active' | 'paused' | 'completed' | 'published'
```

### ProjectPhase (CHANGED from VideoPhase)

```typescript
interface ProjectPhase {
  name: string
  status: 'pending' | 'in_progress' | 'completed' | 'blocked'
  assigneeId: string                // specific team member ID
  startDate?: string                // ISO date, calculated by scheduler
  endDate?: string                  // ISO date, calculated by scheduler
  durationDays: number              // supports decimals
  dependsOn: string[]               // phase names that must complete first
  constraints?: PhaseConstraints    // optional per-phase restrictions
  isManualOverride?: boolean        // if true, scheduler preserves dates
}
```

### ScheduleConfig (CHANGED)

```typescript
interface ScheduleConfig {
  startDate: string
  team: Person[]
  daysOff: DayOff[]
  templates: WorkflowTemplate[]
  publishWindowDays: number         // kept for buffer calculations
  targetBufferVideos: number        // kept for buffer calculations
}
```

Removes: `constraints.shootDays`, `constraints.maxVideosPerShoot`, `constraints.scriptDays`, `constraints.storyboardDays`, `constraints.editDays`, `constraints.polishDays`, `constraints.reviewDays`, `constraints.creatorWorkDays`, `constraints.editorWorkDays`, all overlap toggles.

All of these are now expressed per-phase in templates/projects.

### DayOff (UNCHANGED)

```typescript
interface DayOff {
  personId: string
  date: string
  reason?: string
}
```

---

## Supabase Schema Changes

### New table: `templates`

```sql
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phases JSONB NOT NULL DEFAULT '[]'
);
```

### Renamed table: `videos` -> `projects`

```sql
ALTER TABLE videos RENAME TO projects;
ALTER TABLE projects RENAME COLUMN video_type TO project_type;
ALTER TABLE projects ADD COLUMN template_id TEXT;
-- phases JSONB column stays, schema changes handled in app code
```

### Changed table: `team`

```sql
-- Remove role column, add work_days
ALTER TABLE team DROP COLUMN IF EXISTS role;
ALTER TABLE team ADD COLUMN work_days JSONB DEFAULT '[1,2,3,4,5]';
```

### Changed table: `config`

```sql
-- constraints JSONB simplified (remove hardcoded phase durations, role work days)
-- templates moved to their own table
```

---

## Scheduler Refactor

The core algorithm stays the same: capacity-based scheduling with 1.0 work units per person per day, dependency resolution, and conflict detection.

### What changes:

1. **Phase iteration**: Instead of hardcoded `['script', 'storyboard', 'shoot', 'edit', 'polish', 'review']`, read `project.phases` array in order.

2. **Dependencies**: Instead of hardcoded `edit needs storyboard AND shoot`, read `phase.dependsOn` array. Find the latest end date among all dependency phases.

3. **Work day check**: Instead of `isWorkDay(date, personId, config)` checking role-based work days, check `person.workDays` directly.

4. **Day constraints**: Instead of global `shootDays` config, check `phase.constraints.allowedDays` if present. If a phase has `allowedDays: [6]`, it can only be scheduled on Saturdays.

5. **Parallel limits**: If `phase.constraints.maxParallel` is set, check how many other projects have that same phase name scheduled on the same day.

6. **Assignee resolution**: Instead of looking up by role, look up by `phase.assigneeId` directly.

### Key functions to refactor:

| Function | Change |
|----------|--------|
| `scheduleVideo()` | Rename to `scheduleProject()`. Iterate `project.phases` instead of hardcoded phases. |
| `scheduleAllVideos()` | Rename to `scheduleAllProjects()`. Same priority-based logic. |
| `schedulePhaseWithCapacity()` | Remove hardcoded phase name checks. Use `phase.assigneeId` to find person. |
| `findNextShootDay()` | Generalize to `findNextAllowedDay(date, allowedDays)`. Used when `phase.constraints.allowedDays` is set. |
| `isWorkDay()` | Look up `person.workDays` instead of role-based config. |
| `getPersonForPhase()` | Remove. Assignee is `phase.assigneeId` directly. |
| `DEFAULT_CONSTRAINTS` | Remove. Defaults live in templates. |

### What stays the same:

- `WorkCapacity` tracking (1.0 units per person per day)
- `bookCapacity()` / `getAvailableCapacity()` logic
- Manual override preservation (`isManualOverride`)
- Paused project handling (clear dates, release capacity)
- Buffer status calculation (adapt to count completed phases instead of hardcoded "ready" status)

---

## UI Changes

### Settings (components/Settings.tsx)

**Add "Workflow Templates" section:**
- List of templates with edit/delete
- Template editor: name field + phase list
- Phase editor per template: name, default duration, default assignee (dropdown of team members), dependencies (multi-select of other phases in this template), optional day constraints
- Drag to reorder phases within a template
- "Add Phase" button at bottom of list
- Built-in "Video Production" template cannot be deleted but can be edited

**Simplify team section:**
- Remove "Role" field (was creator/editor dropdown)
- Add "Work Days" checkboxes (Mon-Sun) per team member

**Remove hardcoded constraints:**
- Remove: Shoot Days config, Script/Storyboard/Edit/Polish/Review duration sliders, Creator/Editor work day selectors, overlap toggles
- Keep: Publish Window, Buffer Target

### Pipeline (components/Pipeline.tsx)

**Dynamic kanban columns:**
- Currently hardcoded 6 columns matching video phases
- Change to: derive columns from the union of all active projects' phase names, plus "Completed" and "Published"
- Group projects by their current active phase
- Drag-drop moves project to next/prev phase (updates phase status)

### Add/Edit Project Modal

**Template picker:**
- Dropdown of available templates (or "Blank")
- Selecting a template pre-fills the phase list
- Phase list is editable: add/remove/reorder phases, change durations, change assignees
- Each phase row: name input, duration input, assignee dropdown, dependency multi-select

### Dashboard (components/Dashboard.tsx)

- "Next Video" -> "Next Project"
- Buffer gauge logic: count projects where all phases are completed (status = 'completed') as "ready"
- Deadline tracking: use `project.deadline` instead of `clientDeadline`

### Calendar (components/Calendar.tsx)

- Already reads phase dates dynamically — just update type references from Video/VideoPhase to Project/ProjectPhase
- Remove hardcoded phase name color mapping, use assignee color instead

### Timeline (components/Timeline.tsx)

- Remove hardcoded "Creator phases" / "Editor phases" row grouping
- Group by project, show all phases in sequence
- Phase blocks colored by assignee

### Resources (components/Resources.tsx)

- Remove role-based grouping
- Show all team members equally
- Workload calculation already capacity-based, just update type references

### Simulator (components/Simulator.tsx)

- Update scenario types to work with generic phases
- "Add Editor" scenario -> "Add Team Member" scenario
- Day-off and early-publish scenarios work the same

---

## Default Template

The app ships with one built-in template that matches the current hardcoded workflow:

```typescript
const VIDEO_PRODUCTION_TEMPLATE: WorkflowTemplate = {
  id: 'default-video-production',
  name: 'Video Production',
  phases: [
    { name: 'Script', defaultDuration: 2, dependsOn: [] },
    { name: 'Storyboard', defaultDuration: 2, dependsOn: ['Script'] },
    { name: 'Shoot', defaultDuration: 1, dependsOn: ['Script'], constraints: { allowedDays: [6] } },
    { name: 'Edit', defaultDuration: 2, dependsOn: ['Storyboard', 'Shoot'] },
    { name: 'Polish', defaultDuration: 0.5, dependsOn: ['Edit'] },
    { name: 'Review', defaultDuration: 0.5, dependsOn: ['Polish'] },
  ]
}
```

---

## Migration Strategy

For existing Supabase users with data:

1. App detects old schema (has `videos` table, no `templates` table)
2. Creates `templates` table, inserts default Video Production template
3. Renames `videos` to `projects`, adds `template_id` column pointing to default template
4. Converts `team.role` to `team.work_days` (creator -> Mon-Sat, editor -> Mon-Fri, from old config)
5. Converts old `phases` JSONB format (keyed object) to new format (ordered array with `assigneeId`)
6. Removes deprecated `constraints` fields from `config`

Migration runs automatically on Supabase connect if old schema detected.

---

## Rename Map

| Old | New |
|-----|-----|
| Video | Project |
| VideoPhase | ProjectPhase |
| VideoStatus | ProjectStatus |
| VideoType | projectType (string) |
| PersonRole | removed |
| useVideos() | useProjects() |
| scheduleVideo() | scheduleProject() |
| scheduleAllVideos() | scheduleAllProjects() |
| videos table | projects table |

---

## File Change Summary

| File | Change Type |
|------|------------|
| `src/lib/types.ts` | Major rewrite — new types, remove old |
| `src/lib/scheduler.ts` | Major refactor — generic phase iteration |
| `src/lib/store.tsx` | Rename actions, add template CRUD actions |
| `src/lib/supabase.ts` | Schema migration, rename tables, add templates |
| `src/components/Settings.tsx` | Add template editor UI, simplify team/constraints |
| `src/components/Pipeline.tsx` | Dynamic columns from project phases |
| `src/components/Dashboard.tsx` | Rename Video->Project, update buffer logic |
| `src/components/Calendar.tsx` | Update type references |
| `src/components/Timeline.tsx` | Remove role-based grouping, use assignee |
| `src/components/Resources.tsx` | Remove role-based grouping |
| `src/components/Simulator.tsx` | Update scenario types |
| `src/components/Sidebar.tsx` | Minor label updates |
| `src/components/BufferGauge.tsx` | No change (already generic) |
| `src/components/Help.tsx` | Update terminology |
| `src/App.tsx` | No structural change |
| `CLAUDE.md` | Update documentation |
