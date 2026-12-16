import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import SportsMmaRoundedIcon from '@mui/icons-material/SportsMmaRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import type {
  FriendItem,
  PlayerProfile,
  RivalComparisonEntry,
  SongScore,
} from '../types/maimai';
import { RatingPlate } from '../components/RatingBadge';
import { RivalCompareDialog } from '../components/RivalCompareDialog';
import { getTitleRarityColors } from '../utils/rating';
import { getUpstreamUrl } from '../router/maimaiRoutes';
import { generateQrMatrix } from '../utils/qrCode';
import { compareSongsWithRival, parseRivalJsonText } from '../utils/rivalCompare';
import { maimaiApi } from '../services/api';

interface FriendsPageProps {
  profile: PlayerProfile;
  friends: FriendItem[];
  songs?: SongScore[];
}

type FriendFilter = 'all' | 'favorites' | 'higher' | 'vs';
type FriendSort = 'rating' | 'delta' | 'name' | 'winrate';

function formatFriendCodeDisplay(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 10) return raw || '—';
  // Group cleanly in 4-digit chunks (e.g. 1234 5678 9012 345) for easy cabinet entry
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function FriendsPage({ profile, friends, songs = [] }: FriendsPageProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<FriendFilter>('all');
  const [sortBy, setSortBy] = useState<FriendSort>('rating');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [query, setQuery] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [vsTarget, setVsTarget] = useState<{
    mode: 'live-vs' | 'imported';
    rivalName: string;
    rivalRating?: number;
    friendIdx?: string;
    importedEntries?: RivalComparisonEntry[];
  } | null>(null);
  const rivalFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSortChange = (next: FriendSort) => {
    setSortBy(next);
    setSortDir(next === 'name' || next === 'delta' ? 'asc' : 'desc');
  };
  const [snackMsg, setSnackMsg] = useState<string | null>(null);

  const pureFriendCode = (profile.friendCode || '').replace(/[^0-9]/g, '');
  const hasFriendCode = pureFriendCode.length >= 10;
  const qrMatrix = useMemo(() => {
    if (!hasFriendCode || !qrOpen) return null;
    try {
      return generateQrMatrix(pureFriendCode);
    } catch {
      return null;
    }
  }, [hasFriendCode, pureFriendCode, qrOpen]);

  const handleImportRivalFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseRivalJsonText(text, file.name.replace(/\.json$/i, '') || 'Imported Rival');
      let mySongs = songs;
      if (mySongs.length === 0) {
        try {
          const res = await maimaiApi.getSongs('all');
          mySongs = res.songs || [];
        } catch {
          mySongs = [];
        }
      }
      const entries = compareSongsWithRival(mySongs, parsed.songs);
      setVsTarget({
        mode: 'imported',
        rivalName: parsed.rivalName,
        rivalRating: parsed.rivalRating,
        importedEntries: entries,
      });
    } catch (err) {
      setSnackMsg(err instanceof Error ? err.message : 'Unable to read rival JSON file.');
    } finally {
      if (rivalFileInputRef.current) rivalFileInputRef.current.value = '';
    }
  };

  const favoriteCount = useMemo(() => friends.filter((f) => f.isFavorite).length, [friends]);
  const higherCount = useMemo(
    () => friends.filter((f) => f.rating > profile.rating).length,
    [friends, profile.rating]
  );
  const vsCount = useMemo(
    () => friends.filter((f) => (f.vsWins || 0) + (f.vsLosses || 0) > 0).length,
    [friends]
  );

  const visibleFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    return friends
      .filter((f) => {
        if (filter === 'favorites' && !f.isFavorite) return false;
        if (filter === 'higher' && f.rating <= profile.rating) return false;
        if (filter === 'vs' && (f.vsWins || 0) + (f.vsLosses || 0) === 0) return false;
        if (q) {
          const hay = `${f.name} ${f.title || ''} ${f.courseRank || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        let cmp = 0;
        if (sortBy === 'name') {
          cmp = a.name.localeCompare(b.name);
        } else if (sortBy === 'delta') {
          cmp = Math.abs(a.rating - profile.rating) - Math.abs(b.rating - profile.rating);
        } else if (sortBy === 'winrate') {
          const totA = (a.vsWins || 0) + (a.vsLosses || 0);
          const totB = (b.vsWins || 0) + (b.vsLosses || 0);
          const wrA = totA > 0 ? (a.vsWins || 0) / totA : -1;
          const wrB = totB > 0 ? (b.vsWins || 0) / totB : -1;
          cmp = wrA - wrB || a.rating - b.rating;
        } else {
          cmp = a.rating - b.rating;
        }
        return cmp * dir;
      });
  }, [friends, filter, sortBy, sortDir, query, profile.rating]);

  const handleCopyCode = async () => {
    if (!hasFriendCode) {
      setSnackMsg('Friend code is not available yet — try refreshing in Live Mode.');
      return;
    }
    try {
      await navigator.clipboard.writeText(pureFriendCode);
      setSnackMsg('Friend code copied to clipboard!');
    } catch {
      setSnackMsg(`Friend code: ${pureFriendCode}`);
    }
  };

  const handleShareCode = async () => {
    if (!hasFriendCode) {
      setSnackMsg('Friend code is not available yet — try refreshing in Live Mode.');
      return;
    }
    const shareText = `Add me (${profile.name} • ${profile.rating.toLocaleString()} RT) — Friend Code: ${pureFriendCode}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${profile.name} • Friend Code`,
          text: shareText,
        });
        return;
      } catch {
        // User cancelled or share unavailable — fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSnackMsg('Shareable friend code text copied!');
    } catch {
      setSnackMsg(shareText);
    }
  };

  return (
    <Stack spacing={3}>
      {/* Friend Code & Controls Card */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5, md: 3 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Friends &amp; Rivals
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {friends.length} friends • {higherCount} above your rating ({profile.rating.toLocaleString()} RT)
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Box
                sx={{
                  px: 1.8,
                  py: 0.8,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                  border: `1px solid ${theme.m3.outlineVariant}`,
                }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ mr: 1 }}>
                  MY FRIEND CODE
                </Typography>
                <Typography component="span" className="mono-num" fontWeight={800}>
                  {formatFriendCodeDisplay(profile.friendCode)}
                </Typography>
              </Box>
              <Button
                variant="contained"
                size="small"
                disabled={!hasFriendCode}
                startIcon={<ContentCopyRoundedIcon fontSize="small" />}
                onClick={handleCopyCode}
              >
                Copy
              </Button>
              <Button
                variant="outlined"
                size="small"
                disabled={!hasFriendCode}
                startIcon={<QrCode2RoundedIcon fontSize="small" />}
                onClick={() => setQrOpen(true)}
              >
                QR Code
              </Button>
              <Button
                variant="outlined"
                size="small"
                disabled={!hasFriendCode}
                startIcon={<ShareRoundedIcon fontSize="small" />}
                onClick={handleShareCode}
              >
                Share
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<UploadFileRoundedIcon fontSize="small" />}
                onClick={() => rivalFileInputRef.current?.click()}
              >
                Import Rival JSON
              </Button>
              <input
                ref={rivalFileInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => void handleImportRivalFile(e.target.files?.[0])}
              />
              <Button
                variant="outlined"
                size="small"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl('/maimai-mobile/friend/search/')}
                target="_blank"
                rel="noopener noreferrer"
              >
                Add on NET
              </Button>
            </Stack>
          </Stack>

          {/* Search + Sort Row */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.2}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            sx={{ mt: 2 }}
          >
            <TextField
              size="small"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends by name or title…"
              sx={{
                flex: 1,
                '& .MuiOutlinedInput-root': {
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                },
              }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                  endAdornment: query ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setQuery('')} aria-label="Clear friend search">
                        <CloseRoundedIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                },
              }}
            />

            <Stack direction="row" spacing={0.8} alignItems="center" sx={{ width: { xs: '100%', sm: 'auto' } }}>
              <FormControl size="small" sx={{ flex: 1, minWidth: { xs: 0, sm: 190 } }}>
                <InputLabel>Sort Friends</InputLabel>
                <Select
                  label="Sort Friends"
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value as FriendSort)}
                >
                  <MenuItem value="rating">Rating</MenuItem>
                  <MenuItem value="delta">Closest to Your Rating</MenuItem>
                  <MenuItem value="winrate">VS Win Rate</MenuItem>
                  <MenuItem value="name">Player Name</MenuItem>
                </Select>
              </FormControl>
              <Tooltip title={sortDir === 'desc' ? 'Descending' : 'Ascending'}>
                <IconButton
                  size="small"
                  aria-label="Toggle friend sort direction"
                  onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                  sx={{
                    height: 40,
                    width: 40,
                    borderRadius: 2.5,
                    border: `1px solid ${theme.m3.outlineVariant}`,
                    flexShrink: 0,
                  }}
                >
                  {sortDir === 'desc' ? (
                    <ArrowDownwardRoundedIcon fontSize="small" />
                  ) : (
                    <ArrowUpwardRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>

          {/* Filter Chips */}
          <Stack direction="row" spacing={0.9} flexWrap="wrap" useFlexGap sx={{ mt: 1.6 }}>
            <Chip
              label={`All (${friends.length})`}
              onClick={() => setFilter('all')}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: filter === 'all' ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: filter === 'all' ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
            <Chip
              icon={<StarRoundedIcon fontSize="small" sx={{ color: '#f59e0b !important' }} />}
              label={`Favorites (${favoriteCount})`}
              onClick={() => setFilter('favorites')}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: filter === 'favorites' ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: filter === 'favorites' ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
            <Chip
              icon={<TrendingUpRoundedIcon fontSize="small" />}
              label={`Higher Rating (${higherCount})`}
              onClick={() => setFilter('higher')}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: filter === 'higher' ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: filter === 'higher' ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
            <Chip
              icon={<SportsMmaRoundedIcon fontSize="small" />}
              label={`VS Played (${vsCount})`}
              onClick={() => setFilter('vs')}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: filter === 'vs' ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: filter === 'vs' ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
          </Stack>
        </CardContent>
      </Card>

      {/* Friends Grid */}
      {visibleFriends.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 4 }}>
          {friends.length === 0
            ? 'No friends found on your account yet. Use Add on NET to connect with friends!'
            : 'No friends match your current filter or search.'}
        </Alert>
      ) : (
        <Grid container spacing={2}>
          {visibleFriends.map((friend) => {
            const delta = friend.rating - profile.rating;
            const titleStyle = getTitleRarityColors(friend.titleRarity);
            const totalVs = (friend.vsWins || 0) + (friend.vsLosses || 0);
            const winPct = totalVs > 0 ? ((friend.vsWins || 0) / totalVs) * 100 : 50;

            return (
              <Grid key={friend.id} size={{ xs: 12, md: 6 }}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
                    <Stack direction="row" spacing={1.8} alignItems="center">
                      <Avatar
                        src={friend.iconUrl}
                        alt={friend.name}
                        sx={{
                          width: 54,
                          height: 54,
                          borderRadius: 4,
                          bgcolor: theme.m3.secondaryContainer,
                          color: theme.m3.onSecondaryContainer,
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {friend.name.slice(0, 2)}
                      </Avatar>

                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" spacing={0.8} alignItems="center">
                          <Typography variant="subtitle1" fontWeight={800} noWrap>
                            {friend.name}
                          </Typography>
                          {friend.isFavorite && (
                            <StarRoundedIcon sx={{ fontSize: 18, color: '#f59e0b', flexShrink: 0 }} />
                          )}
                        </Stack>
                        <Box
                          sx={{
                            display: 'inline-flex',
                            maxWidth: '100%',
                            px: 1,
                            py: 0.15,
                            mt: 0.4,
                            borderRadius: 999,
                            background: titleStyle.bg,
                            border: `1px solid ${titleStyle.border}`,
                          }}
                        >
                          <Typography variant="caption" fontWeight={700} noWrap>
                            {friend.title}
                          </Typography>
                        </Box>
                      </Box>

                      <Stack alignItems="flex-end" spacing={0.6} sx={{ flexShrink: 0 }}>
                        <RatingPlate rating={friend.rating} size="small" />
                        <Chip
                          size="small"
                          className="mono-num"
                          label={delta >= 0 ? `+${delta} vs you` : `${delta} vs you`}
                          sx={{
                            height: 20,
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            bgcolor:
                              delta >= 0
                                ? 'rgba(244, 63, 94, 0.14)'
                                : 'rgba(22, 163, 74, 0.14)',
                            color: delta >= 0 ? '#f43f5e' : 'success.main',
                          }}
                        />
                      </Stack>
                    </Stack>

                    {totalVs > 0 && (
                      <Box sx={{ mt: 2 }}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.4 }}>
                          <Typography variant="caption" fontWeight={700} color="success.main">
                            YOU WIN {friend.vsWins}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {friend.courseRank} • {friend.lastLogin}
                          </Typography>
                          <Typography variant="caption" fontWeight={700} sx={{ color: '#f43f5e' }}>
                            {friend.vsLosses} LOSS
                          </Typography>
                        </Stack>
                        <Box
                          sx={{
                            height: 6,
                            borderRadius: 999,
                            overflow: 'hidden',
                            display: 'flex',
                            bgcolor: theme.m3.surfaceContainerHighest,
                          }}
                        >
                          <Box sx={{ width: `${winPct}%`, bgcolor: '#16a34a' }} />
                          <Box sx={{ flex: 1, bgcolor: '#f43f5e' }} />
                        </Box>
                      </Box>
                    )}

                    {(friend.idx || friend.id) && (
                      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5 }}>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<SportsMmaRoundedIcon sx={{ fontSize: '16px !important' }} />}
                          onClick={() =>
                            setVsTarget({
                              mode: 'live-vs',
                              rivalName: friend.name,
                              rivalRating: friend.rating,
                              friendIdx: friend.idx || friend.id,
                            })
                          }
                          sx={{ minHeight: 32, borderRadius: 999, px: 1.4, fontSize: '0.76rem' }}
                        >
                          Compare Scores (VS)
                        </Button>
                      </Stack>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Friend Code QR Card Dialog */}
      <Dialog open={qrOpen} onClose={() => setQrOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ pr: 6 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <QrCode2RoundedIcon color="primary" />
            <Typography variant="h6" fontWeight={800}>
              Friend Code QR
            </Typography>
          </Stack>
          <IconButton
            aria-label="Close Friend Code QR dialog"
            onClick={() => setQrOpen(false)}
            sx={{ position: 'absolute', right: 12, top: 12 }}
          >
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack alignItems="center" spacing={2} sx={{ py: 1 }}>
            <Box textAlign="center">
              <Typography variant="subtitle1" fontWeight={800}>
                {profile.name}
              </Typography>
              <Typography variant="caption" color="text.secondary" className="mono-num">
                {profile.rating.toLocaleString()} RT
              </Typography>
            </Box>

            {qrMatrix && (
              <Box
                sx={{
                  p: 2,
                  borderRadius: 4,
                  bgcolor: '#ffffff',
                  border: `1px solid ${theme.m3.outlineVariant}`,
                  lineHeight: 0,
                }}
              >
                <svg
                  role="img"
                  aria-label={`QR code for friend code ${pureFriendCode}`}
                  width="212"
                  height="212"
                  viewBox={`0 0 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                  shapeRendering="crispEdges"
                >
                  <rect
                    x="0"
                    y="0"
                    width={qrMatrix.length + 8}
                    height={qrMatrix.length + 8}
                    fill="#ffffff"
                  />
                  {qrMatrix.map((row, r) =>
                    row.map((dark, c) =>
                      dark ? (
                        <rect key={`${r}-${c}`} x={c + 4} y={r + 4} width="1" height="1" fill="#0f172a" />
                      ) : null
                    )
                  )}
                </svg>
              </Box>
            )}

            <Typography variant="h6" className="mono-num" fontWeight={800} sx={{ letterSpacing: 1 }}>
              {formatFriendCodeDisplay(profile.friendCode)}
            </Typography>

            <Button
              variant="contained"
              startIcon={<ContentCopyRoundedIcon fontSize="small" />}
              onClick={handleCopyCode}
              fullWidth
            >
              Copy Friend Code
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      {/* Live Friend VS & Imported Rival Comparison Dialog */}
      <RivalCompareDialog
        open={Boolean(vsTarget)}
        onClose={() => setVsTarget(null)}
        mode={vsTarget?.mode || 'live-vs'}
        rivalName={vsTarget?.rivalName || ''}
        rivalRating={vsTarget?.rivalRating}
        friendIdx={vsTarget?.friendIdx}
        importedEntries={vsTarget?.importedEntries}
      />

      <Snackbar
        open={Boolean(snackMsg)}
        autoHideDuration={2400}
        onClose={() => setSnackMsg(null)}
        message={snackMsg || ''}
      />
    </Stack>
  );
}
