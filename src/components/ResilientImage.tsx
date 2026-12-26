import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, type SxProps, type Theme } from '@mui/material';

const RETRY_DELAYS_MS = [600, 1500];

export function withImageRetryParam(url: string, attempt: number): string {
  if (attempt <= 0 || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_r=${attempt}`;
}

interface ResilientImageProps {
  src?: string;
  alt: string;
  loading?: 'lazy' | 'eager';
  sx?: SxProps<Theme>;
  fallback?: ReactNode;
}

/**
 * Native <img> with browser lazy loading and up to 2 short-backoff silent retries on transient errors.
 * Keeps attempt 0 on the unmodified URL so browser caching stays intact.
 */
export function ResilientImage({
  src,
  alt,
  loading = 'lazy',
  sx,
  fallback = null,
}: ResilientImageProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [src]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  const canRetry = !src.startsWith('data:') && !src.startsWith('blob:');
  const activeSrc = withImageRetryParam(src, attempt);

  const handleError = () => {
    if (canRetry && attempt < RETRY_DELAYS_MS.length) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setAttempt((n) => n + 1);
      }, delay);
      return;
    }
    setFailed(true);
  };

  return (
    <Box
      component="img"
      src={activeSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      onError={handleError}
      sx={sx}
    />
  );
}

interface ResilientAvatarProps {
  src?: string;
  alt: string;
  fallbackText: string;
  loading?: 'lazy' | 'eager';
  sx?: SxProps<Theme>;
}

/**
 * Avatar container using native lazy <img> instead of MUI Avatar's eager `new Image()` preloader.
 */
export function ResilientAvatar({
  src,
  alt,
  fallbackText,
  loading = 'lazy',
  sx,
}: ResilientAvatarProps) {
  return (
    <Box
      sx={[
        {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          flexShrink: 0,
          userSelect: 'none',
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <ResilientImage
        src={src}
        alt={alt}
        loading={loading}
        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        fallback={<span>{fallbackText}</span>}
      />
    </Box>
  );
}
