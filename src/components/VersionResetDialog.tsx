import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  ButtonBase,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import UpdateRoundedIcon from '@mui/icons-material/UpdateRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import type { RatingBreakdown, SongScore } from '../types/maimai';
import type { InspectableItem } from './ScoreDetailSheet';
import { ChartTypeBadge, DifficultyPill, SongArtThumb } from './RatingBadge';
import { getRatingTier } from '../utils/rating';
import {
  computeResetRecoveryProjection,
  simulateVersionReset,
  type VersionResetChartOrigin,
} from '../utils/ratingTools';
import { useBackHandler } from '../native/backNavigation';

interface VersionResetDialogProps {
  open: boolean;
  onClose: () => void;
  rating: RatingBreakdown;
  allSongs: SongScore[];
  onInspect: (item: InspectableItem) => void;
}

type ListTab = 'promoted' | 'dropped' | 'all35';

function formatSignedRt(delta: number): string {
  if (delta > 0) return `+${delta.toLocaleString()} RT`;
  if (delta < 0) return `${delta.toLocaleString()} RT`;
  return '0 RT';
}

function CompactChartRow({
  badgeText,
  badgeColor,
  badgeBg,
  song,
  ratingValue,
  originTag,
  onInspect,
}: {
  badgeText: string;
  badgeColor: string;
  badgeBg: string;
  song: SongScore;
  ratingValue: number;
  originTag?: VersionResetChartOrigin;
  onInspect: (item: InspectableItem) => void;
}) {
  const theme = useTheme();
  return (
    <ButtonBase
      onClick={() => onInspect({ kind: 'song', data: song })}
      sx={{
        width: '100%',
        textAlign: 'left',
        display: 'flex',
        alignItems: 'center',
        gap: 1.1,
        px: 1.1,
        py: 0.85,
        borderRadius: 2,
        bgcolor: theme.m3.surfaceContainerLow,
        border: `1px solid ${theme.m3.outlineVariant}`,
        transition: 'border-color 120ms ease, background-color 120ms ease',
        '&:hover': {
          borderColor: theme.palette.primary.main,
          bgcolor: theme.m3.surfaceContainerHigh,
        },
      }}
    >
      <Box
        className="mono-num"
        sx={{
          minWidth: 34,
          px: 0.6,
          py: 0.25,
          borderRadius: 1.25,
          textAlign: 'center',
          fontSize: '0.68rem',
          fontWeight: 800,
          bgcolor: badgeBg,
          color: badgeColor,
          flexShrink: 0,
        }}
      >
        {badgeText}
      </Box>

      <SongArtThumb
        title={song.title}
        difficulty={song.difficulty}
        jacketUrl={song.jacketUrl}
        size={36}
      />

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" fontWeight={700} noWrap sx={{ lineHeight: 1.25 }}>
          {song.title}
        </Typography>
        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.25 }}>
          <DifficultyPill difficulty={song.difficulty} level={song.level} />
          <ChartTypeBadge chartType={song.chartType} />
          <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
            {song.achievement.toFixed(4)}%
          </Typography>
          {originTag === 'b15' && (
            <Chip
              size="small"
              label="B15 → B35"
              sx={{
                height: 17,
                fontSize: '0.6rem',
                fontWeight: 800,
                bgcolor: 'rgba(22, 163, 74, 0.16)',
                color: 'success.main',
                '& .MuiChip-label': { px: 0.6 },
              }}
            />
          )}
        </Stack>
      </Box>

      <Typography
        variant="subtitle2"
        className="mono-num"
        fontWeight={900}
        sx={{ flexShrink: 0, pl: 0.5 }}
      >
        {ratingValue}
      </Typography>
    </ButtonBase>
  );
}

export function VersionResetDialog({
  open,
  onClose,
  rating,
  allSongs,
  onInspect,
}: VersionResetDialogProps) {
  const theme = useTheme();
  const [listTab, setListTab] = useState<ListTab>('promoted');

  useBackHandler(open, onClose);

  const preview = useMemo(
    () => (open ? simulateVersionReset(rating, allSongs) : null),
    [open, rating, allSongs]
  );

  const defaultAvg = preview ? preview.currentNewAvg || preview.rotatedOldAvg : 0;
  const [avgNewRt, setAvgNewRt] = useState<number>(defaultAvg);

  useEffect(() => {
    if (open && preview) {
      setAvgNewRt(preview.currentNewAvg || preview.rotatedOldAvg);
      setListTab(preview.promotedFromB15.length > 0 ? 'promoted' : 'all35');
    }
  }, [open, preview?.currentTotal, preview?.rotatedOldTotal]);

  if (!open || !preview) {
    return null;
  }

  const sliderMax = Math.min(
    360,
    Math.max(340, preview.currentNewAvg + 20, preview.neededNewB15PerChart + 20)
  );
  const recovery = computeResetRecoveryProjection(preview, avgNewRt, 15);
  const projectedTier = getRatingTier(recovery.projectedTotal);

  const presets: Array<{ label: string; value: number }> = [
    { label: 'Day 1 (0)', value: 0 },
  ];
  if (preview.neededNewB15PerChart > 0 && preview.neededNewB15PerChart <= sliderMax) {
    presets.push({
      label: `Break-Even (${preview.neededNewB15PerChart})`,
      value: preview.neededNewB15PerChart,
    });
  }
  if (
    preview.currentNewAvg > 0 &&
    preview.currentNewAvg <= sliderMax &&
    preview.currentNewAvg !== preview.neededNewB15PerChart
  ) {
    presets.push({
      label: `My B15 Avg (${preview.currentNewAvg})`,
      value: preview.currentNewAvg,
    });
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6, pb: 1.25 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <UpdateRoundedIcon color="primary" />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
              Next-Version Reset Preview
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {rating.newVersionLabel
                ? `Rotates ${rating.newVersionLabel} B15 charts into Old B35`
                : 'Rotates current B15 charts into Old B35 and resets B15 to 0'}
            </Typography>
          </Box>
        </Stack>
        <IconButton
          aria-label="Close version reset preview"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ px: { xs: 1.75, sm: 2.5 }, py: 2 }}>
        <Stack spacing={1.75}>
          {/* Compact 3-cell impact summary */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 0.85,
            }}
          >
            <Box
              sx={{
                p: { xs: 1, sm: 1.35 },
                borderRadius: 2.5,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}`,
              }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ fontSize: '0.66rem', display: 'block' }}>
                DAY 1 RESET
              </Typography>
              <Typography variant="subtitle1" className="mono-num" fontWeight={900} sx={{ lineHeight: 1.2, mt: 0.2 }}>
                {preview.immediateTotal.toLocaleString()}
              </Typography>
              <Typography
                variant="caption"
                className="mono-num"
                fontWeight={800}
                sx={{
                  fontSize: '0.68rem',
                  color: preview.immediateDelta < 0 ? 'error.main' : 'success.main',
                }}
              >
                {formatSignedRt(preview.immediateDelta)}
              </Typography>
            </Box>

            <Box
              sx={{
                p: { xs: 1, sm: 1.35 },
                borderRadius: 2.5,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}`,
              }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ fontSize: '0.66rem', display: 'block' }}>
                NEW OLD B35
              </Typography>
              <Typography variant="subtitle1" className="mono-num" fontWeight={900} sx={{ lineHeight: 1.2, mt: 0.2 }}>
                {preview.rotatedOldTotal.toLocaleString()}
              </Typography>
              <Typography
                variant="caption"
                className="mono-num"
                fontWeight={800}
                sx={{
                  fontSize: '0.68rem',
                  color: preview.b35Delta >= 0 ? 'success.main' : 'error.main',
                }}
              >
                {formatSignedRt(preview.b35Delta)}
              </Typography>
            </Box>

            <Box
              sx={{
                p: { xs: 1, sm: 1.35 },
                borderRadius: 2.5,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}`,
              }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ fontSize: '0.66rem', display: 'block' }}>
                BREAK-EVEN B15
              </Typography>
              <Typography variant="subtitle1" className="mono-num" fontWeight={900} sx={{ lineHeight: 1.2, mt: 0.2 }}>
                {preview.neededNewB15PerChart}
                <Box component="span" sx={{ fontSize: '0.68rem', fontWeight: 700, color: 'text.secondary' }}>
                  /ch
                </Box>
              </Typography>
              <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                Floor {preview.rotatedOldFloor}
              </Typography>
            </Box>
          </Box>

          {/* Interactive New B15 Recovery Projection */}
          <Box
            sx={{
              p: { xs: 1.35, sm: 1.75 },
              borderRadius: 2.5,
              bgcolor: theme.m3.surfaceContainerHigh,
              border: `1px solid ${theme.m3.outlineVariant}`,
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              spacing={1}
              flexWrap="wrap"
              useFlexGap
            >
              <Box>
                <Typography variant="subtitle2" fontWeight={800} sx={{ lineHeight: 1.2 }}>
                  Projected B15 Recovery
                </Typography>
                <Typography variant="caption" color="text.secondary" className="mono-num">
                  15 new charts at avg {recovery.avgNewChartRating} RT (+{recovery.projectedNewTotal.toLocaleString()} RT)
                </Typography>
              </Box>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box
                  className="mono-num"
                  sx={{
                    px: 1.15,
                    py: 0.35,
                    borderRadius: 999,
                    background: projectedTier.gradient,
                    color: projectedTier.textColor,
                    border: `1px solid ${projectedTier.border}`,
                    fontWeight: 900,
                    fontSize: '0.88rem',
                    lineHeight: 1.2,
                  }}
                >
                  {recovery.projectedTotal.toLocaleString()}
                </Box>
                <Chip
                  size="small"
                  className="mono-num"
                  label={formatSignedRt(recovery.deltaFromCurrent)}
                  sx={{
                    height: 24,
                    fontWeight: 800,
                    fontSize: '0.72rem',
                    bgcolor:
                      recovery.deltaFromCurrent >= 0
                        ? 'rgba(22, 163, 74, 0.16)'
                        : 'rgba(239, 68, 68, 0.16)',
                    color: recovery.deltaFromCurrent >= 0 ? 'success.main' : 'error.main',
                  }}
                />
              </Stack>
            </Stack>

            <Slider
              size="small"
              min={0}
              max={sliderMax}
              step={1}
              value={Math.min(sliderMax, avgNewRt)}
              onChange={(_, val) => setAvgNewRt(Array.isArray(val) ? val[0] : val)}
              aria-label="Projected average rating per new B15 chart"
              sx={{ mt: 1, mb: 0.5 }}
            />

            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              {presets.map((preset) => {
                const active = avgNewRt === preset.value;
                return (
                  <Chip
                    key={preset.label}
                    size="small"
                    clickable
                    label={preset.label}
                    onClick={() => setAvgNewRt(preset.value)}
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.72rem',
                      borderRadius: 999,
                      bgcolor: active ? theme.palette.primary.main : theme.m3.surfaceContainerLow,
                      color: active ? '#fff' : theme.m3.onSurfaceVariant,
                      border: `1px solid ${active ? theme.palette.primary.main : theme.m3.outlineVariant}`,
                    }}
                  />
                );
              })}
            </Stack>
          </Box>

          {/* Compact single-view list switcher */}
          <ToggleButtonGroup
            size="small"
            exclusive
            fullWidth
            value={listTab}
            onChange={(_, val) => {
              if (val) setListTab(val);
            }}
            aria-label="Switch version reset chart list"
            sx={{
              '& .MuiToggleButton-root': {
                py: 0.6,
                px: { xs: 0.5, sm: 1 },
                fontSize: { xs: '0.7rem', sm: '0.75rem' },
                fontWeight: 700,
                textTransform: 'none',
                whiteSpace: 'nowrap',
              },
            }}
          >
            <ToggleButton value="promoted">
              <ArrowUpwardRoundedIcon
                sx={{ display: { xs: 'none', sm: 'inline-flex' }, fontSize: 15, mr: 0.4, color: 'success.main' }}
              />
              Promoted ({preview.promotedFromB15.length})
            </ToggleButton>
            <ToggleButton value="dropped">
              <ArrowDownwardRoundedIcon
                sx={{ display: { xs: 'none', sm: 'inline-flex' }, fontSize: 15, mr: 0.4, color: 'error.main' }}
              />
              Dropped ({preview.droppedFromB35.length})
            </ToggleButton>
            <ToggleButton value="all35">
              New B35 ({preview.rotatedOldSongs.length})
            </ToggleButton>
          </ToggleButtonGroup>

          {/* Active chart list */}
          {listTab === 'promoted' && (
            <Stack spacing={0.85}>
              {preview.promotedFromB15.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                  None of your current B15 charts outrank your Old B35 floor ({preview.currentOldFloor} RT).
                </Typography>
              ) : (
                <>
                  {preview.leftOutFromB15Count > 0 && (
                    <Typography variant="caption" color="text.secondary">
                      {preview.promotedFromB15.length} of {rating.newSongs.length} current B15 charts enter Old B35 ({preview.leftOutFromB15Count} miss the {preview.rotatedOldFloor} RT floor).
                    </Typography>
                  )}
                  {preview.promotedFromB15.map((entry) => (
                    <CompactChartRow
                      key={entry.song.id}
                      badgeText={`#${entry.rank}`}
                      badgeBg="rgba(22, 163, 74, 0.16)"
                      badgeColor={theme.palette.success.main}
                      song={entry.song}
                      ratingValue={entry.rating}
                      onInspect={onInspect}
                    />
                  ))}
                </>
              )}
            </Stack>
          )}

          {listTab === 'dropped' && (
            <Stack spacing={0.85}>
              {preview.droppedFromB35.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                  No current Old B35 charts are pushed out after rotation.
                </Typography>
              ) : (
                preview.droppedFromB35.map((entry) => (
                  <CompactChartRow
                    key={entry.song.id}
                    badgeText={`#${entry.previousRank}`}
                    badgeBg="rgba(239, 68, 68, 0.16)"
                    badgeColor={theme.palette.error.main}
                    song={entry.song}
                    ratingValue={entry.rating}
                    onInspect={onInspect}
                  />
                ))
              )}
            </Stack>
          )}

          {listTab === 'all35' && (
            <Stack spacing={0.85}>
              {preview.rotatedOldSongs.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                  No rated charts loaded yet.
                </Typography>
              ) : (
                preview.rotatedOldSongs.map((entry) => (
                  <CompactChartRow
                    key={entry.song.id}
                    badgeText={`#${entry.rank}`}
                    badgeBg={
                      entry.origin === 'b15'
                        ? 'rgba(22, 163, 74, 0.16)'
                        : theme.m3.surfaceContainerHigh
                    }
                    badgeColor={
                      entry.origin === 'b15'
                        ? theme.palette.success.main
                        : theme.m3.onSurfaceVariant
                    }
                    song={entry.song}
                    ratingValue={entry.rating}
                    originTag={entry.origin}
                    onInspect={onInspect}
                  />
                ))
              )}
            </Stack>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
