import { useEffect, useState } from 'react';
import { Box, Button, Chip, Stack, Typography, keyframes, useTheme } from '@mui/material';
import type { AuthProgressPhase, AuthProgressState } from '../services/authProgress';

export const STARTUP_ANIM_STORAGE_KEY = 'mdxm_startup_anim';

export function isStartupAnimationEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(STARTUP_ANIM_STORAGE_KEY) !== '0';
}

// Exact Option A (Cabinet Ring & Slide) A1-A8 button arcs on 48x48 viewBox
const CABINET_ARCS: string[] = Array.from({ length: 8 }, (_, k) => {
  const centerDeg = -67.5 + k * 45;
  const r = 16.4;
  const a1 = ((centerDeg - 13) * Math.PI) / 180;
  const a2 = ((centerDeg + 13) * Math.PI) / 180;
  const x1 = (24 + r * Math.cos(a1)).toFixed(2);
  const y1 = (24 + r * Math.sin(a1)).toFixed(2);
  const x2 = (24 + r * Math.cos(a2)).toFixed(2);
  const y2 = (24 + r * Math.sin(a2)).toFixed(2);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
});

const tileEnter = keyframes`
  0% { transform: scale(0.88); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
`;

const arcBoot = keyframes`
  0% { opacity: 0; stroke-dashoffset: 8; }
  35% { opacity: 1; }
  100% { opacity: 1; stroke-dashoffset: 0; }
`;

const arcChase = keyframes`
  0%, 100% { opacity: 0.26; }
  22% { opacity: 1; }
  50% { opacity: 0.36; }
`;

const chevronGlide = keyframes`
  0% { transform: translateX(-6px); opacity: 0; }
  100% { transform: translateX(0); opacity: 1; }
`;

const wordmarkReveal = keyframes`
  0% { transform: translateY(8px); opacity: 0; }
  100% { transform: translateY(0); opacity: 1; }
`;

const AUTH_STEPS: Array<{ id: AuthProgressPhase; label: string }> = [
  { id: 'checking', label: 'Session' },
  { id: 'renewing', label: 'Cookie' },
  { id: 'relogging', label: 'Sign In' },
];

interface StartupSplashProps {
  visible: boolean;
  authProgress: AuthProgressState | null;
  onIntroComplete: () => void;
  onSkip: () => void;
  onCancelAuth: () => void;
}

export function StartupSplash({
  visible,
  authProgress,
  onIntroComplete,
  onSkip,
  onCancelAuth,
}: StartupSplashProps) {
  const theme = useTheme();
  const [introDone, setIntroDone] = useState(false);
  const [exiting, setExiting] = useState(false);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const isConnecting = Boolean(authProgress?.active && authProgress.context === 'startup');

  useEffect(() => {
    if (!visible) return;
    const duration = reducedMotion ? 400 : 1250;
    const timer = window.setTimeout(() => {
      setIntroDone(true);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [visible, reducedMotion]);

  useEffect(() => {
    if (!visible || !introDone || isConnecting) return;
    setExiting(true);
    const fadeTimer = window.setTimeout(() => {
      onIntroComplete();
    }, reducedMotion ? 100 : 240);
    return () => window.clearTimeout(fadeTimer);
  }, [visible, introDone, isConnecting, onIntroComplete, reducedMotion]);

  if (!visible) return null;

  const isDark = theme.palette.mode === 'dark';
  const tileBg = isDark ? theme.m3.primaryContainer : theme.palette.primary.main;
  const innerDiscFill = isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(0, 0, 0, 0.22)';
  const primaryStroke = isDark ? theme.m3.onPrimaryContainer : theme.palette.primary.contrastText;
  const secondaryStroke = isDark ? theme.palette.primary.main : theme.m3.primaryContainer;

  const activeStepIdx = authProgress
    ? AUTH_STEPS.findIndex((s) => s.id === authProgress.phase)
    : 0;

  return (
    <Box
      role="dialog"
      aria-label="Maiterial Net startup"
      onClick={() => {
        if (!isConnecting) onSkip();
      }}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: (t) => t.zIndex.modal + 40,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        px: 3,
        bgcolor: theme.palette.background.default,
        opacity: exiting ? 0 : 1,
        transform: exiting ? 'translateY(-6px)' : 'translateY(0)',
        transition: 'opacity 220ms cubic-bezier(0.2, 0, 0, 1), transform 220ms cubic-bezier(0.2, 0, 0, 1)',
        cursor: isConnecting ? 'default' : 'pointer',
        userSelect: 'none',
      }}
    >
      {/* Inline Option A vector emblem adapted to active Material You seed theme */}
      <Box
        sx={{
          width: 120,
          height: 120,
          mb: 2.5,
          animation: reducedMotion
            ? 'none'
            : `${tileEnter} 280ms cubic-bezier(0.2, 0, 0, 1) both`,
        }}
      >
        <Box
          component="svg"
          viewBox="0 0 48 48"
          aria-hidden="true"
          sx={{ width: '100%', height: '100%', display: 'block' }}
        >
          <rect x="0" y="0" width="48" height="48" rx="12" fill={tileBg} />
          <circle cx="24" cy="24" r="12" fill={innerDiscFill} />

          {/* 8 cabinet button arcs (clockwise boot sweep, calm chase during NET login) */}
          {CABINET_ARCS.map((d, idx) => (
            <Box
              key={idx}
              component="path"
              d={d}
              fill="none"
              stroke={primaryStroke}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray="8"
              sx={{
                animation: reducedMotion
                  ? 'none'
                  : isConnecting
                    ? `${arcChase} 1200ms ease-in-out ${idx * 150}ms infinite`
                    : `${arcBoot} 340ms cubic-bezier(0.2, 0, 0, 1) ${120 + idx * 55}ms both`,
              }}
            />
          ))}

          {/* Twin rhythm slide chevrons */}
          <Box
            component="path"
            d="M 18.2 19.6 L 23.0 24.0 L 18.2 28.4"
            fill="none"
            stroke={secondaryStroke}
            strokeWidth="3.0"
            strokeLinecap="round"
            strokeLinejoin="round"
            sx={{
              opacity: isDark ? 0.68 : 0.92,
              animation: reducedMotion
                ? 'none'
                : `${chevronGlide} 360ms cubic-bezier(0.2, 0, 0, 1) 420ms both`,
            }}
          />
          <Box
            component="path"
            d="M 24.4 19.6 L 29.2 24.0 L 24.4 28.4"
            fill="none"
            stroke={primaryStroke}
            strokeWidth="3.0"
            strokeLinecap="round"
            strokeLinejoin="round"
            sx={{
              animation: reducedMotion
                ? 'none'
                : `${chevronGlide} 360ms cubic-bezier(0.2, 0, 0, 1) 510ms both`,
            }}
          />
        </Box>
      </Box>

      {/* Solid Material 3 wordmark */}
      <Stack
        spacing={0.4}
        alignItems="center"
        sx={{
          animation: reducedMotion
            ? 'none'
            : `${wordmarkReveal} 380ms cubic-bezier(0.2, 0, 0, 1) 480ms both`,
        }}
      >
        <Typography
          variant="h5"
          fontWeight={800}
          color="text.primary"
          sx={{ letterSpacing: '-0.02em' }}
        >
          Maiterial Net
        </Typography>
        <Typography variant="caption" color="text.secondary" fontWeight={600}>
          maimai DX Companion
        </Typography>
      </Stack>

      {/* Seamless live NET login panel when startup auth is active */}
      {isConnecting && authProgress ? (
        <Stack
          spacing={1.4}
          alignItems="center"
          onClick={(e) => e.stopPropagation()}
          sx={{
            mt: 3.5,
            px: 2.5,
            py: 2,
            width: '100%',
            maxWidth: 340,
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerHigh,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack direction="row" spacing={0.8} alignItems="center">
            {AUTH_STEPS.map((step, idx) => {
              const reached = idx <= activeStepIdx;
              return (
                <Chip
                  key={step.id}
                  size="small"
                  label={step.label}
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    bgcolor: reached ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                    color: reached ? theme.m3.onPrimaryContainer : theme.palette.text.secondary,
                  }}
                />
              );
            })}
          </Stack>

          <Typography variant="body2" fontWeight={700} textAlign="center">
            {authProgress.message}
          </Typography>
          {authProgress.serverName && (
            <Typography variant="caption" color="text.secondary" textAlign="center">
              {authProgress.serverName}
            </Typography>
          )}

          <Button
            size="small"
            variant="outlined"
            onClick={onCancelAuth}
            sx={{ mt: 0.4, borderRadius: 999, fontWeight: 700, px: 2.2 }}
          >
            Cancel / Demo Mode
          </Button>
        </Stack>
      ) : (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ mt: 4, opacity: 0.6, fontWeight: 600 }}
        >
          Tap anywhere to skip
        </Typography>
      )}
    </Box>
  );
}
