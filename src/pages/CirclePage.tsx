import { Fragment, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
  useTheme,
} from '@mui/material';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import LeaderboardRoundedIcon from '@mui/icons-material/LeaderboardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import HowToVoteRoundedIcon from '@mui/icons-material/HowToVoteRounded';
import type { CircleData } from '../types/maimai';
import { CIRCLE_SUBTAB_PATH, getUpstreamUrl, type CircleSubTab } from '../router/maimaiRoutes';
import { RatingPlate } from '../components/RatingBadge';

interface CirclePageProps {
  circle: CircleData;
  activeTab: CircleSubTab;
  onChangeTab: (tab: CircleSubTab) => void;
  onVoteFesta: (teamId: string) => Promise<void>;
}

export function CirclePage({
  circle,
  activeTab,
  onChangeTab,
  onVoteFesta,
}: CirclePageProps) {
  const theme = useTheme();
  const [votingId, setVotingId] = useState<string | null>(null);
  const [festaView, setFestaView] = useState<'standings' | 'ranking' | 'history'>('standings');
  const currentPath = CIRCLE_SUBTAB_PATH[activeTab];
  const challengePct =
    circle.challengeGoal > 0
      ? Math.min(100, (circle.challengeProgress / circle.challengeGoal) * 100)
      : 0;

  const handleVote = async (teamId: string) => {
    setVotingId(teamId);
    try {
      await onVoteFesta(teamId);
    } finally {
      setVotingId(null);
    }
  };

  const topRankings = circle.festa.topRankings || [];

  return (
    <Stack spacing={3}>
      {/* Circle Hero Card */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.6 }}>
                <Chip
                  size="small"
                  label={circle.circleClass}
                  sx={{
                    fontWeight: 800,
                    background: 'linear-gradient(120deg, #0ea5e9, #6366f1, #ec4899)',
                    color: '#fff',
                  }}
                />
                <Typography variant="caption" className="mono-num" color="text.secondary" fontWeight={700}>
                  {circle.circleId} • {circle.memberCount}/{circle.maxMembers} Members
                </Typography>
              </Stack>
              <Typography variant="h4" fontWeight={800}>
                {circle.circleName}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                {circle.greeting}
              </Typography>
              {(circle.tags && circle.tags.length > 0) || circle.resetInfo ? (
                <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                  {circle.tags?.map((tag) => (
                    <Chip
                      key={tag}
                      size="small"
                      label={tag}
                      sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerLow }}
                    />
                  ))}
                  {circle.resetInfo && (
                    <Chip
                      size="small"
                      label={circle.resetInfo}
                      sx={{
                        height: 22,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        bgcolor: 'rgba(244, 63, 94, 0.14)',
                        color: '#f43f5e',
                      }}
                    />
                  )}
                </Stack>
              ) : null}
            </Box>

            <Stack alignItems={{ xs: 'flex-start', md: 'flex-end' }} spacing={1}>
              <Stack direction="row" spacing={1.2}>
                <Box
                  sx={{
                    px: 2,
                    py: 0.9,
                    borderRadius: 4,
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                    textAlign: 'center',
                  }}
                >
                  <Typography variant="caption" fontWeight={700} display="block">
                    TOTAL POINTS
                  </Typography>
                  <Typography variant="h6" className="mono-num" fontWeight={800}>
                    {circle.totalPoints.toLocaleString()}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    px: 2,
                    py: 0.9,
                    borderRadius: 4,
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                    textAlign: 'center',
                  }}
                >
                  <Typography variant="caption" fontWeight={700} display="block">
                    CIRCLE RANK
                  </Typography>
                  <Typography variant="h6" className="mono-num" fontWeight={800}>
                    #{circle.currentRank}
                  </Typography>
                </Box>
              </Stack>

              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl(currentPath)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {currentPath}
              </Button>
            </Stack>
          </Stack>

          {/* Main Circle Route Sub-Tabs */}
          <Box sx={{ mt: 2.5, maxWidth: '100%' }}>
            <Tabs
              value={activeTab}
              onChange={(_, v) => onChangeTab(v as CircleSubTab)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{
                display: 'inline-flex',
                maxWidth: '100%',
                bgcolor: theme.m3.surfaceContainerLow,
                borderRadius: 999,
                p: 0.5,
                minHeight: 42,
                '& .MuiTabs-indicator': { display: 'none' },
                '& .MuiTab-root': {
                  borderRadius: 999,
                  minHeight: 36,
                  px: { xs: 1.5, sm: 2.2 },
                  '&.Mui-selected': {
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                  },
                },
              }}
            >
              <Tab value="overview" icon={<GroupsRoundedIcon fontSize="small" />} iconPosition="start" label="Circle Overview" />
              <Tab value="festa" icon={<CelebrationRoundedIcon fontSize="small" />} iconPosition="start" label="CiRCLE FESTA" />
              <Tab value="members" label={`Members (${circle.members.length})`} />
              <Tab value="ranking" icon={<LeaderboardRoundedIcon fontSize="small" />} iconPosition="start" label="Point Ranking" />
            </Tabs>
          </Box>
        </CardContent>
      </Card>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <Stack spacing={3}>
          <Card>
            <CardContent sx={{ p: 2.6 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle1" fontWeight={800}>
                  {circle.challengeTitle}
                </Typography>
                <Typography variant="subtitle2" className="mono-num" fontWeight={800} color="primary.main">
                  {challengePct.toFixed(1)}%
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={challengePct}
                sx={{
                  height: 11,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerHighest,
                  '& .MuiLinearProgress-bar': { borderRadius: 999 },
                }}
              />
              <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mt: 0.9 }}>
                <Typography variant="caption" color="text.secondary" className="mono-num">
                  {circle.challengeProgress.toLocaleString()} / {circle.challengeGoal.toLocaleString()} cumulative points
                </Typography>
                {circle.nextRewardText && (
                  <Typography variant="caption" color="primary.main" fontWeight={700}>
                    Next reward: {circle.nextRewardText}
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>

          <Card>
            <CardContent sx={{ p: 2.6 }}>
              <Typography variant="h6" fontWeight={800} sx={{ mb: 1.8 }}>
                Cumulative Point Rewards
              </Typography>
              <Grid container spacing={1.5}>
                {circle.rewards.map((rew) => (
                  <Grid key={rew.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                    <Box
                      sx={{
                        p: 1.8,
                        borderRadius: 4,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: rew.claimed
                          ? `1.5px solid ${theme.palette.success.main}66`
                          : `1px solid ${theme.m3.outlineVariant}66`,
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.6 }}>
                        <Typography variant="caption" className="mono-num" fontWeight={800} color="primary.main">
                          {rew.milestonePoints.toLocaleString()} PT
                        </Typography>
                        {rew.claimed ? (
                          <Chip
                            size="small"
                            icon={<CheckCircleRoundedIcon fontSize="small" />}
                            label="Claimed"
                            color="success"
                            sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }}
                          />
                        ) : (
                          <Chip
                            size="small"
                            label={rew.rewardType}
                            sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }}
                          />
                        )}
                      </Stack>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {rew.rewardName}
                      </Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>
            </CardContent>
          </Card>
        </Stack>
      )}

      {/* Decluttered, Airy CiRCLE FESTA Tab */}
      {activeTab === 'festa' && (
        <Stack spacing={3}>
          {/* Spacious FESTA Summary Header Card */}
          <Card>
            <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', md: 'center' }}
                spacing={2}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
                    <Chip
                      size="small"
                      label={circle.festa.active ? 'LIVE FESTA EVENT' : 'OFF-SEASON'}
                      color="primary"
                      sx={{ fontWeight: 800 }}
                    />
                    <Typography variant="caption" className="mono-num" color="text.secondary">
                      {circle.festa.period}
                    </Typography>
                    {circle.festa.yourTeamName && (
                      <Chip
                        size="small"
                        label={`Team: ${circle.festa.yourTeamName}`}
                        sx={{
                          fontWeight: 700,
                          bgcolor: theme.m3.secondaryContainer,
                          color: theme.m3.onSecondaryContainer,
                        }}
                      />
                    )}
                  </Stack>

                  <Typography variant="h5" fontWeight={800}>
                    {circle.festa.theme}
                  </Typography>
                  {circle.festa.yourCircleName && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                      Representing Circle <strong>{circle.festa.yourCircleName}</strong>
                    </Typography>
                  )}
                </Box>

                <Box
                  sx={{
                    px: 2.5,
                    py: 1.4,
                    borderRadius: 4,
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                    textAlign: { xs: 'left', md: 'right' },
                    flexShrink: 0,
                  }}
                >
                  <Typography variant="caption" fontWeight={800} display="block">
                    {circle.festa.circleFestaPoints !== undefined
                      ? 'CIRCLE FESTA POINTS'
                      : 'YOUR FESTA POINTS'}
                  </Typography>
                  <Typography variant="h5" className="mono-num" fontWeight={800}>
                    {(circle.festa.circleFestaPoints ?? circle.festa.yourPoints).toLocaleString()} FP
                  </Typography>
                  {circle.festa.circleFestaPoints !== undefined && circle.festa.yourPoints > 0 && (
                    <Typography variant="caption" className="mono-num" sx={{ opacity: 0.85 }} display="block">
                      Personal: {circle.festa.yourPoints.toLocaleString()} FP
                    </Typography>
                  )}
                  {circle.festa.toNextRewardText && (
                    <Typography variant="caption" sx={{ opacity: 0.85 }} display="block">
                      Next reward: {circle.festa.toNextRewardText}
                    </Typography>
                  )}
                </Box>
              </Stack>

              {circle.festa.themeImageUrl && (
                <Box
                  component="img"
                  src={circle.festa.themeImageUrl}
                  alt={circle.festa.theme}
                  sx={{
                    mt: 2,
                    width: '100%',
                    maxHeight: 180,
                    objectFit: 'contain',
                    borderRadius: 4,
                    bgcolor: theme.m3.surfaceContainerLowest,
                    p: 0.6,
                  }}
                />
              )}

              {/* Clean Segmented FESTA Sub-View Switcher (Eliminates Vertical Clutter) */}
              <Box sx={{ mt: 2.5, maxWidth: '100%' }}>
                <Tabs
                  value={festaView}
                  onChange={(_, v) => setFestaView(v)}
                  variant="scrollable"
                  scrollButtons="auto"
                  allowScrollButtonsMobile
                  sx={{
                    display: 'inline-flex',
                    maxWidth: '100%',
                    bgcolor: theme.m3.surfaceContainerHigh,
                    borderRadius: 999,
                    p: 0.4,
                    minHeight: 38,
                    '& .MuiTabs-indicator': { display: 'none' },
                    '& .MuiTab-root': {
                      borderRadius: 999,
                      minHeight: 32,
                      px: { xs: 1.4, sm: 2 },
                      fontSize: '0.82rem',
                      '&.Mui-selected': {
                        bgcolor: theme.m3.primaryContainer,
                        color: theme.m3.onPrimaryContainer,
                      },
                    },
                  }}
                >
                  <Tab value="standings" label="Team Standings & Gauge" />
                  <Tab value="ranking" label={`Top Contributors (${topRankings.length})`} />
                  <Tab value="history" label={`Past Seasons (${circle.festa.history.length})`} />
                </Tabs>
              </Box>
            </CardContent>
          </Card>

          {/* Sub-View 1: Team Standings & Jacking Gauge */}
          {festaView === 'standings' && (
            <Card>
              <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
                {circle.festa.teams.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 3 }}>
                    Live CiRCLE FESTA team gauge data is not currently displayed for this season. Check Top Contributors or open `/maimai-mobile/circle/festa/` directly.
                  </Alert>
                ) : (
                  <Stack spacing={3}>
                    {/* Jacking Gauge Bar with Clean Legend Pills Below */}
                    <Box>
                      <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
                        Jacking Gauge Share
                      </Typography>
                      <Box
                        sx={{
                          height: 18,
                          borderRadius: 999,
                          overflow: 'hidden',
                          display: 'flex',
                          gap: '2px',
                          bgcolor: theme.m3.surfaceContainerHighest,
                        }}
                      >
                        {circle.festa.teams.map((t) => (
                          <Box
                            key={t.id}
                            sx={{
                              width: `${t.sharePct}%`,
                              bgcolor: t.color,
                              transition: 'width 300ms ease',
                            }}
                          />
                        ))}
                      </Box>

                      <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
                        {circle.festa.teams.map((t) => (
                          <Chip
                            key={t.id}
                            size="small"
                            label={`${t.name} • ${t.sharePct}%`}
                            className="mono-num"
                            sx={{
                              fontWeight: 700,
                              borderRadius: 999,
                              bgcolor: `${t.color}22`,
                              color: t.color,
                              border: `1px solid ${t.color}55`,
                            }}
                          />
                        ))}
                      </Stack>
                    </Box>

                    {/* Spacious Team Cards */}
                    <Grid container spacing={2}>
                      {circle.festa.teams.map((team) => (
                        <Grid
                          key={team.id}
                          size={{ xs: 12, sm: circle.festa.teams.length === 3 ? 4 : 6 }}
                        >
                          <Box
                            sx={{
                              p: 2.5,
                              height: '100%',
                              borderRadius: 4,
                              bgcolor: theme.m3.surfaceContainerLowest,
                              border: team.voted
                                ? `2px solid ${team.color}`
                                : `1px solid ${theme.m3.outlineVariant}66`,
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: 1.5,
                            }}
                          >
                            <Box>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                                spacing={1}
                                sx={{ mb: 1 }}
                              >
                                <Typography variant="subtitle1" fontWeight={800} sx={{ color: team.color }}>
                                  {team.name}
                                </Typography>
                                {team.voted && (
                                  <Chip
                                    size="small"
                                    label="YOUR TEAM"
                                    sx={{ bgcolor: team.color, color: '#fff', fontWeight: 800, height: 22 }}
                                  />
                                )}
                              </Stack>

                              <Typography variant="h5" className="mono-num" fontWeight={800}>
                                {team.points > 0 ? `${team.points.toLocaleString()} FP` : `${team.sharePct}%`}
                              </Typography>
                            </Box>

                            {circle.source === 'demo' && (
                              <Button
                                fullWidth
                                size="small"
                                variant={team.voted ? 'outlined' : 'contained'}
                                startIcon={<HowToVoteRoundedIcon />}
                                disabled={team.voted || votingId === team.id}
                                onClick={() => handleVote(team.id)}
                              >
                                {team.voted
                                  ? 'Selected Team'
                                  : votingId === team.id
                                    ? 'Submitting…'
                                    : 'Join & Vote Team'}
                              </Button>
                            )}
                          </Box>
                        </Grid>
                      ))}
                    </Grid>
                  </Stack>
                )}
              </CardContent>
            </Card>
          )}

          {/* Sub-View 2: Top Contribution Ranking */}
          {festaView === 'ranking' && (
            <Card>
              <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
                <Typography variant="h6" fontWeight={800} sx={{ mb: 1.5 }}>
                  FESTA Top Contribution Ranking
                </Typography>
                {topRankings.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 3 }}>
                    No FESTA contribution ranking entries available right now.
                  </Alert>
                ) : (
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
                          <TableCell sx={{ fontWeight: 800 }}>Rank</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>Circle / Player</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>Team</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800 }}>
                            Points
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {topRankings.map((row, idx) => {
                          const prev = idx > 0 ? topRankings[idx - 1] : null;
                          const showAroundDivider =
                            idx > 0 &&
                            ((row.section === 'around_you' && prev?.section === 'top') ||
                              (row.rank > 0 && prev && prev.rank > 0 && row.rank > prev.rank + 1));

                          return (
                            <Fragment key={`${row.section || 'r'}-${row.rank}-${row.name}-${idx}`}>
                              {showAroundDivider && (
                                <TableRow
                                  sx={{ bgcolor: theme.m3.surfaceContainerHigh }}
                                >
                                  <TableCell
                                    colSpan={4}
                                    align="center"
                                    sx={{
                                      py: 0.9,
                                      fontSize: '0.75rem',
                                      fontWeight: 800,
                                      letterSpacing: '0.06em',
                                      color: 'text.secondary',
                                      textTransform: 'uppercase',
                                    }}
                                  >
                                    ⋯ Circles Around Your Circle ⋯
                                  </TableCell>
                                </TableRow>
                              )}
                              <TableRow
                                sx={{
                                  bgcolor: row.isYou ? `${theme.palette.primary.main}1c` : 'transparent',
                                }}
                              >
                                <TableCell className="mono-num" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                                  {row.rank > 0 ? `#${row.rank.toLocaleString()}` : 'Near You'}
                                </TableCell>
                                <TableCell>
                                  <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap">
                                    <Typography variant="body2" fontWeight={700}>
                                      {row.name}
                                    </Typography>
                                    {row.isYou && (
                                      <Chip
                                        size="small"
                                        label="YOUR CIRCLE"
                                        color="primary"
                                        sx={{ height: 20, fontSize: '0.65rem', fontWeight: 800 }}
                                      />
                                    )}
                                  </Stack>
                                  {row.updatedAt && (
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      className="mono-num"
                                      display="block"
                                    >
                                      Updated {row.updatedAt}
                                    </Typography>
                                  )}
                                </TableCell>
                                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                  {row.teamLabel ? (
                                    <Chip
                                      size="small"
                                      label={row.teamLabel}
                                      sx={{
                                        height: 22,
                                        fontWeight: 700,
                                        bgcolor: theme.m3.surfaceContainerHigh,
                                      }}
                                    />
                                  ) : (
                                    '—'
                                  )}
                                </TableCell>
                                <TableCell
                                  align="right"
                                  className="mono-num"
                                  sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}
                                >
                                  {row.points}
                                </TableCell>
                              </TableRow>
                            </Fragment>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </CardContent>
            </Card>
          )}

          {/* Sub-View 3: Past Seasons History */}
          {festaView === 'history' && (
            <Card>
              <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
                <Typography variant="h6" fontWeight={800} sx={{ mb: 1.5 }}>
                  Past CiRCLE FESTA Seasons
                </Typography>
                {circle.festa.history.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 3 }}>
                    No past CiRCLE FESTA season records found.
                  </Alert>
                ) : (
                  <Stack spacing={1.4}>
                    {circle.festa.history.map((h) => (
                      <Box
                        key={h.id}
                        sx={{
                          p: 2,
                          borderRadius: 4,
                          bgcolor: theme.m3.surfaceContainerLowest,
                          border: `1px solid ${theme.m3.outlineVariant}55`,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 1.5,
                        }}
                      >
                        <Stack direction="row" spacing={1.8} alignItems="center">
                          {h.thumbnailUrl && (
                            <Box
                              component="img"
                              src={h.thumbnailUrl}
                              alt={h.theme}
                              sx={{
                                width: 112,
                                height: 52,
                                objectFit: 'cover',
                                borderRadius: 2.5,
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <Box>
                            <Typography variant="caption" color="text.secondary" className="mono-num">
                              {h.period}
                            </Typography>
                            <Typography variant="subtitle2" fontWeight={800}>
                              {h.theme}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Team: <strong>{h.yourTeam}</strong>
                            </Typography>
                          </Box>
                        </Stack>
                        {h.yourPoints > 0 && (
                          <Chip
                            label={`${h.yourPoints.toLocaleString()} FP`}
                            size="small"
                            className="mono-num"
                            sx={{ fontWeight: 800, bgcolor: theme.m3.secondaryContainer }}
                          />
                        )}
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          )}
        </Stack>
      )}

      {/* Members Tab (Now renders real member icons!) */}
      {activeTab === 'members' && (
        <Card>
          <CardContent sx={{ p: 2.6 }}>
            <Typography variant="h6" fontWeight={800} sx={{ mb: 1.8 }}>
              Circle Member Roster
            </Typography>
            <Grid container spacing={1.8}>
              {circle.members.map((m) => (
                <Grid key={m.id} size={{ xs: 12, md: 6 }}>
                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 4,
                      bgcolor: theme.m3.surfaceContainerLowest,
                      border: m.isYou
                        ? `2px solid ${theme.palette.primary.main}`
                        : `1px solid ${theme.m3.outlineVariant}55`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.5,
                    }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <Avatar
                        src={m.iconUrl}
                        alt={m.name}
                        sx={{
                          width: 48,
                          height: 48,
                          borderRadius: 3,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                          fontWeight: 800,
                          border: `1.5px solid ${theme.m3.outlineVariant}`,
                        }}
                      >
                        {m.name.slice(0, 2)}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={0.8} alignItems="center">
                          <Typography variant="subtitle2" fontWeight={800} noWrap>
                            {m.name}
                          </Typography>
                          <Chip
                            size="small"
                            label={m.role}
                            sx={{ height: 20, fontSize: '0.66rem', fontWeight: 700 }}
                          />
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          {m.lastActive}
                        </Typography>
                      </Box>
                    </Stack>

                    <Stack alignItems="flex-end" spacing={0.5} sx={{ flexShrink: 0 }}>
                      <Typography variant="subtitle2" className="mono-num" fontWeight={800} color="primary.main">
                        {m.points.toLocaleString()} PT
                      </Typography>
                      <RatingPlate rating={m.rating} size="small" />
                    </Stack>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Circle Ranking Tab */}
      {activeTab === 'ranking' && (
        <Card>
          <CardContent sx={{ p: 2.6 }}>
            <Typography variant="h6" fontWeight={800} sx={{ mb: 1.8 }}>
              Circle Point Leaderboard
            </Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
                    <TableCell sx={{ fontWeight: 800 }}>Rank</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Circle</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Class</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>
                      Total Points
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {circle.rankings.map((row) => (
                    <TableRow
                      key={`${row.rank}-${row.circleName}`}
                      sx={{
                        bgcolor: row.isYourCircle ? `${theme.palette.primary.main}1c` : 'transparent',
                      }}
                    >
                      <TableCell className="mono-num" sx={{ fontWeight: 800 }}>
                        #{row.rank}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2" fontWeight={800}>
                            {row.circleName}
                          </Typography>
                          {row.isYourCircle && (
                            <Chip size="small" label="YOUR CIRCLE" color="primary" sx={{ height: 20, fontWeight: 800 }} />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={row.circleClass} sx={{ height: 20, fontWeight: 700 }} />
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ fontWeight: 800 }}>
                        {row.totalPoints.toLocaleString()} PT
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
