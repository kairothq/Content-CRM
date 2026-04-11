import { useState } from 'react';
import {
  Layers,
  LayoutDashboard,
  Users,
  Calendar,
  Settings,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Rocket,
} from 'lucide-react';

const STORAGE_KEY = 'content-crm-walkthrough-seen';

interface WelcomeProps {
  onComplete: () => void;
}

const slides = [
  {
    icon: Sparkles,
    title: 'Welcome to Content Pipeline',
    subtitle: 'Your team workflow engine',
    description:
      'Plan, schedule, and track any project — videos, podcasts, design work, or anything with phases. Assign work to your team and get realistic completion dates automatically.',
    color: '#e8ff47',
  },
  {
    icon: Layers,
    title: 'Workflow Templates',
    subtitle: 'Define how work gets done',
    description:
      'Create reusable templates with custom phases, durations, and dependencies. A "Video Production" template is included by default — or build your own for any workflow. Each phase can be assigned to a team member.',
    color: '#8b5cf6',
    tip: 'Go to Settings to create and edit templates',
  },
  {
    icon: Users,
    title: 'Team & Scheduling',
    subtitle: 'Smart capacity-based dates',
    description:
      'Add team members with their work days. When you create a project, the scheduler calculates dates based on each person\'s availability, phase dependencies, and day constraints. No double-booking.',
    color: '#3b82f6',
    tip: 'Each person has 1.0 work units per day — phases consume capacity realistically',
  },
  {
    icon: LayoutDashboard,
    title: 'Pipeline & Dashboard',
    subtitle: 'Track everything at a glance',
    description:
      'The Pipeline shows your projects as a kanban board with columns matching your workflow phases. Drag projects forward as work progresses. The Dashboard shows buffer health, upcoming deadlines, and alerts.',
    color: '#22c55e',
    tip: 'Pipeline columns are dynamic — they match whatever phases your projects use',
  },
  {
    icon: Calendar,
    title: 'Calendar & Timeline',
    subtitle: 'See the full picture',
    description:
      'Calendar shows who\'s working on what each day. Timeline gives you a Gantt view of all projects with drag-to-reschedule. Export to .ICS for your calendar app.',
    color: '#f59e0b',
  },
  {
    icon: Settings,
    title: 'What-If & Resources',
    subtitle: 'Plan ahead',
    description:
      'Use the Simulator to test scenarios — what happens if someone takes a day off? What if you add a team member? Resources view shows workload per person so you can spot overload.',
    color: '#ec4899',
  },
  {
    icon: Rocket,
    title: 'You\'re all set!',
    subtitle: 'Start by creating a project',
    description:
      'Head to the Pipeline and hit the + button to create your first project. Pick a template, assign team members to each phase, and watch the schedule build itself.',
    color: '#e8ff47',
    tip: 'Connect Supabase in Settings to persist your data across sessions',
  },
];

export function Welcome({ onComplete }: WelcomeProps) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const slide = slides[currentSlide];
  const Icon = slide.icon;
  const isLast = currentSlide === slides.length - 1;
  const isFirst = currentSlide === 0;
  const progress = ((currentSlide + 1) / slides.length) * 100;

  const handleNext = () => {
    if (isLast) {
      localStorage.setItem(STORAGE_KEY, 'true');
      onComplete();
    } else {
      setCurrentSlide((s) => s + 1);
    }
  };

  const handleBack = () => {
    if (!isFirst) setCurrentSlide((s) => s - 1);
  };

  const handleSkip = () => {
    localStorage.setItem(STORAGE_KEY, 'true');
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-void/90 backdrop-blur-md">
      {/* Card */}
      <div className="relative w-full max-w-lg mx-4 bg-deep border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        {/* Progress bar */}
        <div className="h-1 bg-muted">
          <div
            className="h-full transition-all duration-500 ease-out"
            style={{ width: `${progress}%`, backgroundColor: slide.color }}
          />
        </div>

        {/* Content */}
        <div className="p-8 text-center">
          {/* Icon */}
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-6 transition-colors duration-500"
            style={{ backgroundColor: `${slide.color}15` }}
          >
            <Icon size={32} style={{ color: slide.color }} />
          </div>

          {/* Title */}
          <h2 className="text-2xl font-bold text-bright font-display mb-1">
            {slide.title}
          </h2>
          <p className="text-sm font-medium mb-4" style={{ color: slide.color }}>
            {slide.subtitle}
          </p>

          {/* Description */}
          <p className="text-subtle leading-relaxed text-sm mb-4">
            {slide.description}
          </p>

          {/* Tip */}
          {slide.tip && (
            <div className="bg-surface rounded-lg px-4 py-3 text-xs text-dim border border-white/5">
              <span className="font-semibold text-accent">Tip: </span>
              {slide.tip}
            </div>
          )}
        </div>

        {/* Dots */}
        <div className="flex justify-center gap-1.5 pb-4">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentSlide(i)}
              className="w-2 h-2 rounded-full transition-all duration-300"
              style={{
                backgroundColor: i === currentSlide ? slide.color : '#333',
                transform: i === currentSlide ? 'scale(1.3)' : 'scale(1)',
              }}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between px-8 pb-6">
          {isFirst ? (
            <button
              onClick={handleSkip}
              className="text-xs text-dim hover:text-subtle transition-colors"
            >
              Skip walkthrough
            </button>
          ) : (
            <button
              onClick={handleBack}
              className="flex items-center gap-1 text-sm text-subtle hover:text-bright transition-colors"
            >
              <ArrowLeft size={14} />
              Back
            </button>
          )}

          <button
            onClick={handleNext}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg font-semibold text-sm transition-all hover:scale-105"
            style={{
              backgroundColor: slide.color,
              color: '#0a0a0a',
            }}
          >
            {isLast ? 'Get Started' : 'Next'}
            {!isLast && <ArrowRight size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useWelcome() {
  const seen = localStorage.getItem(STORAGE_KEY) === 'true';
  const reset = () => localStorage.removeItem(STORAGE_KEY);
  return { seen, reset };
}
