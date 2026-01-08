# Content Planner - Claude Code Reference

## Project Overview

Video production pipeline management app for content creators. Manages scheduling from ideation through publishing with capacity-aware scheduling, team coordination, and Supabase persistence.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | React 19, TypeScript 5.9, Vite 7 |
| Styling | Tailwind CSS 4, Lucide icons |
| State | React Context + useReducer (no Redux) |
| Database | Supabase (PostgreSQL) |
| Utilities | date-fns, Motion |

## Project Structure

```
src/
├── components/     # React UI components (10 files)
├── lib/
│   ├── types.ts    # All TypeScript interfaces
│   ├── store.tsx   # State management (Context + Reducer)
│   ├── scheduler.ts # Core scheduling algorithm (1000+ lines)
│   └── supabase.ts # Database CRUD operations
├── App.tsx         # Root component with routing
├── main.tsx        # Entry point
└── index.css       # Tailwind config + theme variables
```

## Key Files by Purpose

| Purpose | File | Key Lines |
|---------|------|-----------|
| State types | `src/lib/types.ts` | Video:20, ScheduleConfig:126 |
| Actions | `src/lib/store.tsx` | Action type:104-132 |
| Scheduling | `src/lib/scheduler.ts` | scheduleVideo:370, scheduleAllVideos:566 |
| Phase constraints | `src/lib/scheduler.ts` | DEFAULT_CONSTRAINTS:154-177 |
| Theme colors | `src/index.css` | @theme block:1-50 |
| Supabase schema | `src/lib/supabase.ts` | CREATE_TABLES_SQL:440-500 |

## Essential Commands

```bash
npm run dev      # Start dev server (localhost:5173)
npm run build    # Production build (runs tsc + vite)
npm run lint     # ESLint check
npm run preview  # Preview production build
```

## Core Concepts

### Video Phases (6 sequential steps)
1. **Script** (Creator, 2 days) - Writing
2. **Storyboard** (Editor, 2 days) - Visual planning
3. **Shoot** (Creator, 1 day, Saturdays) - Filming
4. **Edit** (Editor, 2 days) - Assembly
5. **Polish** (Editor, 0.5 days) - Final touches
6. **Review** (Creator, 0.5 days) - Approval

### Video States
`idea` → `script` → `storyboard` → `shooting` → `editing` → `polishing` → `review` → `ready` → `scheduled` → `published`

### Scheduling Rules
- 1.0 work unit per person per day (storypoint-based)
- Phases consume capacity, not just calendar days
- Edit requires BOTH storyboard AND shoot complete
- Publish date = day after review completes
- Paused videos release their scheduled time

## State Management Quick Reference

```typescript
// Access state anywhere
const { state, dispatch } = useApp();

// Common actions
dispatch({ type: 'ADD_VIDEO', payload: { isSponsored, videoType, title } });
dispatch({ type: 'UPDATE_PHASE', payload: { videoId, phaseName, updates } });
dispatch({ type: 'RESCHEDULE_ALL' });
```

## Supabase Integration

- Credentials in localStorage (`supabase_url`, `supabase_anon_key`)
- Auto-sync on state changes (1s debounce)
- Tables: `videos`, `config`, `team`, `days_off`
- Uses RLS with anon access policies

### Connect via Settings UI or:
```typescript
const { connect, disconnect, sync } = useSupabase();
await connect(url, anonKey);
```

## Component Responsibilities

| Component | Purpose | Lines |
|-----------|---------|-------|
| Dashboard | Buffer status, alerts, metrics | 294 |
| Pipeline | Kanban board, drag-drop status | 818 |
| Timeline | Gantt chart, phase duration controls | 528 |
| Calendar | Monthly view, ICS export | 445 |
| Simulator | What-if scenario testing | 450 |
| Resources | Team allocation view | 397 |
| Settings | Config, team, Supabase connection | 627 |

## Common Patterns

When modifying scheduling logic, see: `.claude/docs/architectural_patterns.md`

### Adding a new action:
1. Add to Action type union (`store.tsx:104`)
2. Add case in reducer (`store.tsx:134`)
3. Dispatch from component

### Adding a new view:
1. Add to ViewMode type (`types.ts:166`)
2. Create component in `components/`
3. Add case in App.tsx router
4. Add nav item in Sidebar.tsx

## Additional Documentation

- `.claude/docs/architectural_patterns.md` - State, scheduling, and sync patterns
- `.claude/plans/` - Implementation plans for major features

## Testing Checklist

After scheduler changes:
- [ ] Videos don't overlap for same person
- [ ] Publish is after review end date
- [ ] Paused videos don't block others
- [ ] Manual overrides persist through reschedule

After Supabase changes:
- [ ] Check browser console for sync logs
- [ ] Verify data in Supabase Table Editor
- [ ] Test disconnect/reconnect flow
