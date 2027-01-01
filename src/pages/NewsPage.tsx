import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import NewspaperRoundedIcon from '@mui/icons-material/NewspaperRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import RssFeedRoundedIcon from '@mui/icons-material/RssFeedRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import type { NewsArticleItem, NewsFeedResponse, NewsRegion, ServerId } from '../types/maimai';
import { maimaiApi } from '../services/api';
import { toSafeExternalHttpUrl } from '../utils/safeUrl';
import {
  isSafeCustomBridgeUrl,
  sortNewsItems,
  type NewsSortKey,
} from '../utils/newsParser';
import { useBackHandler } from '../native/backNavigation';

const CLIENT_CACHE_PREFIX = 'mdxm_news_client_v3_';
const INTL_FB_BRIDGE_STORAGE_KEY = 'mdxm_intl_fb_bridge_url';
const NEWS_PAGE_SIZE = 24;

type IntlSourceFilter = 'all' | 'facebook' | 'maintenance' | 'notice';

function readCachedNews(region: NewsRegion): NewsFeedResponse | null {
  try {
    const raw = localStorage.getItem(`${CLIENT_CACHE_PREFIX}${region}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NewsFeedResponse;
    if (parsed && Array.isArray(parsed.items)) return parsed;
  } catch {
    // ignore corrupt local cache
  }
  return null;
}

function writeCachedNews(region: NewsRegion, data: NewsFeedResponse): void {
  try {
    localStorage.setItem(`${CLIENT_CACHE_PREFIX}${region}`, JSON.stringify(data));
  } catch {
    // ignore quota limits
  }
}

interface NewsPageProps {
  activeServerId: ServerId;
}

export function NewsPage({ activeServerId }: NewsPageProps) {
  const theme = useTheme();
  const isSmall = useMediaQuery(theme.breakpoints.down('sm'));
  const defaultRegion: NewsRegion = activeServerId === 'jp' ? 'jp' : 'intl';

  const [region, setRegion] = useState<NewsRegion>(defaultRegion);
  const [feed, setFeed] = useState<NewsFeedResponse | null>(() => readCachedNews(defaultRegion));
  const [loading, setLoading] = useState<boolean>(!feed);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<NewsSortKey>('newest');
  const [sourceFilter, setSourceFilter] = useState<IntlSourceFilter>('all');
  const [selected, setSelected] = useState<NewsArticleItem | null>(null);
  const [visibleCount, setVisibleCount] = useState(NEWS_PAGE_SIZE);
  const [bridgeDialogOpen, setBridgeDialogOpen] = useState(false);
  const [savedBridgeUrl, setSavedBridgeUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? localStorage.getItem(INTL_FB_BRIDGE_STORAGE_KEY) || '' : ''
  );
  const [draftBridgeUrl, setDraftBridgeUrl] = useState<string>(savedBridgeUrl);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  useBackHandler(Boolean(selected), () => setSelected(null));
  useBackHandler(bridgeDialogOpen, () => setBridgeDialogOpen(false));

  useEffect(() => {
    setRegion(activeServerId === 'jp' ? 'jp' : 'intl');
  }, [activeServerId]);

  const loadFeed = useCallback(
    async (targetRegion: NewsRegion, forceRefresh = false, bridgeOverride?: string) => {
      const cached = readCachedNews(targetRegion);
      if (!forceRefresh && cached) {
        setFeed(cached);
        setLoading(false);
      } else if (!cached) {
        setLoading(true);
      }
      if (forceRefresh) setRefreshing(true);
      setError(null);

      try {
        const fresh = await maimaiApi.getNews(targetRegion, forceRefresh, bridgeOverride);
        setFeed(fresh);
        writeCachedNews(targetRegion, fresh);
      } catch (err) {
        if (!cached) {
          setFeed(null);
        }
        setError(err instanceof Error ? err.message : 'Unable to fetch official news right now.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    setSourceFilter('all');
    void loadFeed(region, false);
  }, [region, loadFeed]);

  const sourceCounts = useMemo(() => {
    const items = feed?.items || [];
    let facebook = 0;
    let maintenance = 0;
    let notice = 0;
    for (const item of items) {
      if (item.sourceKind === 'maintenance' || item.isMaintenance) maintenance += 1;
      if (item.sourceKind === 'facebook') facebook += 1;
      if (item.sourceKind === 'notice' || !item.sourceKind) notice += 1;
    }
    return { all: items.length, facebook, maintenance, notice };
  }, [feed]);

  const activeMaintenanceItems = useMemo(() => {
    const items = feed?.items || [];
    // Only show the top banner for live maintenance detected directly on maimaidx-eng.com.
    return items.filter((item) => item.id.startsWith('maint-'));
  }, [feed]);

  const filteredItems = useMemo(() => {
    const items = feed?.items || [];
    const q = query.trim().toLowerCase();
    const matched = items.filter((item) => {
      if (region === 'intl' && sourceFilter !== 'all') {
        if (sourceFilter === 'maintenance' && !(item.isMaintenance || item.sourceKind === 'maintenance')) {
          return false;
        }
        if (sourceFilter === 'facebook' && item.sourceKind !== 'facebook') {
          return false;
        }
        if (sourceFilter === 'notice' && item.sourceKind && item.sourceKind !== 'notice') {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.dateLabel.toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.summary || '').toLowerCase().includes(q)
      );
    });
    return sortNewsItems(matched, sortBy);
  }, [feed, query, region, sourceFilter, sortBy]);

  useEffect(() => {
    setVisibleCount(NEWS_PAGE_SIZE);
  }, [region, sourceFilter, query, sortBy]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );
  const hasMoreItems = visibleCount < filteredItems.length;

  const NEWS_HOSTS = [
    'maimai.sega.com',
    'maimaidx-eng.com',
    'info-maimai.sega.jp',
    'maimai.sega.jp',
  ] as const;
  const ARTICLE_HOSTS = [
    ...NEWS_HOSTS,
    'www.facebook.com',
    'facebook.com',
    'm.facebook.com',
    'fb.com',
    'x.com',
  ] as const;
  const SOCIAL_HOSTS = ['www.facebook.com', 'x.com'] as const;

  const handleSaveBridgeUrl = () => {
    const cleaned = draftBridgeUrl.trim();
    if (cleaned && !isSafeCustomBridgeUrl(cleaned)) {
      setBridgeError('Enter a valid public HTTPS RSS, Atom, or JSON feed URL.');
      return;
    }
    setBridgeError(null);
    if (cleaned) {
      localStorage.setItem(INTL_FB_BRIDGE_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(INTL_FB_BRIDGE_STORAGE_KEY);
    }
    setSavedBridgeUrl(cleaned);
    setBridgeDialogOpen(false);
    void loadFeed('intl', true, cleaned);
  };

  const socialHref = toSafeExternalHttpUrl(
    feed?.socialUrl || (region === 'jp' ? 'https://x.com/maimai_official' : 'https://www.facebook.com/maimaiDX'),
    SOCIAL_HOSTS
  );
  const siteHref = toSafeExternalHttpUrl(
    feed?.sourceUrl || (region === 'jp' ? 'https://info-maimai.sega.jp/' : 'https://maimai.sega.com/download/'),
    NEWS_HOSTS
  );

  return (
    <Stack spacing={3}>
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 2, sm: 2.75 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <NewspaperRoundedIcon color="primary" />
                <Typography variant="h5" fontWeight={800}>
                  Official News
                </Typography>
                <Chip
                  size="small"
                  label={region === 'jp' ? 'Japan Feed' : 'International Notices'}
                  sx={{
                    fontWeight: 700,
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                  }}
                />
              </Stack>
            </Box>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <ToggleButtonGroup
                size="small"
                exclusive
                value={region}
                onChange={(_, val: NewsRegion | null) => {
                  if (val) setRegion(val);
                }}
                aria-label="News region"
              >
                <ToggleButton value="intl" sx={{ textTransform: 'none', fontWeight: 700, px: 1.6 }}>
                  <PublicRoundedIcon sx={{ fontSize: 17, mr: 0.6 }} />
                  International
                </ToggleButton>
                <ToggleButton value="jp" sx={{ textTransform: 'none', fontWeight: 700, px: 1.6 }}>
                  <LanguageRoundedIcon sx={{ fontSize: 17, mr: 0.6 }} />
                  Japan
                </ToggleButton>
              </ToggleButtonGroup>

              <Button
                variant="outlined"
                size="small"
                startIcon={<RefreshRoundedIcon />}
                disabled={refreshing}
                onClick={() => void loadFeed(region, true)}
              >
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </Button>
              {region === 'intl' && (
                <Button
                  variant={savedBridgeUrl ? 'contained' : 'outlined'}
                  size="small"
                  startIcon={<RssFeedRoundedIcon />}
                  onClick={() => {
                    setDraftBridgeUrl(savedBridgeUrl);
                    setBridgeError(null);
                    setBridgeDialogOpen(true);
                  }}
                >
                  {savedBridgeUrl ? 'Custom FB Feed' : 'FB Feed'}
                </Button>
              )}
            </Stack>
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.2}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            justifyContent="space-between"
            sx={{ mt: 2 }}
          >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.2} sx={{ flexGrow: 1, maxWidth: { sm: 580 } }}>
              <TextField
                size="small"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  region === 'jp'
                    ? 'Filter announcements by keyword or date...'
                    : 'Filter Facebook posts, maintenance, or notices...'
                }
                sx={{ minWidth: { sm: 240 }, flexGrow: 1 }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon fontSize="small" />
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <FormControl size="small" sx={{ minWidth: 165 }}>
                <InputLabel id="news-sort-label">Sort By</InputLabel>
                <Select
                  labelId="news-sort-label"
                  label="Sort By"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as NewsSortKey)}
                >
                  <MenuItem value="newest">Newest First</MenuItem>
                  <MenuItem value="oldest">Oldest First</MenuItem>
                  <MenuItem value="title">Title (A–Z)</MenuItem>
                  <MenuItem value="source">Source / Category</MenuItem>
                </Select>
              </FormControl>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {socialHref && (
                <Button
                  component="a"
                  href={socialHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  size="small"
                  endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                >
                  {region === 'jp' ? 'Official X' : 'Official Facebook'}
                </Button>
              )}
              {siteHref && (
                <Button
                  component="a"
                  href={siteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  disableElevation
                  size="small"
                  endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                  sx={{
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                  }}
                >
                  Official Portal
                </Button>
              )}
            </Stack>
          </Stack>

          {region === 'intl' && (
            <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap alignItems="center" sx={{ mt: 1.8 }}>
              {(
                [
                  { id: 'all', label: `All (${sourceCounts.all})` },
                  { id: 'facebook', label: `Facebook (${sourceCounts.facebook})` },
                  { id: 'maintenance', label: `Maintenance (${sourceCounts.maintenance})` },
                  { id: 'notice', label: `Notice POP (${sourceCounts.notice})` },
                ] as Array<{ id: IntlSourceFilter; label: string }>
              ).map((chip) => {
                const active = sourceFilter === chip.id;
                return (
                  <Chip
                    key={chip.id}
                    size="small"
                    label={chip.label}
                    onClick={() => setSourceFilter(chip.id)}
                    sx={{
                      fontWeight: 700,
                      borderRadius: 999,
                      bgcolor: active
                        ? chip.id === 'facebook'
                          ? '#1877F2'
                          : chip.id === 'maintenance'
                            ? '#D97706'
                            : theme.palette.primary.main
                        : theme.m3.surfaceContainerLowest,
                      color: active ? '#fff' : theme.m3.onSurfaceVariant,
                    }}
                  />
                );
              })}
              {feed && !feed.facebookBridgeActive && (
                <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
                  Facebook bridge has no synced posts yet. Tap FB Feed to configure a custom RSS/JSON URL.
                </Typography>
              )}
            </Stack>
          )}
        </CardContent>
      </Card>

      {activeMaintenanceItems.length > 0 && (
        <Alert
          severity="warning"
          icon={<WarningAmberRoundedIcon />}
          sx={{
            borderRadius: 4,
            border: '1px solid #d9770666',
            cursor: 'pointer',
          }}
          onClick={() => setSelected(activeMaintenanceItems[0])}
          action={
            <Button
              size="small"
              color="inherit"
              onClick={(e) => {
                e.stopPropagation();
                setSelected(activeMaintenanceItems[0]);
              }}
            >
              Read
            </Button>
          }
        >
          <Typography variant="subtitle2" fontWeight={800}>
            Maintenance Alert ({activeMaintenanceItems[0].dateLabel})
          </Typography>
          <Typography variant="body2">
            {activeMaintenanceItems[0].title}
          </Typography>
        </Alert>
      )}

      {error && (
        <Alert
          severity="warning"
          sx={{ borderRadius: 4 }}
          action={
            <Button size="small" color="inherit" onClick={() => void loadFeed(region, true)}>
              Retry
            </Button>
          }
        >
          {error}
          {feed ? ' Showing cached announcements below.' : ''}
        </Alert>
      )}

      {loading ? (
        <Grid container spacing={2}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
              <Skeleton variant="rounded" height={240} sx={{ borderRadius: 5 }} />
            </Grid>
          ))}
        </Grid>
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent sx={{ py: 5, textAlign: 'center' }}>
            <Typography variant="subtitle1" fontWeight={700}>
              No announcements match your filter.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Try clearing the search box or switching between International and Japan feeds.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <>
          <Grid container spacing={2}>
            {visibleItems.map((item) => (
            <Grid key={item.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card
                role="button"
                tabIndex={0}
                onClick={() => setSelected(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(item);
                  }
                }}
                sx={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  border: `1px solid ${theme.m3.outlineVariant}66`,
                  transition: 'transform 140ms ease, border-color 140ms ease',
                  '&:hover': {
                    transform: 'translateY(-2px)',
                    borderColor: theme.palette.primary.main,
                  },
                }}
              >
                {item.imageUrl && (
                  <Box
                    sx={{
                      width: '100%',
                      aspectRatio: item.region === 'intl' ? '4 / 3' : '16 / 9',
                      bgcolor: theme.m3.surfaceContainerLowest,
                      overflow: 'hidden',
                      borderBottom: `1px solid ${theme.m3.outlineVariant}44`,
                    }}
                  >
                    <Box
                      component="img"
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: item.region === 'intl' ? 'contain' : 'cover',
                        display: 'block',
                      }}
                    />
                  </Box>
                )}

                <CardContent sx={{ p: 2, flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Chip
                      label={item.dateLabel}
                      size="small"
                      className="mono-num"
                      sx={{
                        fontWeight: 700,
                        fontSize: '0.72rem',
                        bgcolor: theme.m3.surfaceContainerHighest,
                      }}
                    />
                    {item.category && (
                      <Chip
                        label={item.category}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.72rem',
                          bgcolor:
                            item.sourceKind === 'maintenance' || item.isMaintenance
                              ? '#D97706'
                              : item.sourceKind === 'facebook'
                                ? '#1877F2'
                                : theme.m3.secondaryContainer,
                          color:
                            item.sourceKind === 'maintenance' ||
                            item.isMaintenance ||
                            item.sourceKind === 'facebook'
                              ? '#fff'
                              : theme.m3.onSecondaryContainer,
                        }}
                      />
                    )}
                  </Stack>

                  <Typography
                    variant="subtitle1"
                    fontWeight={800}
                    sx={{
                      lineHeight: 1.32,
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.title}
                  </Typography>

                  {item.summary && (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{
                        mt: 'auto',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.summary}
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Grid>
          ))}
          </Grid>
          {filteredItems.length > NEWS_PAGE_SIZE && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1,
                pt: 0.5,
              }}
            >
              <Typography variant="caption" className="mono-num" color="text.secondary">
                Showing {visibleItems.length.toLocaleString()} of{' '}
                {filteredItems.length.toLocaleString()} announcements
              </Typography>
              {hasMoreItems && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() =>
                    setVisibleCount((prev) =>
                      Math.min(filteredItems.length, prev + NEWS_PAGE_SIZE)
                    )
                  }
                >
                  Load More (+{Math.min(NEWS_PAGE_SIZE, filteredItems.length - visibleItems.length)})
                </Button>
              )}
            </Box>
          )}
        </>
      )}

      {/* In-app Reader / Poster Lightbox Dialog */}
      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        fullWidth
        maxWidth="md"
        fullScreen={isSmall}
      >
        {selected && (
          <>
            <DialogTitle sx={{ pr: 6 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.6 }}>
                <Chip label={selected.dateLabel} size="small" className="mono-num" />
                {selected.category && <Chip label={selected.category} size="small" color="primary" variant="outlined" />}
              </Stack>
              <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.3 }}>
                {selected.title}
              </Typography>
              <IconButton
                aria-label="Close"
                onClick={() => setSelected(null)}
                sx={{ position: 'absolute', right: 12, top: 12 }}
              >
                <CloseRoundedIcon />
              </IconButton>
            </DialogTitle>

            <DialogContent dividers>
              <Stack spacing={2}>
                {(selected.images && selected.images.length > 0 ? selected.images : selected.imageUrl ? [selected.imageUrl] : []).map(
                  (img, idx) => (
                    <Box
                      key={img}
                      sx={{
                        borderRadius: 3,
                        overflow: 'hidden',
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: `1px solid ${theme.m3.outlineVariant}55`,
                      }}
                    >
                      <Box
                        component="img"
                        src={img}
                        alt={`${selected.title} (${idx + 1})`}
                        referrerPolicy="no-referrer"
                        sx={{
                          width: '100%',
                          maxHeight: selected.region === 'intl' ? '72vh' : 460,
                          objectFit: 'contain',
                          display: 'block',
                          mx: 'auto',
                        }}
                      />
                    </Box>
                  )
                )}

                {selected.paragraphs && selected.paragraphs.length > 0 && (
                  <Stack spacing={1.2}>
                    {selected.paragraphs.map((line, i) => (
                      <Typography key={i} variant="body2" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                        {line}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </Stack>
            </DialogContent>

            <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
              {selected.pdfUrl && toSafeExternalHttpUrl(selected.pdfUrl, NEWS_HOSTS) && (
                <Button
                  component="a"
                  href={toSafeExternalHttpUrl(selected.pdfUrl, NEWS_HOSTS)}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  startIcon={<PictureAsPdfRoundedIcon />}
                >
                  Open PDF Poster
                </Button>
              )}
              {toSafeExternalHttpUrl(selected.articleUrl, ARTICLE_HOSTS) && (
                <Button
                  component="a"
                  href={toSafeExternalHttpUrl(selected.articleUrl, ARTICLE_HOSTS)}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  endIcon={<OpenInNewRoundedIcon />}
                >
                  {selected.sourceKind === 'facebook' || selected.articleUrl.includes('facebook.com')
                    ? 'Open Facebook Post'
                    : selected.region === 'jp'
                      ? 'Open Official Article'
                      : 'Open Official Notices'}
                </Button>
              )}
              {socialHref && (
                <Button
                  component="a"
                  href={socialHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  endIcon={<OpenInNewRoundedIcon />}
                >
                  {selected.region === 'jp' ? 'Official X' : 'Official Facebook'}
                </Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* International Facebook Bridge Feed Settings */}
      <Dialog
        open={bridgeDialogOpen}
        onClose={() => setBridgeDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ fontWeight: 800 }}>International Facebook Feed Bridge</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              International News automatically merges official Notice POPs (<code>maimai.sega.com</code>),
              live NET portal maintenance notices (<code>maimaidx-eng.com</code>), and synced Facebook
              posts from the Maiterial Net repository feed.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              To use your own Facebook-to-RSS or JSON bridge (such as RSS.app or FetchRSS for{' '}
              <code>facebook.com/maimaiDX</code>), paste its HTTPS URL below. Leave blank to use the
              built-in repository feed.
            </Typography>
            <TextField
              fullWidth
              size="small"
              label="Custom HTTPS RSS / Atom / JSON Feed URL (optional)"
              placeholder="https://rss.app/feeds/example.xml"
              value={draftBridgeUrl}
              onChange={(e) => {
                setDraftBridgeUrl(e.target.value);
                setBridgeError(null);
              }}
              error={Boolean(bridgeError)}
              helperText={bridgeError || 'Supports RSS 2.0, Atom, JSON Feed 1.1, and Maiterial Net JSON.'}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          {savedBridgeUrl && (
            <Button
              color="inherit"
              onClick={() => {
                localStorage.removeItem(INTL_FB_BRIDGE_STORAGE_KEY);
                setSavedBridgeUrl('');
                setDraftBridgeUrl('');
                setBridgeError(null);
                setBridgeDialogOpen(false);
                void loadFeed('intl', true, '');
              }}
            >
              Use Default Feed
            </Button>
          )}
          <Button onClick={() => setBridgeDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveBridgeUrl}>
            Save &amp; Refresh
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
