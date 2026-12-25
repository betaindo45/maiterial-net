import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Typography, type TypographyProps } from '@mui/material';
import { keyframes } from '@mui/system';

const marqueeScroll = keyframes`
  0%, 14% {
    transform: translate3d(0, 0, 0);
  }
  100% {
    transform: translate3d(var(--marquee-shift, 0px), 0, 0);
  }
`;

export interface MarqueeTextProps extends Omit<TypographyProps, 'noWrap'> {
  /** Horizontal scroll speed in pixels per second when text overflows. */
  speedPxPerSec?: number;
  /** Gap in pixels between the end of the text and its seamless wraparound copy. */
  gapPx?: number;
}

/**
 * Single-line text that behaves like normal Typography when it fits, and smoothly
 * loops horizontally when it overflows its container (respecting prefers-reduced-motion
 * and pausing when offscreen or hovered).
 */
export function MarqueeText({
  children,
  speedPxPerSec = 28,
  gapPx = 36,
  sx,
  component = 'div',
  ...rest
}: MarqueeTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [overflowState, setOverflowState] = useState<{
    overflowing: boolean;
    shiftPx: number;
  }>({ overflowing: false, shiftPx: 0 });
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reducedMotion]);

  const measure = useCallback(() => {
    if (reducedMotion) return;
    const container = containerRef.current;
    const textEl = measureRef.current;
    if (!container || !textEl) return;
    const containerW = container.clientWidth;
    const textW = Math.ceil(textEl.getBoundingClientRect().width);
    if (containerW <= 0 || textW <= 0) return;
    const isOverflowing = textW > containerW + 2;
    const nextShift = isOverflowing ? textW + gapPx : 0;
    setOverflowState((prev) =>
      prev.overflowing === isOverflowing && Math.abs(prev.shiftPx - nextShift) <= 1
        ? prev
        : { overflowing: isOverflowing, shiftPx: nextShift }
    );
  }, [gapPx, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    measure();
    const container = containerRef.current;
    const textEl = measureRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    if (textEl) ro.observe(textEl);
    return () => ro.disconnect();
  }, [measure, children, reducedMotion]);

  if (reducedMotion) {
    return (
      <Typography
        component={component}
        noWrap
        data-marquee="reduced"
        {...rest}
        sx={[
          { display: 'block', minWidth: 0, maxWidth: '100%' },
          ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
        ]}
      >
        {children}
      </Typography>
    );
  }

  const shouldAnimate = overflowState.overflowing && !reducedMotion && inView;
  // 86% of the cycle is active travel after the 14% initial readability hold
  const durationSec = shouldAnimate
    ? Math.max(4.5, overflowState.shiftPx / Math.max(10, speedPxPerSec) / 0.86)
    : 0;

  return (
    <Typography
      ref={containerRef}
      component={component}
      data-marquee={shouldAnimate ? 'active' : 'idle'}
      {...rest}
      sx={[
        {
          display: 'block',
          minWidth: 0,
          maxWidth: '100%',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: shouldAnimate ? 'clip' : 'ellipsis',
          ...(shouldAnimate
            ? {
                maskImage:
                  'linear-gradient(to right, black 0%, black calc(100% - 16px), transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, black 0%, black calc(100% - 16px), transparent 100%)',
                '&:hover .mdxm-marquee-track': {
                  animationPlayState: 'paused',
                },
              }
            : {}),
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Box
        component="span"
        className="mdxm-marquee-track"
        style={
          shouldAnimate
            ? ({
                '--marquee-shift': `-${overflowState.shiftPx}px`,
                animationDuration: `${durationSec.toFixed(2)}s`,
              } as React.CSSProperties)
            : undefined
        }
        sx={{
          display: shouldAnimate ? 'inline-flex' : 'inline',
          alignItems: 'baseline',
          gap: shouldAnimate ? `${gapPx}px` : 0,
          whiteSpace: 'nowrap',
          willChange: shouldAnimate ? 'transform' : 'auto',
          ...(shouldAnimate
            ? {
                animationName: `${marqueeScroll}`,
                animationTimingFunction: 'linear',
                animationIterationCount: 'infinite',
                '@media (prefers-reduced-motion: reduce)': {
                  animation: 'none',
                  transform: 'none',
                },
              }
            : {}),
        }}
      >
        <Box component="span" ref={measureRef} sx={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
          {children}
        </Box>
        {shouldAnimate && (
          <Box
            component="span"
            aria-hidden="true"
            sx={{ display: 'inline-block', whiteSpace: 'nowrap' }}
          >
            {children}
          </Box>
        )}
      </Box>
    </Typography>
  );
}
