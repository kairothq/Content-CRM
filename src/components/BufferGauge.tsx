import { motion } from 'motion/react';
import { Shield, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { BufferStatus } from '../lib/types';
import { format, parseISO } from 'date-fns';

interface BufferGaugeProps {
  status: BufferStatus;
}

export function BufferGauge({ status }: BufferGaugeProps) {
  const {
    videosReady,
    videosInPipeline,
    daysUntilDeadline,
    safetyLevel,
    nextPublishWindow,
    projectedReadyDate,
  } = status;

  // Calculate gauge percentage (0-100)
  // Based on projects ready + days until deadline
  const maxBuffer = 3; // Ideal buffer
  const bufferScore = Math.min(videosReady / maxBuffer, 1);
  const timeScore = Math.min(daysUntilDeadline / 7, 1);
  const gaugePercent = Math.round((bufferScore * 0.6 + timeScore * 0.4) * 100);

  const statusConfig = {
    safe: {
      color: '#22c55e',
      bg: 'bg-safe/10',
      border: 'border-safe/30',
      glow: 'glow-safe',
      icon: <CheckCircle2 className="text-safe" size={24} />,
      label: 'ON TRACK',
      message: 'Buffer is healthy. You have breathing room.',
    },
    warning: {
      color: '#f59e0b',
      bg: 'bg-warning/10',
      border: 'border-warning/30',
      glow: 'glow-warning',
      icon: <AlertTriangle className="text-warning" size={24} />,
      label: 'CAUTION',
      message: 'Buffer is thin. Consider accelerating production.',
    },
    danger: {
      color: '#ef4444',
      bg: 'bg-danger/10',
      border: 'border-danger/30',
      glow: 'glow-danger',
      icon: <Shield className="text-danger" size={24} />,
      label: 'AT RISK',
      message: 'Critical! Publishing deadline at risk.',
    },
  };

  const config = statusConfig[safetyLevel];

  // Arc path for gauge
  const size = 200;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * Math.PI; // Half circle
  const offset = circumference - (gaugePercent / 100) * circumference;

  return (
    <div
      className={`${config.bg} ${config.border} border rounded-2xl p-8 ${config.glow} transition-all duration-500`}
    >
      <div className="flex items-start justify-between mb-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            {config.icon}
            <span
              className="text-sm font-bold tracking-widest"
              style={{ color: config.color }}
            >
              {config.label}
            </span>
          </div>
          <h2 className="text-2xl font-bold text-bright">Buffer Status</h2>
          <p className="text-subtle mt-1">{config.message}</p>
        </div>
      </div>

      <div className="flex items-center gap-8">
        {/* Gauge */}
        <div className="relative">
          <svg width={size} height={size / 2 + 20} className="transform -rotate-0">
            {/* Background arc */}
            <path
              d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            {/* Progress arc */}
            <motion.path
              d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
              fill="none"
              stroke={config.color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 1, ease: 'easeOut' }}
            />
          </svg>

          {/* Center text */}
          <div className="absolute inset-0 flex flex-col items-center justify-end pb-2">
            <motion.span
              className="text-5xl font-bold text-bright font-mono"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.5 }}
            >
              {gaugePercent}
            </motion.span>
            <span className="text-xs text-subtle uppercase tracking-wider">
              Health Score
            </span>
          </div>
        </div>

        {/* Stats */}
        <div className="flex-1 grid grid-cols-2 gap-4">
          <div className="bg-void/50 rounded-xl p-4">
            <p className="text-xs text-subtle uppercase tracking-wider mb-1">
              Projects Ready
            </p>
            <p className="text-3xl font-bold text-bright font-mono">
              {videosReady}
            </p>
          </div>

          <div className="bg-void/50 rounded-xl p-4">
            <p className="text-xs text-subtle uppercase tracking-wider mb-1">
              In Pipeline
            </p>
            <p className="text-3xl font-bold text-bright font-mono">
              {videosInPipeline}
            </p>
          </div>

          <div className="bg-void/50 rounded-xl p-4">
            <p className="text-xs text-subtle uppercase tracking-wider mb-1">
              Days to Deadline
            </p>
            <p
              className="text-3xl font-bold font-mono"
              style={{ color: daysUntilDeadline <= 3 ? config.color : 'white' }}
            >
              {daysUntilDeadline}
            </p>
          </div>

          <div className="bg-void/50 rounded-xl p-4">
            <p className="text-xs text-subtle uppercase tracking-wider mb-1">
              Next Ready
            </p>
            <p className="text-lg font-bold text-bright font-mono">
              {projectedReadyDate
                ? format(parseISO(projectedReadyDate), 'MMM d')
                : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Publish Window */}
      <div className="mt-6 pt-6 border-t border-white/10">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-subtle uppercase tracking-wider">
              Current 7-Day Window
            </p>
            <p className="text-bright font-mono">
              {format(parseISO(nextPublishWindow.start), 'MMM d')} -{' '}
              {format(parseISO(nextPublishWindow.end), 'MMM d')}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-subtle uppercase tracking-wider">
              Requirement
            </p>
            <p className="text-bright">
              {videosReady >= 1 ? (
                <span className="text-safe">1 project ready</span>
              ) : (
                <span className="text-danger">Need 1 project ready</span>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
