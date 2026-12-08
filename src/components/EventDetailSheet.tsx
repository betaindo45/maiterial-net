import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  LinearProgress,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import AutoStoriesRoundedIcon from '@mui/icons-material/AutoStoriesRounded';
import type { EventMapDetail, EventMapItem } from '../types/maimai';
import { maimaiApi } from '../services/api';
import { useBackHandler } from '../native/backNavigation';
import { toSafeExternalHttpUrl } from '../utils/safeUrl';

const GAMERCH_VERSIONS = [
  '',
  'MAGiCAL',
  'CiRCLE PLUS',
  'CiRCLE',
  'PRiSM PLUS',
  'PRiSM',
  'BUDDiES PLUS',
  'BUDDiES',
  'FESTiVAL PLUS',
  'FESTiVAL',
  'UNiVERSE PLUS',
  'UNiVERSE',
  'Splash PLUS',
  'Splash',
  'でらっくす PLUS',
  'でらっくす',
];

interface EventDetailSheetProps {
  map: EventMapItem | null;
  onClose: () => void;
}

export function EventDetailSheet({ map, onClose }: EventDetailSheetProps) {
  const theme = useTheme();
  const [detail, setDetail] = useState<EventMapDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versionOverride, setVersionOverride] = useState<string>('');

  useBackHandler(Boolean(map), onClose);

  useEffect(() => {
    setVersionOverride('');
  }, [map?.id]);

  useEffect(() => {
    if (!map) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    maimaiApi
      .getEventMapDetail({
        id: map.id,
        type: map.type,
        idx: map.idx,
        detailIdx: map.detailIdx,
        name: map.name,
        currentKm: map.currentKm,
        totalKm: map.totalKm,
        completed: map.completed,
        version: versionOverride || undefined,
      })
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load event details.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [map, versionOverride]);

  if (!map) return null;

  const activeName = detail?.name || map.name;
  const activeCurrentKm = detail?.currentKm ?? map.currentKm;
  const activeTotalKm = detail?.totalKm ?? map.totalKm;
  const completed = detail ? detail.completed : map.completed;
  const remainingKm = completed
    ? 0
    : detail
      ? detail.remainingKm
      : activeTotalKm > 0
        ? Math.max(0, activeTotalKm - activeCurrentKm)
        : 0;
  const pct = completed
    ? 100
    : activeTotalKm > 0
      ? Math.min(100, (activeCurrentKm / activeTotalKm) * 100)
      : 0;
  const bannerUrl = detail?.bannerUrl || map.bannerUrl;
  const milestones = detail?.milestones || map.milestones || [];
  const unlockedCount = milestones.filter((m) => m.unlocked).length;

  return (
    <Drawer
      anchor="right"
      open={Boolean(map)}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 480 },
          bgcolor: theme.m3.surfaceContainerLow,
          borderTopLeftRadius: { xs: 0, sm: '28px' },
          borderBottomLeftRadius: { xs: 0, sm: '28px' },
          px: { xs: 2, sm: 3 },
          pt: { xs: 'calc(env(safe-area-inset-top, 0px) + 16px)', sm: 3 },
          pb: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 24px)', sm: 3 },
        },
      }}
    >
      <Stack spacing={2.5}>
        {/* Header */}
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.7 }}>
              <Chip
                size="small"
                icon={<ExploreRoundedIcon fontSize="small" />}
                label={map.type === 'Event' ? 'LIMITED EVENT AREA' : 'CHIHO AREA'}
                sx={{
                  height: 22,
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  bgcolor:
                    map.type === 'Event'
                      ? 'rgba(236, 72, 153, 0.16)'
                      : theme.m3.secondaryContainer,
                  color: map.type === 'Event' ? '#ec4899' : theme.m3.onSecondaryContainer,
                }}
              />
              {detail?.releaseVersion && (
                <Chip
                  size="small"
                  icon={<AutoStoriesRoundedIcon fontSize="small" />}
                  label={detail.releaseVersion}
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                  }}
                />
              )}
              {completed ? (
                <Chip
                  size="small"
                  icon={<CheckCircleRoundedIcon fontSize="small" />}
                  label="COMPLETE"
                  color="success"
                  sx={{ height: 22, fontWeight: 800 }}
                />
              ) : activeCurrentKm === 0 ? (
                <Chip
                  size="small"
                  label="NOT STARTED"
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    bgcolor: theme.m3.surfaceContainerHigh,
                    color: theme.m3.onSurfaceVariant,
                  }}
                />
              ) : (
                <Chip
                  size="small"
                  label="IN PROGRESS"
                  color="primary"
                  variant="outlined"
                  sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800 }}
                />
              )}
            </Stack>
            <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.25 }}>
              {activeName}
            </Typography>
            {(detail?.period || map.endsAt) && (
              <Typography variant="caption" color="text.secondary" className="mono-num" display="block" sx={{ mt: 0.4 }}>
                {detail?.period || `Until ${map.endsAt}`}
              </Typography>
            )}
          </Box>
          <IconButton onClick={onClose} aria-label="Close event details">
            <CloseRoundedIcon />
          </IconButton>
        </Stack>

        {/* Event Banner */}
        {bannerUrl && (
          <Box
            component="img"
            src={bannerUrl}
            alt={activeName}
            sx={{
              width: '100%',
              maxHeight: 160,
              objectFit: 'cover',
              borderRadius: 4,
              border: `1px solid ${theme.m3.outlineVariant}66`,
              bgcolor: theme.m3.surfaceContainerLowest,
            }}
          />
        )}

        {/* Overall Distance Progress Card */}
        <Box
          sx={{
            p: { xs: 1.75, sm: 2.2 },
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerHigh,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="flex-end" sx={{ mb: 1.2 }}>
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                DISTANCE TRAVELED
              </Typography>
              <Typography variant="h5" className="mono-num" fontWeight={800}>
                {activeCurrentKm.toLocaleString()}
                {activeTotalKm > 0 ? (
                  <Typography component="span" variant="body2" color="text.secondary" fontWeight={700}>
                    {' '}/ {activeTotalKm.toLocaleString()} km
                  </Typography>
                ) : (
                  <Typography component="span" variant="body2" color="text.secondary" fontWeight={700}>
                    {' '}km
                  </Typography>
                )}
              </Typography>
            </Box>
            <Box textAlign="right">
              <Typography variant="caption" color="text.secondary" fontWeight={700} display="block">
                REMAINING
              </Typography>
              <Typography
                variant="subtitle1"
                className="mono-num"
                fontWeight={800}
                color={completed ? 'success.main' : 'primary.main'}
              >
                {completed ? '0 km' : activeTotalKm > 0 ? `${remainingKm.toLocaleString()} km` : '—'}
              </Typography>
            </Box>
          </Stack>

          <LinearProgress
            variant="determinate"
            value={pct}
            sx={{
              height: 10,
              borderRadius: 999,
              bgcolor: theme.m3.surfaceContainerLowest,
              '& .MuiLinearProgress-bar': {
                borderRadius: 999,
                bgcolor: completed ? 'success.main' : theme.palette.primary.main,
              },
            }}
          />

          {(detail?.description || map.rewardSummary) && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              {detail?.description || map.rewardSummary}
            </Typography>
          )}
        </Box>

        {error && (
          <Alert severity="warning" sx={{ borderRadius: 3 }}>
            {error}
          </Alert>
        )}

        {/* Milestone Reward Track */}
        <Box
          sx={{
            p: { xs: 1.75, sm: 2.2 },
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerLowest,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            flexWrap="wrap"
            gap={1}
            sx={{ mb: 1.4 }}
          >
            <Box>
              <Typography variant="subtitle2" fontWeight={800}>
                Event Rewards &amp; Distance Milestones ({unlockedCount} / {milestones.length} unlocked)
              </Typography>
              {detail?.wikiEnriched && (
                <Typography variant="caption" color="text.secondary">
                  Reward list &amp; distances synced from Gamerch maimai wiki
                </Typography>
              )}
            </Box>
            <Stack direction="row" spacing={0.6} alignItems="center">
              {(() => {
                const safeWikiUrl = toSafeExternalHttpUrl(detail?.wikiUrl, ['gamerch.com']);
                return safeWikiUrl ? (
                  <Button
                    size="small"
                    href={safeWikiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    sx={{ py: 0.25, px: 1.0, fontSize: '0.72rem' }}
                  >
                    Gamerch Wiki
                  </Button>
                ) : null;
              })()}
              {(() => {
                const safeUpstreamUrl = toSafeExternalHttpUrl(detail?.upstreamUrl);
                return safeUpstreamUrl ? (
                  <Button
                    size="small"
                    href={safeUpstreamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    sx={{ py: 0.25, px: 1.0, fontSize: '0.72rem' }}
                  >
                    Official Page
                  </Button>
                ) : null;
              })()}
            </Stack>
          </Stack>

          {/* Optional Version Hint Lookup on Gamerch */}
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.6 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ whiteSpace: 'nowrap' }}>
              Release Version:
            </Typography>
            <Select
              size="small"
              displayEmpty
              value={versionOverride}
              onChange={(e) => setVersionOverride(String(e.target.value))}
              sx={{
                fontSize: '0.75rem',
                height: 30,
                minWidth: 165,
                bgcolor: theme.m3.surfaceContainerHigh,
                borderRadius: 2,
              }}
            >
              <MenuItem value="">Auto-detect (All Versions)</MenuItem>
              {GAMERCH_VERSIONS.filter(Boolean).map((v) => (
                <MenuItem key={v} value={v}>
                  {v}
                </MenuItem>
              ))}
            </Select>
          </Stack>

          {loading ? (
            <Stack spacing={1.2}>
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} variant="rounded" height={60} sx={{ borderRadius: 3 }} />
              ))}
            </Stack>
          ) : milestones.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No individual milestone blocks were listed on this area detail page. Use the Official Page button above to inspect directly on the official NET portal.
            </Typography>
          ) : (
            <Stack spacing={1.2}>
              {milestones.map((ms) => (
                <Box
                  key={ms.id}
                  sx={{
                    p: 1.5,
                    borderRadius: 3,
                    bgcolor: ms.unlocked
                      ? theme.m3.surfaceContainerLow
                      : theme.m3.surfaceContainerHigh,
                    border: ms.unlocked
                      ? `1.5px solid ${theme.palette.success.main}55`
                      : `1px solid ${theme.m3.outlineVariant}55`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.4,
                  }}
                >
                  {ms.unlocked ? (
                    <CheckCircleRoundedIcon color="success" sx={{ flexShrink: 0 }} />
                  ) : (
                    <LockOutlinedIcon sx={{ flexShrink: 0, color: theme.m3.onSurfaceVariant, opacity: 0.7 }} />
                  )}

                  {ms.imageUrl && (
                    <Box
                      component="img"
                      src={ms.imageUrl}
                      alt={ms.rewardName}
                      sx={{
                        width: ms.rewardType === 'Nameplate' || ms.rewardType === 'Frame' ? 76 : 44,
                        height: 44,
                        objectFit: 'contain',
                        borderRadius: 2,
                        flexShrink: 0,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        p: 0.3,
                      }}
                    />
                  )}

                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 0.3 }}>
                      <Chip
                        size="small"
                        label={ms.rewardType}
                        sx={{
                          height: 19,
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          bgcolor: theme.m3.secondaryContainer,
                          color: theme.m3.onSecondaryContainer,
                        }}
                      />
                      {ms.distanceKm > 0 && (
                        <Typography variant="caption" className="mono-num" fontWeight={800} color="primary.main">
                          {ms.distanceKm.toLocaleString()} km
                        </Typography>
                      )}
                    </Stack>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.25 }}>
                      {ms.rewardName}
                    </Typography>
                  </Box>

                  <Stack alignItems="flex-end" spacing={0.3} sx={{ flexShrink: 0 }}>
                    <Chip
                      size="small"
                      label={ms.unlocked ? 'Unlocked' : 'Locked'}
                      color={ms.unlocked ? 'success' : 'default'}
                      sx={{
                        height: 22,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        opacity: ms.unlocked ? 1 : 0.8,
                      }}
                    />
                    {!ms.unlocked && (ms.remainingToUnlockKm ?? Math.max(0, ms.distanceKm - activeCurrentKm)) > 0 && (
                      <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                        {(ms.remainingToUnlockKm ?? Math.max(0, ms.distanceKm - activeCurrentKm)).toLocaleString()} km left
                      </Typography>
                    )}
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </Box>
      </Stack>
    </Drawer>
  );
}
