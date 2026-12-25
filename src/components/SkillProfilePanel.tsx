import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import type { SongScore } from '../types/maimai';
import { buildSkillProfile } from '../utils/skillProfile';

interface SkillProfilePanelProps {
  songs: SongScore[];
}

export function SkillProfilePanel({ songs }: SkillProfilePanelProps) {
  const theme = useTheme();
  const [groupBy, setGroupBy] = useState<'level' | 'constant'>('level');
  const [includeLow, setIncludeLow] = useState(false);

  const profile = useMemo(
    () => buildSkillProfile(songs, { includeLowLevels: includeLow }),
    [songs, includeLow]
  );

  const rows = groupBy === 'level' ? profile.levelRows : profile.constantRows;

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <BarChartRoundedIcon color="primary" />
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  Level Mastery &amp; Skill Profile
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Accuracy and clear-rate breakdown across {profile.totalPlayed.toLocaleString()} played charts
                </Typography>
              </Box>
            </Stack>

            <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Switch
                    size="small"
                    checked={includeLow}
                    onChange={(_, checked) => setIncludeLow(checked)}
                    inputProps={{ 'aria-label': 'Include levels under 11' }}
                  />
                }
                label={
                  <Typography variant="caption" fontWeight={700}>
                    Lv &lt; 11
                  </Typography>
                }
              />

              <ToggleButtonGroup
                size="small"
                exclusive
                value={groupBy}
                onChange={(_, v: 'level' | 'constant' | null) => v && setGroupBy(v)}
                aria-label="Skill profile grouping"
              >
                <ToggleButton value="level" sx={{ textTransform: 'none', fontWeight: 700, px: 1.4 }}>
                  By Level
                </ToggleButton>
                <ToggleButton value="constant" sx={{ textTransform: 'none', fontWeight: 700, px: 1.4 }}>
                  By Constant
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* Style & BPM Summary */}
      {(profile.chartTypeRows.length > 0 || profile.bpmBands.length > 0) && (
        <Grid container spacing={2}>
          {profile.chartTypeRows.length > 0 && (
            <Grid size={{ xs: 12, md: 5 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.2 }}>
                  <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1.4 }}>
                    DX vs Standard Accuracy
                  </Typography>
                  <Stack spacing={1.2}>
                    {profile.chartTypeRows.map((row) => (
                      <Box
                        key={row.label}
                        sx={{
                          p: 1.3,
                          borderRadius: 3,
                          bgcolor: theme.m3.surfaceContainerLow,
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                          <Typography variant="body2" fontWeight={700}>
                            {row.label} ({row.count})
                          </Typography>
                          <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                            {row.avgAchievement.toFixed(4)}%
                          </Typography>
                        </Stack>
                        <Typography variant="caption" color="text.secondary" className="mono-num">
                          SSS+ rate: {row.sssPlusRate.toFixed(1)}%
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          )}

          {profile.bpmBands.length > 0 && (
            <Grid size={{ xs: 12, md: 7 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.2 }}>
                  <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 1.4 }}>
                    <SpeedRoundedIcon fontSize="small" color="primary" />
                    <Typography variant="subtitle2" fontWeight={800}>
                      Accuracy by BPM Band
                    </Typography>
                  </Stack>
                  <Grid container spacing={1}>
                    {profile.bpmBands.map((band) => (
                      <Grid key={band.label} size={{ xs: 6 }}>
                        <Box
                          sx={{
                            p: 1.2,
                            borderRadius: 3,
                            bgcolor: theme.m3.surfaceContainerLow,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" noWrap>
                            {band.label}
                          </Typography>
                          <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                            {band.avgAchievement.toFixed(3)}%
                          </Typography>
                          <Typography variant="caption" color="text.secondary" className="mono-num">
                            {band.count} charts • {band.sssPlusRate.toFixed(0)}% SSS+
                          </Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </CardContent>
              </Card>
            </Grid>
          )}
        </Grid>
      )}

      {/* Mastery Rows */}
      {rows.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 4 }}>
          No played charts found in this level range yet. Toggle &ldquo;Lv &lt; 11&rdquo; to see lower levels.
        </Alert>
      ) : (
        <Card>
          <CardContent sx={{ p: { xs: 1.5, sm: 2.2 } }}>
            <Stack spacing={1.4}>
              {rows.map((row) => (
                <Box
                  key={row.key}
                  sx={{
                    p: 1.5,
                    borderRadius: 3.5,
                    bgcolor: theme.m3.surfaceContainerLow,
                    border: `1px solid ${theme.m3.outlineVariant}44`,
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    spacing={1}
                    flexWrap="wrap"
                    useFlexGap
                    sx={{ mb: 0.9 }}
                  >
                    <Stack direction="row" spacing={0.8} alignItems="center">
                      <Chip
                        size="small"
                        label={row.label}
                        className="mono-num"
                        sx={{
                          fontWeight: 800,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                        }}
                      />
                      <Typography variant="caption" color="text.secondary" className="mono-num" fontWeight={700}>
                        {row.count} played
                      </Typography>
                      <Typography variant="caption" color="text.secondary" className="mono-num">
                        • Avg {row.avgRating} RT
                      </Typography>
                    </Stack>

                    <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                      Avg {row.avgAchievement.toFixed(4)}%
                    </Typography>
                  </Stack>

                  {/* SSS+ vs SSS dual-tone bar */}
                  <Box sx={{ position: 'relative', mb: 0.9 }}>
                    <LinearProgress
                      variant="determinate"
                      value={Math.min(100, row.sssRate)}
                      sx={{
                        height: 8,
                        borderRadius: 999,
                        bgcolor: theme.m3.surfaceContainerHighest,
                        '& .MuiLinearProgress-bar': { bgcolor: '#f59e0b', borderRadius: 999 },
                      }}
                    />
                    {row.sssPlusRate > 0 && (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          height: 8,
                          width: `${Math.min(100, row.sssPlusRate)}%`,
                          borderRadius: 999,
                          background: 'linear-gradient(90deg, #ec4899, #6366f1)',
                        }}
                      />
                    )}
                  </Box>

                  <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      label={`SSS+ ${row.sssPlusCount} (${row.sssPlusRate.toFixed(0)}%)`}
                      className="mono-num"
                      sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                    <Chip
                      size="small"
                      label={`SSS ${row.sssCount} (${row.sssRate.toFixed(0)}%)`}
                      className="mono-num"
                      sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                    <Chip
                      size="small"
                      label={`FC ${row.fcCount}`}
                      className="mono-num"
                      sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                    <Chip
                      size="small"
                      label={`AP ${row.apCount}`}
                      className="mono-num"
                      sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                  </Stack>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
