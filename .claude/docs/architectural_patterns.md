# Architectural Patterns - Content Planner

## 1. State Management Pattern

### Context + Reducer (Redux-like without Redux)

**Location**: `src/lib/store.tsx`

The app uses React's built-in Context API with useReducer for predictable state updates.

```
AppProvider (store.tsx:387)
    └── AppContext.Provider
        └── useReducer(reducer, initialState)
```

**Key Implementation Details**:

- **ExtendedAppState** (store.tsx:29-34): Base state plus Supabase status
- **Action union type** (store.tsx:104-132): All possible state mutations
- **Reducer function** (store.tsx:134-375): Pure function handling all actions
- **Custom hooks** (store.tsx:506-545): `useApp()`, `useVideos()`, `useConfig()`, `useSupabase()`

**Pattern Usage Across Components**:
```typescript
// Every component accesses state the same way
const { state, dispatch } = useApp();

// Specialized hooks for common needs
const videos = useVideos();           // Just videos array
const config = useConfig();           // Just config object
const { view, setView } = useCurrentView();
const supabase = useSupabase();       // Connection + sync functions
```

**Why This Pattern**:
- No external dependencies (pure React)
- Predictable state updates via reducer
- Easy to trace state changes
- TypeScript gives full type safety on actions

---

## 2. Capacity-Based Scheduling Algorithm

### Work Units Instead of Calendar Days

**Location**: `src/lib/scheduler.ts`

The scheduler tracks work capacity per person rather than just blocking calendar dates.

**Core Data Structure** (scheduler.ts:27-34):
```typescript
interface WorkCapacity {
  personId: string;
  remainingCapacity: Map<string, number>;  // date -> remaining units (0.0-1.0)
  allocations: Map<string, { videoId, phase, units }[]>;  // what's scheduled
}
```

**Key Functions**:

| Function | Line | Purpose |
|----------|------|---------|
| `getRemainingCapacity()` | 36-52 | Check available units for a date |
| `allocateWork()` | 54-73 | Reserve capacity for a task |
| `schedulePhaseWithCapacity()` | 75-129 | Schedule a phase across days |
| `findNextDateWithCapacity()` | 131-152 | Find next available work day |
| `scheduleVideo()` | 370-564 | Orchestrate all 6 phases |
| `scheduleAllVideos()` | 566-602 | Schedule all videos with shared capacity |

**Scheduling Flow**:
1. Initialize capacity map for all team members
2. Sort videos by priority (lower = higher priority)
3. For each video, schedule phases in order:
   - Script → Storyboard → Shoot → Edit → Polish → Review
4. Each phase consumes capacity from the assigned person
5. Capacity carries over - if person uses 0.5 units, 0.5 remains for another task

**Phase Dependencies** (enforced in scheduleVideo):
- Storyboard starts after Script ends
- Shoot starts after Script ends (NOT storyboard)
- Edit starts after BOTH Storyboard AND Shoot
- Polish starts after Edit
- Review starts after Polish
- Publish = day after Review

---

## 3. Auto-Sync Pattern with Debouncing

### Supabase Integration

**Location**: `src/lib/store.tsx` (lines 419-450) and `src/lib/supabase.ts`

**Pattern**: State changes trigger debounced sync to Supabase.

**Implementation**:

```typescript
// store.tsx:419-450
useEffect(() => {
  if (!state.supabaseConnected || state.supabaseLoading) return;

  // Hash state to detect actual changes
  const stateHash = JSON.stringify({ videos, config });
  if (stateHash === lastSyncedStateRef.current) return;

  // Debounce: wait 1 second after last change
  clearTimeout(syncTimeoutRef.current);
  syncTimeoutRef.current = setTimeout(() => {
    lastSyncedStateRef.current = stateHash;
    syncToSupabase(state);
  }, 1000);
}, [state.videos, state.config, state.supabaseConnected]);
```

**Why This Pattern**:
- Prevents API spam during rapid edits
- Only syncs when data actually changed (hash comparison)
- Fire-and-forget (doesn't block UI)
- Credentials persist in localStorage for reconnection

**Sync Order** (supabase.ts:384-420):
1. Save team first (days_off has foreign key to team)
2. Save videos, config, days_off in parallel

---

## 4. Immutable State Updates

### Spread Operator Pattern

All state updates create new objects rather than mutating existing ones.

**Example from reducer** (store.tsx:140-163):
```typescript
case 'UPDATE_VIDEO': {
  return {
    ...state,
    videos: state.videos.map((v) =>
      v.id === action.payload.id ? action.payload : v
    ),
  };
}
```

**Pattern Used Everywhere**:
- `...state` for top-level state
- `.map()` for array updates
- `{ ...obj, key: newValue }` for object updates
- Never use `push()`, `splice()`, or direct assignment

---

## 5. Calendar Event Generation

### Transforming State to View-Specific Data

**Location**: `src/lib/scheduler.ts:896-955`

**Pattern**: Transform video phases into generic calendar events.

```typescript
function generateCalendarEvents(videos: Video[], config: ScheduleConfig): CalendarEvent[]
```

**Used By**:
- `Timeline.tsx` - Gantt visualization
- `Calendar.tsx` - Monthly calendar
- `generateICS()` - Export function

**Event Structure** (types.ts:145-156):
```typescript
interface CalendarEvent {
  id: string;
  title: string;
  start: string;      // YYYY-MM-DD
  end: string;
  category: string;   // phase name
  videoId: string;
  personId?: string;
  color: string;
}
```

---

## 6. Phase Colors Convention

### Consistent Color Mapping

**Pattern**: Same color mapping used across all components.

**Defined in multiple places** (should be centralized):
- `Timeline.tsx:17-25`
- `Calendar.tsx:28-36`
- `scheduler.ts:899-908`

```typescript
const phaseColors: Record<string, string> = {
  script: '#8b5cf6',     // Purple
  storyboard: '#3b82f6', // Blue
  shoot: '#ef4444',      // Red
  edit: '#f59e0b',       // Orange
  polish: '#22c55e',     // Green
  review: '#ec4899',     // Pink
  publish: '#10b981',    // Teal
};
```

---

## 7. Manual Override Preservation

### User Edits Survive Rescheduling

**Location**: `src/lib/scheduler.ts` in each phase scheduling block

**Pattern**: Check `isManualOverride` flag before auto-scheduling.

```typescript
// Example from scheduleVideo (scheduler.ts:408-418)
if (scriptPhase.isManualOverride && scriptPhase.startDate) {
  // Use manual dates
  scriptDates = {
    start: parseISO(scriptPhase.startDate),
    end: parseISO(scriptPhase.endDate),
  };
} else {
  // Auto-schedule
  scriptDates = schedulePhaseWithCapacity(...);
}
```

**Set via UPDATE_PHASE action** (store.tsx:313-336):
```typescript
updates: {
  startDate: '...',
  endDate: '...',
  isManualOverride: true,  // This flag preserves the manual edit
}
```

---

## 8. Error Handling Pattern

### Result Objects

**Location**: `src/lib/supabase.ts` (all CRUD functions)

**Pattern**: Return `{ success, error?, data? }` objects instead of throwing.

```typescript
// Example return types
Promise<{ success: boolean; error?: string }>
Promise<{ data: Video[] | null; error?: string }>
```

**Usage**:
```typescript
const result = await saveVideos(videos);
if (!result.success) {
  console.error('Save failed:', result.error);
}
```

**Why**:
- Explicit error handling
- No try-catch needed at call site
- Easy to aggregate multiple operation results

---

## 9. View Mode Routing

### Single-Page App Navigation

**Location**: `src/App.tsx:49-62`

**Pattern**: Switch statement on `currentView` state.

```typescript
const renderView = () => {
  switch (state.currentView) {
    case 'dashboard': return <Dashboard />;
    case 'pipeline': return <Pipeline />;
    // ... etc
  }
};
```

**View changes via**:
```typescript
dispatch({ type: 'SET_VIEW', payload: 'calendar' });
// or
const { setView } = useCurrentView();
setView('calendar');
```

---

## 10. Database Schema Conventions

### Snake Case in DB, Camel Case in App

**Location**: `src/lib/supabase.ts` (conversion functions)

**DB columns**: `is_sponsored`, `video_type`, `client_deadline`
**App properties**: `isSponsored`, `videoType`, `clientDeadline`

**Conversion functions** (supabase.ts:91-127):
- `videoToDb()` - JS → DB format
- `dbToVideo()` - DB → JS format

**JSONB for complex data**:
- `phases` column stores entire phases object as JSON
- `constraints` column stores schedule constraints as JSON

---

## Summary: When to Use Each Pattern

| Scenario | Pattern | Location |
|----------|---------|----------|
| Add new state field | ExtendedAppState + Action + Reducer | store.tsx |
| Change scheduling logic | Modify scheduleVideo/schedulePhaseWithCapacity | scheduler.ts |
| Add database field | Update conversion functions + SQL schema | supabase.ts |
| Add new view | ViewMode type + App.tsx switch + Sidebar | Multiple |
| Handle async operation | Result object pattern | supabase.ts |
| Track manual user edits | isManualOverride flag | types.ts, scheduler.ts |
