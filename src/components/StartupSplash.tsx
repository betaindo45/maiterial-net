import { useEffect, useState } from 'react';
import { Box, Button, Chip, Stack, Typography, keyframes, useTheme } from '@mui/material';
import type { AuthProgressPhase, AuthProgressState } from '../services/authProgress';

export const STARTUP_ANIM_STORAGE_KEY = 'mdxm_startup_anim';

export function isStartupAnimationEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(STARTUP_ANIM_STORAGE_KEY) !== '0';
}

const spinRing = keyframes`
  0% { transform: rotate(-90deg) scale(0.84); opacity: 0; }
  22% { opacity: 1; }
  100% { transform: rotate(270deg) scale(1); opacity: 1; }
`;

const spinContinuous = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const sweepGlow = keyframes`
  0% { transform: rotate(0deg) scale(0.92); opacity: 0.25; }
  50% { transform: rotate(180deg) scale(1.06); opacity: 0.78; }
  100% { transform: rotate(360deg) scale(0.92); opacity: 0.25; }
`;

const mascotPop = keyframes`
  0% { transform: scale(0.62); opacity: 0; }
  55% { transform: scale(1.07); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
`;

const titleReveal = keyframes`
  0% { transform: translateY(14px); opacity: 0; letter-spacing: 0.16em; }
  100% { transform: translateY(0); opacity: 1; letter-spacing: 0.02em; }
`;

const pulseRipple = keyframes`
  0% { transform: scale(0.88); opacity: 0.55; }
  100% { transform: scale(1.42); opacity: 0; }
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
    const duration = reducedMotion ? 450 : 1750;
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
    }, reducedMotion ? 120 : 280);
    return () => window.clearTimeout(fadeTimer);
  }, [visible, introDone, isConnecting, onIntroComplete, reducedMotion]);

  if (!visible) return null;

  const primary = theme.palette.primary.main;
  const secondary = theme.palette.secondary.main;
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
        backgroundImage:
          theme.palette.mode === 'dark'
            ? `radial-gradient(circle at 50% 42%, ${primary}28 0%, transparent 58%)`
            : `radial-gradient(circle at 50% 42%, ${primary}22 0%, transparent 60%)`,
        opacity: exiting ? 0 : 1,
        transform: exiting ? 'scale(1.03)' : 'scale(1)',
        transition: 'opacity 260ms ease, transform 260ms ease',
        cursor: isConnecting ? 'default' : 'pointer',
        userSelect: 'none',
      }}
    >
      {/* Arcade Ring Emblem */}
      <Box
        sx={{
          position: 'relative',
          width: 176,
          height: 176,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          mb: 3,
        }}
      >
        {/* Expanding tonal ripple */}
        {!reducedMotion && (
          <Box
            sx={{
              position: 'absolute',
              inset: 10,
              borderRadius: '50%',
              border: `2px solid ${primary}`,
              animation: `${pulseRipple} 1.6s cubic-bezier(0.2, 0.8, 0.2, 1) infinite`,
            }}
          />
        )}

        {/* Sweep glow arc */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: `conic-gradient(from 0deg, transparent 0deg, ${primary}aa 75deg, ${secondary}cc 125deg, transparent 175deg)`,
            filter: 'blur(8px)',
            animation: reducedMotion
              ? 'none'
              : `${sweepGlow} ${isConnecting ? '1.8s' : '1.5s'} linear infinite`,
          }}
        />

        {/* Crisp outer arcade ring with 8 radial button markers */}
        <Box
          component="svg"
          viewBox="0 0 180 180"
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            animation: reducedMotion
              ? 'none'
              : isConnecting
                ? `${spinContinuous} 3.2s linear infinite`
                : `${spinRing} 1.35s cubic-bezier(0.22, 1, 0.36, 1) forwards`,
          }}
        >
          <circle
            cx="90"
            cy="90"
            r="78"
            fill="none"
            stroke={`${primary}40`}
            strokeWidth="3"
          />
          <circle
            cx="90"
            cy="90"
            r="78"
            fill="none"
            stroke={primary}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="130 360"
          />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            const cx = 90 + Math.cos(rad) * 78;
            const cy = 90 + Math.sin(rad) * 78;
            return (
              <circle
                key={deg}
                cx={cx}
                cy={cy}
                r="4.2"
                fill={deg % 90 === 0 ? primary : secondary}
              />
            );
          })}
        </Box>

        {/* Center mascot disc */}
        <Box
          sx={{
            position: 'relative',
            width: 112,
            height: 112,
            borderRadius: '50%',
            bgcolor: theme.m3.surfaceContainerHigh,
            border: `2.5px solid ${primary}66`,
            boxShadow: `0 12px 32px ${primary}33`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            animation: reducedMotion
              ? 'none'
              : `${mascotPop} 0.65s cubic-bezier(0.22, 1, 0.36, 1) both`,
          }}
        >
          <Box
            component="img"
            src="/derakuma.png"
            alt="Maiterial Net"
            sx={{ width: 84, height: 84, objectFit: 'contain' }}
          />
        </Box>
      </Box>

      {/* Brand title reveal */}
      <Typography
        variant="h4"
        fontWeight={900}
        sx={{
          textAlign: 'center',
          background: `linear-gradient(120deg, ${primary} 0%, ${secondary} 100%)`,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          animation: reducedMotion
            ? 'none'
            : `${titleReveal} 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.25s both`,
        }}
      >
        Maiterial Net
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ mt: 0.4, fontWeight: 600, letterSpacing: '0.06em' }}
      >
        MATERIAL YOU SCORE COMPANION
      </Typography>

      {/* Seamless transition into live NET login scene when startup auth is active */}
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
          sx={{ mt: 4, opacity: 0.65, fontWeight: 600 }}
        >
          Tap anywhere to skip
        </Typography>
      )}
    </Box>
  );
}
