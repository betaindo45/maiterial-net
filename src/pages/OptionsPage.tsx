import { useEffect, useMemo, useState } from 'react';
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
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import SystemUpdateRoundedIcon from '@mui/icons-material/SystemUpdateRounded';
import GitHubIcon from '@mui/icons-material/GitHub';
import type {
  FavoriteSongItem,
  GameOptionItem,
  GameOptionsData,
  LiveProxyPageResult,
  MaimaiRouteInfo,
} from '../types/maimai';
import { getUpstreamUrl } from '../router/maimaiRoutes';
import { isNativeApp, maimaiApi } from '../services/api';
import { SongArtThumb } from '../components/RatingBadge';

interface OptionsPageProps {
  optionsData: GameOptionsData;
  routes: MaimaiRouteInfo[];
  showStartupCaution: boolean;
  onToggleStartupCaution: (show: boolean) => void;
  onSaveOptions: (values: Record<string, string>) => Promise<void>;
  onSavePlayerName: (userName: string, token?: string) => Promise<void>;
  onSaveFriendRegist: (userOption: string, token?: string) => Promise<void>;
  onRemoveFavorite: (fav: FavoriteSongItem) => Promise<void>;
  onNavigatePath: (path: string) => void;
  appVersion?: string;
  checkingUpdate?: boolean;
  onCheckForUpdates?: () => Promise<void>;
}

const OPTION_CATEGORIES: Array<'All' | GameOptionItem['category']> = [
  'All',
  'Preset',
  'Speed',
  'Game',
  'Display',
  'Design',
  'Sound',
];

export function OptionsPage({
  optionsData,
  routes,
  showStartupCaution,
  onToggleStartupCaution,
  onSaveOptions,
  onSavePlayerName,
  onSaveFriendRegist,
  onRemoveFavorite,
  onNavigatePath,
  appVersion,
  checkingUpdate,
  onCheckForUpdates,
}: OptionsPageProps) {
  const theme = useTheme();
  const [subTab, setSubTab] = useState<'cabinet' | 'favorites' | 'account' | 'routes'>('cabinet');
  const [optCategory, setOptCategory] = useState<'All' | GameOptionItem['category']>('All');
  const [values, setValues] = useState<Record<string, string>>({});
  const [playerName, setPlayerName] = useState(optionsData.playerName || '');
  const [friendSkip, setFriendSkip] = useState(optionsData.friendRegistSkip || '0');
  const [saving, setSaving] = useState(false);
  const [removingFavId, setRemovingFavId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'cabinet' }
    | { kind: 'playerName'; nextName: string }
    | { kind: 'removeFavorite'; fav: FavoriteSongItem }
    | null
  >(null);
  const [inspectPath, setInspectPath] = useState('/maimai-mobile/home/');
  const [proxyResult, setProxyResult] = useState<LiveProxyPageResult | null>(null);
  const [inspecting, setInspecting] = useState(false);

  useEffect(() => {
    const initial: Record<string, string> = {};
    for (const opt of optionsData.options) {
      initial[opt.key] = opt.value;
    }
    setValues(initial);
    if (optionsData.playerName !== undefined) setPlayerName(optionsData.playerName);
    if (optionsData.friendRegistSkip !== undefined) setFriendSkip(optionsData.friendRegistSkip);
  }, [optionsData]);

  const visibleOptions = useMemo(() => {
    if (optCategory === 'All') return optionsData.options;
    return optionsData.options.filter((o) => o.category === optCategory);
  }, [optionsData.options, optCategory]);

  const handleSaveCabinet = async () => {
    setSaving(true);
    try {
      await onSaveOptions(values);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveName = async () => {
    setSaving(true);
    try {
      await onSavePlayerName(playerName, optionsData.playerNameToken);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFriendSkip = async () => {
    setSaving(true);
    try {
      await onSaveFriendRegist(friendSkip, optionsData.friendRegistSkipToken);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveFav = async (fav: FavoriteSongItem) => {
    setRemovingFavId(fav.id);
    try {
      await onRemoveFavorite(fav);
    } finally {
      setRemovingFavId(null);
    }
  };

  const handleConfirmExecute = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;
    if (action.kind === 'cabinet') {
      await handleSaveCabinet();
    } else if (action.kind === 'playerName') {
      await handleSaveName();
    } else if (action.kind === 'removeFavorite') {
      await handleRemoveFav(action.fav);
    }
  };

  const handleInspectRoute = async (path: string) => {
    setInspectPath(path);
    setInspecting(true);
    try {
      const res = await maimaiApi.inspectProxyPage(path);
      setProxyResult(res);
    } finally {
      setInspecting(false);
    }
  };

  const favorites = optionsData.favoriteSongs || [];

  return (
    <Stack spacing={3}>
      {/* Header & Sub-Tabs */}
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
                Cabinet Options, Favorite Songs & Settings
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {isNativeApp() && onCheckForUpdates && (
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<SystemUpdateRoundedIcon fontSize="small" />}
                  disabled={checkingUpdate}
                  onClick={onCheckForUpdates}
                >
                  {checkingUpdate ? 'Checking…' : `Updates (v${appVersion || '1.0.0'})`}
                </Button>
              )}
              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl('/maimai-mobile/home/userOption/')}
                target="_blank"
                rel="noopener noreferrer"
              >
                /home/userOption/
              </Button>
            </Stack>
          </Stack>

          <Box sx={{ mt: 2.2, maxWidth: '100%' }}>
            <Tabs
              value={subTab}
              onChange={(_, v) => setSubTab(v)}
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
                value="cabinet"
                icon={<TuneRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Cabinet Options (${optionsData.options.length})`}
              />
              <Tab
                value="favorites"
                icon={<FavoriteRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Favorite Songs (${favorites.length})`}
              />
              <Tab
                value="account"
                icon={<PersonRoundedIcon fontSize="small" />}
                iconPosition="start"
                label="Player Name & Privacy"
              />
              <Tab
                value="routes"
                icon={<RouteRoundedIcon fontSize="small" />}
                iconPosition="start"
                label={`Route Inspector (${routes.length})`}
              />
            </Tabs>
          </Box>
        </CardContent>
      </Card>

      {/* Cabinet Game Options Tab */}
      {subTab === 'cabinet' && (
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
              sx={{ mb: 2 }}
            >
              <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
                {OPTION_CATEGORIES.map((cat) => (
                  <Chip
                    key={cat}
                    label={cat}
                    onClick={() => setOptCategory(cat)}
                    sx={{
                      borderRadius: 999,
                      fontWeight: 700,
                      bgcolor:
                        optCategory === cat
                          ? theme.m3.primaryContainer
                          : theme.m3.surfaceContainerHigh,
                      color:
                        optCategory === cat
                          ? theme.m3.onPrimaryContainer
                          : theme.m3.onSurfaceVariant,
                    }}
                  />
                ))}
              </Stack>

              <Button
                variant="contained"
                startIcon={<SaveRoundedIcon />}
                disabled={saving || optionsData.options.length === 0}
                onClick={() => setConfirmAction({ kind: 'cabinet' })}
                sx={{ flexShrink: 0 }}
              >
                {saving ? 'Saving…' : 'Save Cabinet Options'}
              </Button>
            </Stack>

            {visibleOptions.length === 0 ? (
              <Alert severity="info" sx={{ borderRadius: 3 }}>
                No cabinet option controls were found in this category.
              </Alert>
            ) : (
              <Grid container spacing={2}>
                {visibleOptions.map((opt) => (
                  <Grid key={opt.key} size={{ xs: 12, sm: 6 }}>
                    <Box
                      sx={{
                        p: 2,
                        borderRadius: 4,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: `1px solid ${theme.m3.outlineVariant}55`,
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                        <Typography variant="subtitle2" fontWeight={800}>
                          {opt.label}
                        </Typography>
                        <Chip
                          size="small"
                          label={opt.category}
                          sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }}
                        />
                      </Stack>

                      <FormControl fullWidth size="small">
                        <InputLabel>{opt.label}</InputLabel>
                        <Select
                          label={opt.label}
                          value={values[opt.key] ?? opt.value}
                          onChange={(e) =>
                            setValues((prev) => ({ ...prev, [opt.key]: String(e.target.value) }))
                          }
                        >
                          {opt.options.map((choice) => (
                            <MenuItem key={choice.value} value={choice.value}>
                              {choice.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>

                      {opt.description && (
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.9 }}>
                          {opt.description}
                        </Typography>
                      )}
                    </Box>
                  </Grid>
                ))}
              </Grid>
            )}
          </CardContent>
        </Card>
      )}

      {/* Favorite Songs Tab */}
      {subTab === 'favorites' && (
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
              sx={{ mb: 2.2 }}
            >
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  Registered Favorite Songs ({favorites.length})
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Synced from <code>/maimai-mobile/home/userOption/favorite/musicList</code> and enriched with official jackets
                </Typography>
              </Box>
              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl('/maimai-mobile/home/userOption/favorite/musicList')}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on NET
              </Button>
            </Stack>

            {favorites.length === 0 ? (
              <Alert severity="info" sx={{ borderRadius: 3 }}>
                No Favorite Songs registered yet. Add favorites from song detail pages on the official NET portal.
              </Alert>
            ) : (
              <Grid container spacing={1.8}>
                {favorites.map((fav) => (
                  <Grid key={fav.id} size={{ xs: 12, md: 6 }}>
                    <Box
                      sx={{
                        p: 1.6,
                        borderRadius: 4,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: `1px solid ${theme.m3.outlineVariant}55`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.6,
                      }}
                    >
                      <SongArtThumb
                        title={fav.title}
                        difficulty="Master"
                        jacketUrl={fav.jacketUrl}
                        size={52}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle2" fontWeight={800} noWrap>
                          {fav.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap display="block">
                          {fav.artist || fav.genre}
                          {fav.bpm ? ` • ${fav.bpm} BPM` : ''}
                          {fav.version ? ` • ${fav.version}` : ''}
                        </Typography>
                        <Chip
                          size="small"
                          label={fav.genre}
                          sx={{ mt: 0.5, height: 19, fontSize: '0.65rem', fontWeight: 700 }}
                        />
                      </Box>
                      <Tooltip title="Remove from Favorite Songs">
                        <IconButton
                          size="small"
                          color="error"
                          disabled={removingFavId === fav.id}
                          onClick={() => setConfirmAction({ kind: 'removeFavorite', fav })}
                          aria-label={`Remove ${fav.title} from favorites`}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Grid>
                ))}
              </Grid>
            )}
          </CardContent>
        </Card>
      )}

      {/* Player Name & Friend Registration Skip Tab */}
      {subTab === 'account' && (
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.8 }}>
                <Typography variant="h6" fontWeight={800} gutterBottom>
                  Change Player Name
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                  Synced with <code>/maimai-mobile/home/userOption/updateUserName/</code> (max 8 full-width characters)
                </Typography>
                <Stack spacing={2}>
                  <TextField
                    label="Player Name"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    fullWidth
                    size="small"
                  />
                  <Button
                    variant="contained"
                    startIcon={<SaveRoundedIcon />}
                    disabled={saving || !playerName.trim()}
                    onClick={() => setConfirmAction({ kind: 'playerName', nextName: playerName.trim() })}
                  >
                    Update Player Name
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.8 }}>
                <Typography variant="h6" fontWeight={800} gutterBottom>
                  Friend Registration Skip Setting
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                  Synced with <code>/maimai-mobile/home/userOption/updateUserFriendRegistOption/</code>
                </Typography>
                <Stack spacing={2}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Cabinet Friend Prompt</InputLabel>
                    <Select
                      label="Cabinet Friend Prompt"
                      value={friendSkip}
                      onChange={(e) => setFriendSkip(String(e.target.value))}
                    >
                      <MenuItem value="0">Don&apos;t Skip (Show prompt after multiplayer)</MenuItem>
                      <MenuItem value="1">Skip Friend Registration Screen</MenuItem>
                    </Select>
                  </FormControl>
                  <Button
                    variant="contained"
                    startIcon={<SaveRoundedIcon />}
                    disabled={saving}
                    onClick={handleSaveFriendSkip}
                  >
                    Save Setting
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <Card>
              <CardContent sx={{ p: 2.8 }}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={2}
                >
                  <Box>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.4 }}>
                      <GitHubIcon color="primary" fontSize="small" />
                      <Typography variant="h6" fontWeight={800}>
                        Maiterial Net • App Info &amp; Updates
                      </Typography>
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {isNativeApp() ? (
                        <>
                          Installed version:{' '}
                          <strong className="mono-num">v{appVersion || '1.0.0'}</strong> • Open-source
                          project on <code>betaindo45/maiterial-net</code>.
                        </>
                      ) : (
                        <>
                          Open-source Material You UI wrapper hosted at{' '}
                          <code>github.com/betaindo45/maiterial-net</code>.
                        </>
                      )}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
                    {isNativeApp() && onCheckForUpdates && (
                      <Button
                        variant="contained"
                        startIcon={<SystemUpdateRoundedIcon />}
                        disabled={checkingUpdate}
                        onClick={onCheckForUpdates}
                      >
                        {checkingUpdate ? 'Checking…' : 'Check for Updates'}
                      </Button>
                    )}
                    <Button
                      variant="outlined"
                      startIcon={<GitHubIcon />}
                      endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                      href="https://github.com/betaindo45/maiterial-net"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      GitHub Repo
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <Card>
              <CardContent sx={{ p: 2.8 }}>
                <Typography variant="h6" fontWeight={800} gutterBottom>
                  Unofficial Wrapper Caution Dialog
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  Controls whether the SEGA non-affiliation &amp; account risk caution is displayed whenever you open this web app.
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      checked={showStartupCaution}
                      onChange={(e) => onToggleStartupCaution(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="subtitle2" fontWeight={700}>
                      {showStartupCaution
                        ? 'Show unofficial wrapper caution on every visit'
                        : 'Startup caution hidden'}
                    </Typography>
                  }
                />
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {/* Official Route Map & Live Proxy Inspector Tab */}
      {subTab === 'routes' && (
        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.6 }}>
              <RouteRoundedIcon color="primary" />
              <Typography variant="h6" fontWeight={800}>
                Verified maimaidx-eng.com Route Architecture & Live Proxy Inspector
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.2 }}>
              Every route mirrors the verified <code>/maimai-mobile/</code> path hierarchy on the live website.
            </Typography>

            <Grid container spacing={1.5}>
              {routes.map((r) => (
                <Grid key={r.path} size={{ xs: 12, md: 6 }}>
                  <Box
                    sx={{
                      p: 1.8,
                      borderRadius: 4,
                      bgcolor: theme.m3.surfaceContainerLowest,
                      border: `1px solid ${theme.m3.outlineVariant}55`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 0.8,
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Typography variant="subtitle2" fontWeight={800}>
                        {r.title}
                      </Typography>
                      <Chip size="small" label={r.group} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }} />
                    </Stack>
                    <Typography variant="caption" className="mono-num" color="primary.main" fontWeight={700}>
                      {r.path}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {r.description}
                    </Typography>
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<PlayArrowRoundedIcon />}
                        onClick={() => onNavigatePath(r.path)}
                      >
                        Open View
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => handleInspectRoute(r.path)}
                        disabled={inspecting && inspectPath === r.path}
                      >
                        Proxy Probe
                      </Button>
                    </Stack>
                  </Box>
                </Grid>
              ))}
            </Grid>

            {proxyResult && (
              <Box
                sx={{
                  mt: 2.5,
                  p: 2.2,
                  borderRadius: 4,
                  bgcolor: theme.m3.surfaceContainerHigh,
                  border: `1px solid ${theme.m3.outlineVariant}66`,
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography variant="subtitle2" fontWeight={800}>
                    Proxy Probe Result: <code>{proxyResult.path}</code>
                  </Typography>
                  <Chip
                    size="small"
                    label={proxyResult.source === 'live' ? 'Live maimaidx-eng.com' : 'Demo Preview'}
                    color={proxyResult.source === 'live' ? 'success' : 'default'}
                  />
                </Stack>
                <Stack spacing={0.8}>
                  {proxyResult.textBlocks.slice(0, 6).map((blk, i) => (
                    <Typography key={i} variant="body2" color="text.secondary">
                      • {blk}
                    </Typography>
                  ))}
                </Stack>
              </Box>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          {confirmAction?.kind === 'removeFavorite'
            ? 'Remove Favorite Song?'
            : confirmAction?.kind === 'playerName'
              ? 'Update Player Name?'
              : 'Save Cabinet Game Options?'}
        </DialogTitle>
        <DialogContent>
          {confirmAction?.kind === 'removeFavorite' && (
            <Typography variant="body2" color="text.secondary">
              Remove <strong>{confirmAction.fav.title}</strong> from your registered Favorite Songs?
            </Typography>
          )}
          {confirmAction?.kind === 'playerName' && (
            <Typography variant="body2" color="text.secondary">
              Update your player name to <strong>{confirmAction.nextName}</strong>?
            </Typography>
          )}
          {confirmAction?.kind === 'cabinet' && (
            <Typography variant="body2" color="text.secondary">
              Sync all {optionsData.options.length} cabinet game options to your active player
              profile?
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.2 }}>
          <Button onClick={() => setConfirmAction(null)} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            color={confirmAction?.kind === 'removeFavorite' ? 'error' : 'primary'}
            onClick={handleConfirmExecute}
          >
            {confirmAction?.kind === 'removeFavorite'
              ? 'Remove'
              : confirmAction?.kind === 'playerName'
                ? 'Update Name'
                : 'Save Options'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
