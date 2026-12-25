import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import FlagRoundedIcon from '@mui/icons-material/FlagRounded';
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import type { RatingBreakdown } from '../types/maimai';
import type { InspectableItem } from './ScoreDetailSheet';
import { DifficultyPill, SongArtThumb } from './RatingBadge';
import { MarqueeText } from './MarqueeText';
import {
  buildGoalRatingPlan,
  getDefaultGoalRating,
  RATING_GOAL_PRESETS,
  type GoalUpgradeSlot,
} from '../utils/goalPlanner';
import { useGrindQueue } from '../utils/grindQueue';

interface GoalRatingPlannerCardProps {
  rating: RatingBreakdown;
  onInspect: (item: InspectableItem) => void;
}

export function GoalRatingPlannerCard({ rating, onInspect }: GoalRatingPlannerCardProps) {
  const theme = useTheme();
  const [goalRating, setGoalRating] = useState<number>(() =>
    getDefaultGoalRating(rating.totalRating)
  );
  const grindQueue = useGrindQueue();

  const plan = useMemo(
    () => buildGoalRatingPlan(rating, goalRating),
    [rating, goalRating]
  );

  const pctComplete =
    plan.goalRating > 0 ? Math.min(100, (plan.currentRating / plan.goalRating) * 100) : 100;

  const renderSlotList = (title: string, slots: GoalUpgradeSlot[], poolNeeded: number) => (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ p: 2.2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography variant="subtitle1" fontWeight={800}>
            {title}
          </Typography>
          <Chip
            size="small"
            className="mono-num"
            label={poolNeeded > 0 ? `+${poolNeeded} RT target` : 'On target ✓'}
            sx={{
              fontWeight: 800,
              bgcolor:
                poolNeeded > 0 ? theme.m3.primaryContainer : 'rgba(22, 163, 74, 0.16)',
              color:
                poolNeeded > 0 ? theme.m3.onPrimaryContainer : 'success.main',
            }}
          />
        </Stack>

        {slots.length === 0 ? (
          <Alert severity="success" sx={{ borderRadius: 3 }}>
            Every chart in this pool is already at or above {plan.requiredPerChartAvg} RT.
          </Alert>
        ) : (
          <Stack spacing={1.1}>
            {slots.map((slot) => {
              const pinned = grindQueue.isPinned(slot.song);
              return (
                <Box
                  key={`${slot.pool}-${slot.song.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => onInspect({ kind: 'song', data: slot.song })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ')
                      onInspect({ kind: 'song', data: slot.song });
                  }}
                  sx={{
                    p: 1.2,
                    borderRadius: 3.5,
                    bgcolor: theme.m3.surfaceContainerLow,
                    border: `1px solid ${theme.m3.outlineVariant}55`,
                    cursor: 'pointer',
                    '&:hover': { borderColor: theme.palette.primary.main },
                  }}
                >
                  <Stack direction="row" spacing={1.2} alignItems="center">
                    <SongArtThumb
                      title={slot.song.title}
                      difficulty={slot.song.difficulty}
                      jacketUrl={slot.song.jacketUrl}
                      size={40}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <MarqueeText variant="subtitle2" fontWeight={800}>
                        #{slot.slotNumber} {slot.song.title}
                      </MarqueeText>
                      <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.3 }}>
                        <DifficultyPill difficulty={slot.song.difficulty} level={slot.song.level} />
                        <Typography variant="caption" className="mono-num" color="text.secondary">
                          {slot.song.achievement.toFixed(2)}% • {slot.song.rating} RT
                        </Typography>
                      </Stack>
                    </Box>
                    <Stack direction="row" spacing={0.4} alignItems="center" sx={{ flexShrink: 0 }}>
                      <Chip
                        size="small"
                        className="mono-num"
                        label={`-${slot.deficitFromTargetAvg} RT`}
                        sx={{
                          height: 22,
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          bgcolor: 'rgba(244, 63, 94, 0.14)',
                          color: '#f43f5e',
                        }}
                      />
                      <Tooltip title={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}>
                        <IconButton
                          size="small"
                          aria-label={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}
                          onClick={(e) => {
                            e.stopPropagation();
                            grindQueue.toggle(slot.song);
                          }}
                          sx={{
                            minWidth: 32,
                            minHeight: 32,
                            p: 0.75,
                            color: pinned ? 'warning.main' : 'text.disabled',
                          }}
                        >
                          {pinned ? (
                            <BookmarkRoundedIcon sx={{ fontSize: 18 }} />
                          ) : (
                            <BookmarkBorderRoundedIcon sx={{ fontSize: 18 }} />
                          )}
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </CardContent>
    </Card>
  );

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 2.8 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <FlagRoundedIcon color="primary" />
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  Road to Goal Rating Planner
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Pick a rating target to see required B15/B35 averages and which B50 slots to upgrade first
                </Typography>
              </Box>
            </Stack>

            <TextField
              size="small"
              type="number"
              label="Custom Goal RT"
              value={goalRating}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 1000 && n <= 18000) setGoalRating(n);
              }}
              slotProps={{ htmlInput: { min: 1000, max: 18000, step: 100 } }}
              sx={{ width: { xs: '100%', sm: 160 } }}
            />
          </Stack>

          {/* Preset Goal Chips */}
          <Stack direction="row" spacing={0.7} flexWrap="wrap" useFlexGap sx={{ mb: 2.2 }}>
            {RATING_GOAL_PRESETS.map((preset) => {
              const active = goalRating === preset.rating;
              return (
                <Chip
                  key={preset.rating}
                  size="small"
                  clickable
                  label={preset.label}
                  onClick={() => setGoalRating(preset.rating)}
                  sx={{
                    minHeight: 28,
                    borderRadius: 999,
                    fontWeight: 700,
                    bgcolor: active ? theme.palette.primary.main : theme.m3.surfaceContainerHigh,
                    color: active ? '#fff' : theme.m3.onSurfaceVariant,
                  }}
                />
              );
            })}
          </Stack>

          {/* Progress Bar */}
          <Box sx={{ mb: 2.2 }}>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.6 }}>
              <Typography variant="body2" fontWeight={800} className="mono-num">
                {plan.currentRating.toLocaleString()} / {plan.goalRating.toLocaleString()} RT
              </Typography>
              <Typography
                variant="body2"
                fontWeight={800}
                className="mono-num"
                color={plan.neededTotal === 0 ? 'success.main' : 'primary.main'}
              >
                {plan.neededTotal === 0
                  ? 'Goal Reached!'
                  : `+${plan.neededTotal.toLocaleString()} RT needed`}
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={pctComplete}
              sx={{
                height: 10,
                borderRadius: 999,
                bgcolor: theme.m3.surfaceContainerHigh,
              }}
            />
          </Box>

          {/* Target Metrics */}
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 6, md: 3 }}>
              <Box sx={{ p: 1.4, borderRadius: 3.5, bgcolor: theme.m3.surfaceContainerLow }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  AVG PER B50 CHART
                </Typography>
                <Typography variant="h6" className="mono-num" fontWeight={800}>
                  {plan.requiredPerChartAvg} RT
                </Typography>
              </Box>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Box sx={{ p: 1.4, borderRadius: 3.5, bgcolor: theme.m3.surfaceContainerLow }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  NEW B15 TARGET
                </Typography>
                <Typography variant="h6" className="mono-num" fontWeight={800}>
                  {plan.newTargetTotal.toLocaleString()}
                </Typography>
                <Typography variant="caption" color="text.secondary" className="mono-num">
                  {plan.newNeeded > 0 ? `+${plan.newNeeded} needed` : 'Done'}
                </Typography>
              </Box>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Box sx={{ p: 1.4, borderRadius: 3.5, bgcolor: theme.m3.surfaceContainerLow }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  OLD B35 TARGET
                </Typography>
                <Typography variant="h6" className="mono-num" fontWeight={800}>
                  {plan.oldTargetTotal.toLocaleString()}
                </Typography>
                <Typography variant="caption" color="text.secondary" className="mono-num">
                  {plan.oldNeeded > 0 ? `+${plan.oldNeeded} needed` : 'Done'}
                </Typography>
              </Box>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Box sx={{ p: 1.4, borderRadius: 3.5, bgcolor: theme.m3.surfaceContainerLow }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  BENCHMARK CHARTS
                </Typography>
                {plan.benchmarks.length > 0 ? (
                  <Stack spacing={0.25} sx={{ mt: 0.3 }}>
                    {plan.benchmarks.map((b) => (
                      <Typography key={b.rank} variant="caption" className="mono-num" fontWeight={700}>
                        CC {b.minConstant.toFixed(1)} {b.rank} = {b.ratingYield}
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="caption" color="text.secondary">
                    Exceeds max 15.0 SSS+
                  </Typography>
                )}
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Weakest Slots to Upgrade First */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderSlotList('Weakest New B15 Slots', plan.weakestNewSlots, plan.newNeeded)}
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderSlotList('Weakest Old B35 Slots', plan.weakestOldSlots, plan.oldNeeded)}
        </Grid>
      </Grid>
    </Stack>
  );
}
