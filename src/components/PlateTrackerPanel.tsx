import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Grid2 as Grid,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import type { Difficulty, SongScore } from '../types/maimai';
import {
  buildVersionPlateSummaries,
  chartMeetsPlateGoal,
  PLATE_GOALS,
  type PlateGoal,
} from '../utils/plateTracker';
import { ChartTypeBadge, DifficultyPill, ScoreBadges, SongArtThumb } from './RatingBadge';
import { MarqueeText } from './MarqueeText';
import type { InspectableItem } from './ScoreDetailSheet';

interface PlateTrackerPanelProps {
  songs: SongScore[];
  onInspect: (item: InspectableItem) => void;
}

export function PlateTrackerPanel({ songs, onInspect }: PlateTrackerPanelProps) {
  const theme = useTheme();
  const [includeReMaster, setIncludeReMaster] = useState(false);
  const [goal, setGoal] = useState<PlateGoal>('sss');
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty>('All');
  const [showMissingOnly, setShowMissingOnly] = useState(true);

  const summaries = useMemo(
    () => buildVersionPlateSummaries(songs, includeReMaster),
    [songs, includeReMaster]
  );

  const [selectedKey, setSelectedKey] = useState<string>(() => summaries[0]?.version.key || '');

  useEffect(() => {
    if (!summaries.some((s) => s.version.key === selectedKey) && summaries[0]) {
      setSelectedKey(summaries[0].version.key);
    }
  }, [summaries, selectedKey]);

  const active = useMemo(
    () => summaries.find((s) => s.version.key === selectedKey) || summaries[0] || null,
    [summaries, selectedKey]
  );

  const goalMeta = PLATE_GOALS.find((g) => g.id === goal) || PLATE_GOALS[1];

  const checklistCharts = useMemo(() => {
    if (!active) return [];
    return active.charts
      .filter((c) => {
        if (diffFilter !== 'All' && c.difficulty !== diffFilter) return false;
        const done = chartMeetsPlateGoal(c, goal);
        return showMissingOnly ? !done : true;
      })
      .sort((a, b) => {
        const aDone = chartMeetsPlateGoal(a, goal) ? 1 : 0;
        const bDone = chartMeetsPlateGoal(b, goal) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.levelValue - a.levelValue || b.achievement - a.achievement;
      });
  }, [active, diffFilter, goal, showMissingOnly]);

  if (summaries.length === 0) {
    return (
      <Card>
        <CardContent sx={{ py: 5, textAlign: 'center' }}>
          <Typography variant="subtitle1" fontWeight={700}>
            No version metadata found in your loaded songs yet.
          </Typography>
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={2.2}>
      <Alert severity="info" sx={{ borderRadius: 4 }}>
        Progress is calculated across charts present in your loaded Music Library (unplayed charts do not appear in the NET score list until played once on a cabinet).
      </Alert>

      {/* Controls */}
      <Card>
        <CardContent sx={{ p: 2.2 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', md: 'center' }}
            justifyContent="space-between"
            flexWrap="wrap"
            useFlexGap
          >
            <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
              <WorkspacePremiumRoundedIcon color="primary" />
              <Select
                size="small"
                value={active?.version.key || ''}
                onChange={(e) => setSelectedKey(e.target.value)}
                sx={{ minWidth: 220, fontWeight: 700 }}
              >
                {summaries.map((s) => (
                  <MenuItem key={s.version.key} value={s.version.key}>
                    {s.version.platePrefix} • {s.version.label} ({s.totalCharts} charts)
                  </MenuItem>
                ))}
              </Select>

              <ToggleButtonGroup
                size="small"
                exclusive
                value={goal}
                onChange={(_, v: PlateGoal | null) => v && setGoal(v)}
              >
                {PLATE_GOALS.map((g) => (
                  <ToggleButton key={g.id} value={g.id} sx={{ fontWeight: 800, px: 1.4, textTransform: 'none' }}>
                    {active?.version.platePrefix}
                    {g.kanji} ({g.id.toUpperCase()})
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Stack>

            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <Select
                size="small"
                value={diffFilter}
                onChange={(e) => setDiffFilter(e.target.value as 'All' | Difficulty)}
                sx={{ minWidth: 130 }}
              >
                <MenuItem value="All">All Difficulties</MenuItem>
                <MenuItem value="Basic">Basic</MenuItem>
                <MenuItem value="Advanced">Advanced</MenuItem>
                <MenuItem value="Expert">Expert</MenuItem>
                <MenuItem value="Master">Master</MenuItem>
                {includeReMaster && <MenuItem value="Re:MASTER">Re:MASTER</MenuItem>}
              </Select>

              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={includeReMaster}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIncludeReMaster(next);
                      if (!next && diffFilter === 'Re:MASTER') setDiffFilter('All');
                    }}
                  />
                }
                label={<Typography variant="caption" fontWeight={700}>Include Re:M</Typography>}
              />

              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={showMissingOnly}
                    onChange={(e) => setShowMissingOnly(e.target.checked)}
                  />
                }
                label={<Typography variant="caption" fontWeight={700}>Missing only</Typography>}
              />
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* 4 Plate Goal Progress Cards */}
      {active && (
        <Grid container spacing={1.5}>
          {PLATE_GOALS.map((g) => {
            const done = active.counts[g.id];
            const total = active.totalCharts;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const isSelected = g.id === goal;
            return (
              <Grid key={g.id} size={{ xs: 6, md: 3 }}>
                <Card
                  role="button"
                  tabIndex={0}
                  onClick={() => setGoal(g.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setGoal(g.id);
                  }}
                  sx={{
                    cursor: 'pointer',
                    border: `1.5px solid ${isSelected ? g.color : `${theme.m3.outlineVariant}55`}`,
                    bgcolor: isSelected ? theme.m3.surfaceContainerHigh : undefined,
                  }}
                >
                  <CardContent sx={{ p: 1.8 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="subtitle1" fontWeight={800} sx={{ color: g.color }}>
                        {active.version.platePrefix}
                        {g.kanji}
                      </Typography>
                      <Typography variant="caption" className="mono-num" fontWeight={800}>
                        {pct}%
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {g.label} ({g.requirement})
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={pct}
                      sx={{
                        mt: 1,
                        mb: 0.7,
                        height: 7,
                        borderRadius: 99,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        '& .MuiLinearProgress-bar': { bgcolor: g.color, borderRadius: 99 },
                      }}
                    />
                    <Typography variant="caption" className="mono-num" fontWeight={700}>
                      {done} / {total} charts ({total - done} left)
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Missing / Checklist Charts */}
      {active && (
        <Card>
          <CardContent sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Typography variant="subtitle1" fontWeight={800}>
                {active.version.platePrefix}
                {goalMeta.kanji} {showMissingOnly ? 'Remaining Charts' : 'All Version Charts'} ({checklistCharts.length})
              </Typography>
              <Chip
                size="small"
                label={`${active.version.label}`}
                sx={{ fontWeight: 700 }}
              />
            </Stack>

            {checklistCharts.length === 0 ? (
              <Box sx={{ py: 4, textAlign: 'center' }}>
                <CheckCircleRoundedIcon color="success" sx={{ fontSize: 36, mb: 0.5 }} />
                <Typography variant="subtitle1" fontWeight={800}>
                  Every loaded chart in {active.version.label} meets {goalMeta.label}!
                </Typography>
              </Box>
            ) : (
              <Grid container spacing={1.2}>
                {checklistCharts.slice(0, 120).map((chart) => {
                  const done = chartMeetsPlateGoal(chart, goal);
                  return (
                    <Grid key={chart.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                      <Box
                        role="button"
                        tabIndex={0}
                        onClick={() => onInspect({ kind: 'song', data: chart })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: chart });
                        }}
                        sx={{
                          p: 1.3,
                          borderRadius: 3.5,
                          bgcolor: theme.m3.surfaceContainerLowest,
                          border: `1px solid ${done ? 'rgba(22, 163, 74, 0.4)' : `${theme.m3.outlineVariant}55`}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.2,
                          cursor: 'pointer',
                          '&:hover': { borderColor: theme.palette.primary.main },
                        }}
                      >
                        {done ? (
                          <CheckCircleRoundedIcon color="success" fontSize="small" />
                        ) : (
                          <RadioButtonUncheckedRoundedIcon color="disabled" fontSize="small" />
                        )}
                        <SongArtThumb
                          title={chart.title}
                          difficulty={chart.difficulty}
                          jacketUrl={chart.jacketUrl}
                          size={40}
                        />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <MarqueeText variant="subtitle2" fontWeight={700}>
                            {chart.title}
                          </MarqueeText>
                          <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.3 }}>
                            <DifficultyPill difficulty={chart.difficulty} level={chart.level} />
                            <ChartTypeBadge chartType={chart.chartType} />
                            <Typography variant="caption" className="mono-num" fontWeight={700}>
                              {chart.achievement.toFixed(2)}%
                            </Typography>
                          </Stack>
                        </Box>
                        <ScoreBadges rank={chart.rank} fc={chart.fc} fs={chart.fs} dxStars={0} />
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            )}
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
