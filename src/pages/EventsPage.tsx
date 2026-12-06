import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  LinearProgress,
  Link,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import FlagRoundedIcon from '@mui/icons-material/FlagRounded';
import ConfirmationNumberRoundedIcon from '@mui/icons-material/ConfirmationNumberRounded';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import AutoStoriesRoundedIcon from '@mui/icons-material/AutoStoriesRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import type { ChihoWikiEntry, ChihoWikiVersion, EventMapItem, EventsData } from '../types/maimai';
import { EVENTS_SUBTAB_PATH, getUpstreamUrl, type EventsSubTab } from '../router/maimaiRoutes';
import { EventDetailSheet } from '../components/EventDetailSheet';
import { maimaiApi } from '../services/api';

interface EventsPageProps {
  events: EventsData;
  activeTab: EventsSubTab;
  onChangeTab: (tab: EventsSubTab) => void;
}

export function EventsPage({ events, activeTab, onChangeTab }: EventsPageProps) {
  const theme = useTheme();
  const [selectedMap, setSelectedMap] = useState<EventMapItem | null>(null);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [wikiVersion, setWikiVersion] = useState('Active Events');
  const [wikiQuery, setWikiQuery] = useState('');
  const [wikiVersions, setWikiVersions] = useState<ChihoWikiVersion[]>([]);
  const [wikiResults, setWikiResults] = useState<ChihoWikiEntry[]>([]);
  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiError, setWikiError] = useState<string | null>(null);
  const currentPath = EVENTS_SUBTAB_PATH[activeTab];

  useEffect(() => {
    if (!wikiOpen) return;
    let cancelled = false;
    setWikiLoading(true);
    setWikiError(null);
    maimaiApi
      .searchChihoWiki({ version: wikiVersion, q: wikiQuery })
      .then((res) => {
        if (cancelled) return;
        setWikiVersions(res.versions);
        setWikiResults(res.results);
      })
      .catch((err) => {
        if (!cancelled) {
          setWikiError(err instanceof Error ? err.message : 'Unable to load Gamerch Chiho Wiki.');
        }
      })
      .finally(() => {
        if (!cancelled) setWikiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wikiOpen, wikiVersion, wikiQuery]);

  const openWikiChiho = (entry: ChihoWikiEntry) => {
    // Match against user's live/demo map list to preserve real currentKm & completed progress if present!
    const matchedLive = events.maps.find(
      (m) =>
        m.name.normalize('NFKC').toLowerCase().trim() === entry.name.normalize('NFKC').toLowerCase().trim()
    );
    if (matchedLive) {
      setSelectedMap(matchedLive);
      return;
    }
    setSelectedMap({
      id: `wiki-${entry.normalizedName}`,
      name: entry.name,
      type: wikiVersion === 'Permanent Areas' ? 'Chiho' : 'Event',
      currentKm: 0,
      totalKm: entry.totalKm,
      completed: false,
      endsAt: entry.period,
      rewardSummary: `${entry.milestones.length} rewards • ${entry.totalKm.toLocaleString()} km total`,
    });
  };

  return (
    <Stack spacing={3}>
      {/* Header Banner */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5, md: 3 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <Typography variant="h5" fontWeight={800}>
                  Events, Maps, Missions & Rankings
                </Typography>
              </Stack>
            </Box>

            <Button
              size="small"
              variant="outlined"
              endIcon={<OpenInNewRoundedIcon fontSize="small" />}
              href={getUpstreamUrl(currentPath)}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ flexShrink: 0 }}
            >
              {currentPath}
            </Button>
          </Stack>

          {/* Data Source Attribution */}
          <Box
            sx={{
              mt: 1.8,
              px: 1.6,
              py: 1.1,
              borderRadius: 3,
              bgcolor: theme.m3.surfaceContainerLow,
              border: `1px solid ${theme.m3.outlineVariant}55`,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
            }}
          >
            <InfoOutlinedIcon
              fontSize="small"
              color="primary"
              sx={{ mt: 0.15, flexShrink: 0 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.55 }}>
              <strong>Event &amp; Chiho Data Sources:</strong> Area milestone distances, unlock
              rewards, release versions, and schedules are enriched from the{' '}
              <Link
                href="https://gamerch.com/maimai/533627"
                target="_blank"
                rel="noopener noreferrer"
                underline="hover"
                sx={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 0.3 }}
              >
                Gamerch Wiki
                <OpenInNewRoundedIcon sx={{ fontSize: 12 }} />
              </Link>
              . Live area progress, weekly missions, stamp cards, and rankings are synced from your
              connected NET session (or local Demo Sandbox).
            </Typography>
          </Box>

          <Box sx={{ mt: 2, maxWidth: '100%' }}>
            <Tabs
              value={activeTab}
              onChange={(_, v) => onChangeTab(v as EventsSubTab)}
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
              <Tab
                value="maps"
                icon={<ExploreRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Event & Chiho Maps (${events.maps.length})`}
              />
              <Tab
                value="missions"
                icon={<FlagRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Weekly Missions (${events.missions.length})`}
              />
              <Tab
                value="stamps"
                icon={<ConfirmationNumberRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Stamp Cards (${events.stampCards.length})`}
              />
              <Tab
                value="rankings"
                icon={<EmojiEventsRoundedIcon fontSize="small" />}
                iconPosition="start"
                label="Rankings"
              />
            </Tabs>
          </Box>
        </CardContent>
      </Card>

      {/* Maps Tab */}
      {activeTab === 'maps' && (
        <Stack spacing={2.5}>
        <Grid container spacing={2}>
          {events.maps.map((m) => {
            const pct = m.totalKm > 0 ? Math.min(100, (m.currentKm / m.totalKm) * 100) : 0;
            return (
              <Grid key={m.id} size={{ xs: 12, md: 6 }}>
                <Card
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMap(m)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedMap(m);
                  }}
                  sx={{
                    height: '100%',
                    cursor: 'pointer',
                    transition: 'transform 140ms ease, border-color 140ms ease',
                    '&:hover': {
                      transform: 'translateY(-2px)',
                      borderColor: theme.palette.primary.main,
                    },
                  }}
                >
                  <CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
                    {m.bannerUrl && (
                      <Box
                        component="img"
                        src={m.bannerUrl}
                        alt={m.name}
                        sx={{
                          width: '100%',
                          height: 112,
                          objectFit: 'cover',
                          borderRadius: 3,
                          mb: 1.6,
                          bgcolor: theme.m3.surfaceContainerLowest,
                        }}
                      />
                    )}
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <Chip
                          size="small"
                          label={m.type === 'Event' ? 'LIMITED EVENT MAP' : 'CHIHO AREA'}
                          sx={{
                            height: 22,
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            bgcolor:
                              m.type === 'Event'
                                ? 'rgba(236, 72, 153, 0.16)'
                                : theme.m3.secondaryContainer,
                            color:
                              m.type === 'Event' ? '#ec4899' : theme.m3.onSecondaryContainer,
                          }}
                        />
                        {m.endsAt && (
                          <Typography variant="caption" color="text.secondary" className="mono-num">
                            Until {m.endsAt}
                          </Typography>
                        )}
                      </Stack>
                      {m.completed ? (
                        <Chip
                          size="small"
                          icon={<CheckCircleRoundedIcon fontSize="small" />}
                          label="COMPLETE"
                          color="success"
                          sx={{ height: 22, fontWeight: 800 }}
                        />
                      ) : m.currentKm === 0 ? (
                        <Chip
                          size="small"
                          label="NOT STARTED"
                          sx={{
                            height: 22,
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            bgcolor: theme.m3.surfaceContainerHigh,
                            color: theme.m3.onSurfaceVariant,
                          }}
                        />
                      ) : null}
                    </Stack>

                    <Typography variant="h6" fontWeight={800} sx={{ mb: 0.5 }}>
                      {m.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      {m.rewardSummary}
                    </Typography>

                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.6 }}>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {m.totalKm > 0
                          ? `DISTANCE PROGRESS (${pct.toFixed(0)}%)`
                          : m.completed
                            ? 'DISTANCE PROGRESS (100%)'
                            : m.currentKm === 0
                              ? 'NOT STARTED'
                              : 'DISTANCE TRAVELED'}
                      </Typography>
                      <Typography variant="caption" className="mono-num" fontWeight={800}>
                        {m.totalKm > 0
                          ? `${m.currentKm.toLocaleString()} / ${m.totalKm.toLocaleString()} km`
                          : `${m.currentKm.toLocaleString()} km`}
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={pct}
                      sx={{
                        height: 9,
                        borderRadius: 999,
                        bgcolor: theme.m3.surfaceContainerHighest,
                        '& .MuiLinearProgress-bar': {
                          borderRadius: 999,
                          bgcolor: m.completed ? 'success.main' : theme.palette.primary.main,
                        },
                      }}
                    />

                    <Typography
                      variant="caption"
                      color="primary.main"
                      fontWeight={700}
                      display="block"
                      sx={{ mt: 1.4 }}
                    >
                      View event details &amp; reward milestones →
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>

        {/* Gamerch Chiho Wiki Explorer (search by release version & chiho name) */}
        <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
            >
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <AutoStoriesRoundedIcon color="primary" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={800}>
                    Chiho Reward Database (Gamerch Wiki)
                  </Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Search any Chiho or Event Area by release version from gamerch.com/maimai/533627
                </Typography>
              </Box>
              <Button
                size="small"
                variant={wikiOpen ? 'outlined' : 'contained'}
                startIcon={<SearchRoundedIcon fontSize="small" />}
                onClick={() => setWikiOpen((v) => !v)}
              >
                {wikiOpen ? 'Hide Wiki Search' : 'Browse by Version'}
              </Button>
            </Stack>

            {wikiOpen && (
              <Stack spacing={2} sx={{ mt: 2 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.2}>
                  <Select
                    size="small"
                    value={wikiVersion}
                    onChange={(e) => setWikiVersion(String(e.target.value))}
                    sx={{ minWidth: 200, bgcolor: theme.m3.surfaceContainerLowest, borderRadius: 2.5 }}
                  >
                    {(wikiVersions.length
                      ? wikiVersions
                      : [
                          { version: 'Active Events', url: '' },
                          { version: 'Permanent Areas', url: '' },
                          { version: 'MAGiCAL', url: '' },
                          { version: 'CiRCLE PLUS', url: '' },
                          { version: 'CiRCLE', url: '' },
                          { version: 'PRiSM PLUS', url: '' },
                          { version: 'PRiSM', url: '' },
                          { version: 'BUDDiES PLUS', url: '' },
                          { version: 'BUDDiES', url: '' },
                          { version: 'FESTiVAL PLUS', url: '' },
                          { version: 'FESTiVAL', url: '' },
                          { version: 'UNiVERSE PLUS', url: '' },
                          { version: 'UNiVERSE', url: '' },
                          { version: 'Splash PLUS', url: '' },
                          { version: 'Splash', url: '' },
                          { version: 'でらっくす PLUS', url: '' },
                          { version: 'でらっくす', url: '' },
                        ]
                    ).map((v) => (
                      <MenuItem key={v.version} value={v.version}>
                        {v.version}
                      </MenuItem>
                    ))}
                  </Select>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder="Filter by chiho name or reward (e.g. 天界ちほー7, 7sRef, Geranium)…"
                    value={wikiQuery}
                    onChange={(e) => setWikiQuery(e.target.value)}
                    sx={{
                      '& .MuiOutlinedInput-root': {
                        bgcolor: theme.m3.surfaceContainerLowest,
                        borderRadius: 2.5,
                      },
                    }}
                  />
                </Stack>

                {wikiError && <Alert severity="warning">{wikiError}</Alert>}

                {wikiLoading ? (
                  <Stack spacing={1}>
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} variant="rounded" height={54} sx={{ borderRadius: 3 }} />
                    ))}
                  </Stack>
                ) : wikiResults.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No matching Chihos found for &ldquo;{wikiVersion}&rdquo;.
                  </Typography>
                ) : (
                  <Grid container spacing={1.2}>
                    {wikiResults.map((entry) => (
                      <Grid key={entry.normalizedName} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <Box
                          role="button"
                          tabIndex={0}
                          onClick={() => openWikiChiho(entry)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') openWikiChiho(entry);
                          }}
                          sx={{
                            p: 1.6,
                            borderRadius: 3,
                            bgcolor: theme.m3.surfaceContainerLowest,
                            border: `1px solid ${theme.m3.outlineVariant}66`,
                            cursor: 'pointer',
                            '&:hover': { borderColor: theme.palette.primary.main },
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.4 }}>
                            <Chip
                              size="small"
                              label={entry.version || wikiVersion}
                              sx={{ height: 20, fontSize: '0.66rem', fontWeight: 800 }}
                            />
                            <Typography variant="caption" className="mono-num" fontWeight={800} color="primary.main">
                              {entry.totalKm.toLocaleString()} km
                            </Typography>
                          </Stack>
                          <Typography variant="subtitle2" fontWeight={800} noWrap>
                            {entry.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {entry.milestones.length} reward milestones →
                          </Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                )}
              </Stack>
            )}
          </CardContent>
        </Card>
        </Stack>
      )}

      {/* Weekly Missions Tab */}
      {activeTab === 'missions' && (
        <Stack spacing={1.6}>
          {events.missions.map((mission) => {
            const pct = mission.goal > 0 ? Math.min(100, (mission.progress / mission.goal) * 100) : 0;
            const catColor =
              mission.category === 'Login'
                ? '#0284c7'
                : mission.category === 'Buddy'
                  ? '#16a34a'
                  : '#9333ea';

            return (
              <Card key={mission.id}>
                <CardContent sx={{ p: 2.4 }}>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={1.5}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.6 }}>
                        <Chip
                          size="small"
                          label={mission.category}
                          sx={{
                            height: 20,
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            bgcolor: `${catColor}22`,
                            color: catColor,
                          }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {mission.period}
                        </Typography>
                      </Stack>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {mission.title}
                      </Typography>
                    </Box>

                    <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                      <Chip
                        label={`+${mission.rewardMiles} maiMile`}
                        size="small"
                        className="mono-num"
                        sx={{
                          fontWeight: 800,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                        }}
                      />
                      {mission.cleared ? (
                        <Chip
                          icon={<CheckCircleRoundedIcon fontSize="small" />}
                          label="CLEARED"
                          size="small"
                          color="success"
                          sx={{ fontWeight: 800 }}
                        />
                      ) : (
                        <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                          {mission.progress} / {mission.goal}
                        </Typography>
                      )}
                    </Stack>
                  </Stack>

                  <LinearProgress
                    variant="determinate"
                    value={pct}
                    sx={{
                      mt: 1.6,
                      height: 7,
                      borderRadius: 999,
                      bgcolor: theme.m3.surfaceContainerHighest,
                      '& .MuiLinearProgress-bar': {
                        borderRadius: 999,
                        bgcolor: mission.cleared ? 'success.main' : catColor,
                      },
                    }}
                  />
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}

      {/* Stamp Cards Tab */}
      {activeTab === 'stamps' && (
        <Grid container spacing={2}>
          {events.stampCards.map((card) => (
            <Grid key={card.id} size={{ xs: 12, md: 6 }}>
              <Card
                sx={{
                  border: card.active
                    ? `2px solid ${theme.palette.primary.main}`
                    : `1px solid ${theme.m3.outlineVariant}55`,
                }}
              >
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                    <Chip
                      size="small"
                      label={card.rewardType}
                      sx={{ bgcolor: theme.m3.surfaceContainerHigh, fontWeight: 700 }}
                    />
                    <Stack direction="row" spacing={0.8}>
                      {card.active && (
                        <Chip size="small" label="ACTIVE CARD" color="primary" sx={{ fontWeight: 800 }} />
                      )}
                      {card.completed && (
                        <Chip size="small" label="COMPLETED" color="success" sx={{ fontWeight: 800 }} />
                      )}
                    </Stack>
                  </Stack>

                  <Typography variant="h6" fontWeight={800} sx={{ mb: 1.5 }}>
                    {card.title}
                  </Typography>

                  {/* 10-Stamp Visual Grid */}
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5, 1fr)',
                      gap: 1,
                    }}
                  >
                    {Array.from({ length: card.maxStamps }).map((_, idx) => {
                      const filled = idx < card.stamps;
                      return (
                        <Box
                          key={idx}
                          sx={{
                            height: 44,
                            borderRadius: 3,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            bgcolor: filled
                              ? theme.m3.primaryContainer
                              : theme.m3.surfaceContainerHighest,
                            color: filled
                              ? theme.m3.onPrimaryContainer
                              : theme.m3.onSurfaceVariant,
                            border: filled
                              ? `1.5px solid ${theme.palette.primary.main}`
                              : `1px dashed ${theme.m3.outlineVariant}`,
                            fontWeight: 800,
                            fontSize: '0.82rem',
                          }}
                          className="mono-num"
                        >
                          {filled ? '★' : idx + 1}
                        </Box>
                      );
                    })}
                  </Box>

                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
                    Progress:{' '}
                    <strong className="mono-num">
                      {card.stamps} / {card.maxStamps} stamps
                    </strong>
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Rankings Tab */}
      {activeTab === 'rankings' && (
        <Card>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="h6" fontWeight={800} sx={{ mb: 0.4 }}>
              {events.rankingTitle}
            </Typography>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
              Official standings synced from /maimai-mobile/ranking/
            </Typography>

            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
                    <TableCell sx={{ fontWeight: 800 }}>Rank</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Player</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Title</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>
                      Score / Rating
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {events.rankings.map((r) => (
                    <TableRow
                      key={`${r.rank}-${r.playerName}`}
                      sx={{
                        bgcolor: r.isYou ? `${theme.palette.primary.main}1c` : 'transparent',
                      }}
                    >
                      <TableCell className="mono-num" sx={{ fontWeight: 800 }}>
                        #{r.rank}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2" fontWeight={800}>
                            {r.playerName}
                          </Typography>
                          {r.isYou && (
                            <Chip size="small" label="YOU" color="primary" sx={{ height: 20, fontWeight: 800 }} />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {r.title || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ fontWeight: 800 }}>
                        {r.score}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}
      <EventDetailSheet map={selectedMap} onClose={() => setSelectedMap(null)} />
    </Stack>
  );
}
