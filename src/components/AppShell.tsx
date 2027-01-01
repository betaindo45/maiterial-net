import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  AppBar,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import NewspaperRoundedIcon from '@mui/icons-material/NewspaperRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import LibraryMusicRoundedIcon from '@mui/icons-material/LibraryMusicRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PhotoLibraryRoundedIcon from '@mui/icons-material/PhotoLibraryRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import PaletteRoundedIcon from '@mui/icons-material/PaletteRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import CloudDoneRoundedIcon from '@mui/icons-material/CloudDoneRounded';
import CloudOffRoundedIcon from '@mui/icons-material/CloudOffRounded';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import GitHubIcon from '@mui/icons-material/GitHub';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import type { NavSection } from '../router/maimaiRoutes';
import type { ServerId } from '../types/maimai';
import { useBackHandler } from '../native/backNavigation';
import { getBrandIconUrl, subscribeBrandIcon } from '../native/appUpdater';
import { formatRelativeSyncTime } from '../utils/offlineCache';

export type { NavSection };

const GITHUB_REPO_URL = 'https://github.com/betaindo45/maiterial-net';
const PULL_THRESHOLD_PX = 64;

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <DashboardRoundedIcon /> },
  { id: 'news', label: 'News', icon: <NewspaperRoundedIcon /> },
  { id: 'rating', label: 'B50 Rating', icon: <TrendingUpRoundedIcon /> },
  { id: 'songs', label: 'Songs', icon: <LibraryMusicRoundedIcon /> },
  { id: 'records', label: 'Recent', icon: <HistoryRoundedIcon /> },
  { id: 'album', label: 'Album', icon: <PhotoLibraryRoundedIcon /> },
  { id: 'events', label: 'Events', icon: <ExploreRoundedIcon /> },
  { id: 'shop', label: 'Shop', icon: <StorefrontRoundedIcon /> },
  { id: 'circle', label: 'Circle', icon: <GroupsRoundedIcon /> },
  { id: 'friends', label: 'Friends', icon: <GroupRoundedIcon /> },
  { id: 'collections', label: 'Collection', icon: <WorkspacePremiumRoundedIcon /> },
  { id: 'options', label: 'Options', icon: <TuneRoundedIcon /> },
];

const MOBILE_QUICK_ITEMS: Array<{ id: NavSection; label: string; icon: ReactNode }> = [
  { id: 'songs', label: 'Songs', icon: <LibraryMusicRoundedIcon /> },
  { id: 'records', label: 'Recent', icon: <HistoryRoundedIcon /> },
  { id: 'overview', label: 'Overview', icon: <DashboardRoundedIcon /> },
  { id: 'rating', label: 'B50', icon: <TrendingUpRoundedIcon /> },
  { id: 'album', label: 'Album', icon: <PhotoLibraryRoundedIcon /> },
];

interface AppShellProps {
  section: NavSection;
  currentPath: string;
  onChangeSection: (section: NavSection) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  isLive: boolean;
  activeServerId: ServerId;
  autoSwitch: boolean;
  playerName: string;
  mode: 'light' | 'dark';
  onToggleMode: () => void;
  onOpenThemeDrawer: () => void;
  onOpenConnect: () => void;
  onOpenServerSwitcher: () => void;
  onRefresh: () => void;
  onOpenFullSync: () => void;
  refreshing: boolean;
  fullSyncActive?: boolean;
  lastFullSyncAt?: string;
  children: ReactNode;
}

export function AppShell({
  section,
  currentPath,
  onChangeSection,
  globalSearch,
  onGlobalSearchChange,
  isLive,
  activeServerId,
  autoSwitch,
  playerName,
  mode,
  onToggleMode,
  onOpenThemeDrawer,
  onOpenConnect,
  onOpenServerSwitcher,
  onRefresh,
  onOpenFullSync,
  refreshing,
  fullSyncActive = false,
  lastFullSyncAt,
  children,
}: AppShellProps) {
  const theme = useTheme();
  const brandIconUrl = useSyncExternalStore(subscribeBrandIcon, getBrandIconUrl);
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const isTabletUp = useMediaQuery(theme.breakpoints.up('md'));
  const isSmallPhone = useMediaQuery(theme.breakpoints.down('sm'));
  const showInlineSearch = isTabletUp;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncMenuAnchor, setSyncMenuAnchor] = useState<HTMLElement | null>(null);
  const [searchPopupOpen, setSearchPopupOpen] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef<number | null>(null);
  const pullDistanceRef = useRef(0);

  useBackHandler(mobileMenuOpen, () => setMobileMenuOpen(false));
  useBackHandler(searchPopupOpen, () => setSearchPopupOpen(false));

  // Native-feeling pull-to-refresh gesture on touch devices when at top of page
  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (refreshing || fullSyncActive || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) return;
      pullStartYRef.current = e.touches[0].clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pullStartYRef.current === null || refreshing || fullSyncActive) return;
      if (window.scrollY > 2) {
        pullStartYRef.current = null;
        if (pullDistanceRef.current !== 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
        return;
      }
      const dy = e.touches[0].clientY - pullStartYRef.current;
      if (dy > 8) {
        const damped = Math.min(92, (dy - 8) * 0.45);
        pullDistanceRef.current = damped;
        setPullDistance(damped);
      } else if (pullDistanceRef.current !== 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    const onTouchEnd = () => {
      if (pullStartYRef.current === null) return;
      pullStartYRef.current = null;
      const dist = pullDistanceRef.current;
      pullDistanceRef.current = 0;
      setPullDistance(0);
      if (dist >= PULL_THRESHOLD_PX && !refreshing && !fullSyncActive) {
        onRefresh();
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [onRefresh, refreshing, fullSyncActive]);

  const railWidth = isDesktop ? 236 : isTabletUp ? 88 : 0;
  const QUICK_SEARCH_CHIPS = ['14+', '14', '13+', 'Re:MASTER', 'DX'];

  const handleSearchChange = (value: string) => {
    onGlobalSearchChange(value);
    if (value.trim() && section !== 'songs') {
      onChangeSection('songs');
    }
  };

  const renderNavList = (expanded: boolean, onSelect?: () => void) => (
    <Stack spacing={0.55} sx={{ flex: 1, overflowY: 'auto', pr: 0.3 }}>
      {NAV_ITEMS.map((item) => {
        const active = section === item.id;
        return (
          <Tooltip key={item.id} title={expanded ? '' : item.label} placement="right">
            <Box
              component="button"
              type="button"
              onClick={() => {
                onChangeSection(item.id);
                onSelect?.();
              }}
              sx={{
                appearance: 'none',
                border: 'none',
                cursor: 'pointer',
                fontFamily: 'inherit',
                display: 'flex',
                flexDirection: expanded ? 'row' : 'column',
                alignItems: 'center',
                justifyContent: expanded ? 'flex-start' : 'center',
                gap: expanded ? 1.5 : 0.3,
                px: expanded ? 2 : 0.5,
                py: expanded ? 1.05 : 0.7,
                borderRadius: 999,
                bgcolor: active ? theme.m3.secondaryContainer : 'transparent',
                color: active ? theme.m3.onSecondaryContainer : theme.m3.onSurfaceVariant,
                fontWeight: active ? 700 : 600,
                transition: 'background-color 150ms ease, color 150ms ease',
                '&:hover': {
                  bgcolor: active ? theme.m3.secondaryContainer : `${theme.m3.onSurface}0d`,
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center' }}>{item.icon}</Box>
              <Typography
                sx={{
                  fontSize: expanded ? '0.86rem' : '0.64rem',
                  fontWeight: active ? 700 : 600,
                  lineHeight: 1.1,
                }}
              >
                {item.label}
              </Typography>
            </Box>
          </Tooltip>
        );
      })}
    </Stack>
  );

  return (
    <Box
      sx={{
        display: 'flex',
        minHeight: '100vh',
        bgcolor: theme.m3.surface,
        color: theme.m3.onSurface,
      }}
    >
      {/* Material 3 Navigation Rail (Tablet) / Navigation Drawer (Desktop) */}
      {isTabletUp && (
        <Box
          component="nav"
          aria-label="Primary navigation"
          sx={{
            width: railWidth,
            flexShrink: 0,
            position: 'fixed',
            top: 0,
            bottom: 0,
            left: 0,
            zIndex: 1200,
            bgcolor: theme.m3.surfaceContainerLow,
            borderRight: `1px solid ${theme.m3.outlineVariant}55`,
            display: 'flex',
            flexDirection: 'column',
            px: isDesktop ? 1.5 : 1,
            py: 2,
          }}
        >
          {/* Brand Logo */}
          <Stack
            direction="row"
            spacing={1.2}
            alignItems="center"
            justifyContent={isDesktop ? 'flex-start' : 'center'}
            sx={{ px: isDesktop ? 1.5 : 0, mb: 2.2 }}
          >
            <Box
              component="img"
              src={brandIconUrl}
              alt="Derakkuma Maiterial Net logo"
              sx={{
                width: 42,
                height: 42,
                borderRadius: '50%',
                objectFit: 'contain',
                filter: 'drop-shadow(0 2px 6px rgba(14, 165, 233, 0.28))',
                flexShrink: 0,
              }}
            />
            {isDesktop && (
              <Box>
                <Typography variant="subtitle1" fontWeight={800} sx={{ lineHeight: 1.1 }}>
                  Maiterial Net
                </Typography>
              </Box>
            )}
          </Stack>

          {renderNavList(isDesktop)}

          {/* Bottom Connect Card */}
          <Box sx={{ mt: 1.5 }}>
            {isDesktop ? (
              <Box
                sx={{
                  p: 1.6,
                  borderRadius: 4,
                  bgcolor: theme.m3.surfaceContainerHigh,
                  border: `1px solid ${theme.m3.outlineVariant}55`,
                }}
              >
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  {isLive ? (
                    <CloudDoneRoundedIcon fontSize="small" color="success" />
                  ) : (
                    <CloudOffRoundedIcon fontSize="small" color="action" />
                  )}
                  <Typography variant="caption" fontWeight={700} noWrap>
                    {isLive ? `Live: ${playerName}` : 'Demo Sandbox'}
                  </Typography>
                </Stack>
                <Button
                  fullWidth
                  size="small"
                  variant={fullSyncActive ? 'contained' : 'outlined'}
                  startIcon={
                    <SyncRoundedIcon
                      fontSize="small"
                      sx={{
                        animation: fullSyncActive ? 'spin 1s linear infinite' : 'none',
                      }}
                    />
                  }
                  onClick={onOpenFullSync}
                  sx={{ mb: 0.75 }}
                >
                  {fullSyncActive ? 'Syncing Account…' : 'Full Account Sync'}
                </Button>
                <Button
                  fullWidth
                  size="small"
                  variant={isLive ? 'outlined' : 'contained'}
                  onClick={onOpenConnect}
                >
                  {isLive ? 'Account Settings' : 'Connect SEGA ID'}
                </Button>
                <Button
                  fullWidth
                  size="small"
                  variant="text"
                  startIcon={<GitHubIcon fontSize="small" />}
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ mt: 0.75, color: theme.m3.onSurfaceVariant }}
                >
                  GitHub Repository
                </Button>
              </Box>
            ) : (
              <Stack spacing={1} alignItems="center">
                <Tooltip title={fullSyncActive ? 'View Full Sync progress' : 'Full Account Sync'} placement="right">
                  <IconButton
                    onClick={onOpenFullSync}
                    aria-label="Full Account Sync"
                    sx={{
                      mx: 'auto',
                      display: 'flex',
                      bgcolor: fullSyncActive ? theme.m3.primaryContainer : theme.m3.surfaceContainerHigh,
                      color: fullSyncActive ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
                    }}
                  >
                    <SyncRoundedIcon
                      fontSize="small"
                      sx={{ animation: fullSyncActive ? 'spin 1s linear infinite' : 'none' }}
                    />
                  </IconButton>
                </Tooltip>
                <Tooltip title={isLive ? 'Connected Live' : 'Connect to maimaidx-eng.com'} placement="right">
                  <IconButton
                    onClick={onOpenConnect}
                    sx={{
                      mx: 'auto',
                      display: 'flex',
                      bgcolor: isLive ? 'success.main' : theme.m3.primaryContainer,
                      color: isLive ? '#fff' : theme.m3.onPrimaryContainer,
                    }}
                  >
                    {isLive ? <CloudDoneRoundedIcon /> : <CloudOffRoundedIcon />}
                  </IconButton>
                </Tooltip>
                <Tooltip title="GitHub Repository" placement="right">
                  <IconButton
                    component="a"
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open GitHub repository"
                    size="small"
                  >
                    <GitHubIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            )}
          </Box>
        </Box>
      )}

      {/* Mobile Full Navigation Drawer */}
      <Drawer
        anchor="left"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: 'min(290px, 84vw)', sm: 280 },
            bgcolor: theme.m3.surfaceContainerLow,
            px: 2,
            pt: 'calc(env(safe-area-inset-top, 0px) + 16px)',
            pb: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
            display: 'flex',
            flexDirection: 'column',
          },
        }}
      >
        <Stack direction="row" spacing={1.2} alignItems="center" justifyContent="space-between" sx={{ px: 1, mb: 1.5 }}>
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Box
              component="img"
              src={brandIconUrl}
              alt="Derakkuma Maiterial Net logo"
              sx={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'contain' }}
            />
            <Box>
              <Typography variant="subtitle1" fontWeight={800} sx={{ lineHeight: 1.1 }}>
                Maiterial Net
              </Typography>
            </Box>
          </Stack>
          <IconButton size="small" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>

        {renderNavList(true, () => setMobileMenuOpen(false))}

        <Divider sx={{ my: 1.5 }} />
        <Stack spacing={1}>
          <Button
            fullWidth
            size="small"
            variant={fullSyncActive ? 'contained' : 'outlined'}
            startIcon={<SyncRoundedIcon fontSize="small" />}
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenFullSync();
            }}
          >
            {fullSyncActive ? 'View Full Sync Progress' : 'Full Account Sync'}
          </Button>
          <Button
            fullWidth
            size="small"
            variant="outlined"
            startIcon={<PaletteRoundedIcon fontSize="small" />}
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenThemeDrawer();
            }}
          >
            Theme Colors
          </Button>
          <Button
            fullWidth
            size="small"
            variant="outlined"
            startIcon={<GitHubIcon fontSize="small" />}
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileMenuOpen(false)}
          >
            GitHub Repository
          </Button>
          <Button
            fullWidth
            size="small"
            variant={isLive ? 'outlined' : 'contained'}
            startIcon={isLive ? <CloudDoneRoundedIcon fontSize="small" /> : <CloudOffRoundedIcon fontSize="small" />}
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenConnect();
            }}
          >
            {isLive ? `Account: ${playerName}` : 'Connect SEGA ID'}
          </Button>
        </Stack>
      </Drawer>

      {/* Mobile / Narrow-Screen Search Popup Dialog */}
      <Dialog
        open={searchPopupOpen}
        onClose={() => setSearchPopupOpen(false)}
        fullWidth
        maxWidth="sm"
        sx={{
          '& .MuiDialog-container': {
            alignItems: 'flex-start',
            pt: { xs: 2, sm: 6 },
          },
        }}
        PaperProps={{
          sx: {
            m: { xs: 1.5, sm: 3 },
            width: { xs: 'calc(100% - 24px)', sm: '100%' },
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerHigh,
          },
        }}
      >
        <DialogContent sx={{ p: { xs: 1.75, sm: 2.25 } }}>
          <Stack spacing={1.5}>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="subtitle2" fontWeight={800}>
                Search Songs &amp; Charts
              </Typography>
              <IconButton
                size="small"
                onClick={() => setSearchPopupOpen(false)}
                aria-label="Close search popup"
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>

            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (globalSearch.trim() && section !== 'songs') {
                  onChangeSection('songs');
                }
                setSearchPopupOpen(false);
              }}
            >
              <TextField
                autoFocus
                fullWidth
                size="small"
                value={globalSearch}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search songs, romaji, aliases, artists, BPM…"
                sx={{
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
                    endAdornment: globalSearch ? (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          edge="end"
                          aria-label="Clear search"
                          onClick={() => onGlobalSearchChange('')}
                        >
                          <CloseRoundedIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : undefined,
                  },
                }}
              />
            </Box>

            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Quick:
              </Typography>
              {QUICK_SEARCH_CHIPS.map((q) => (
                <Chip
                  key={q}
                  size="small"
                  label={q}
                  onClick={() => {
                    handleSearchChange(q);
                    setSearchPopupOpen(false);
                  }}
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                  }}
                />
              ))}
            </Stack>
          </Stack>
        </DialogContent>
      </Dialog>

      {/* Main Content Area */}
      <Box
        sx={{
          flex: 1,
          ml: `${railWidth}px`,
          minWidth: 0,
          maxWidth: '100%',
          overflowX: 'clip',
          display: 'flex',
          flexDirection: 'column',
          pb: { xs: 11, md: 4 },
        }}
      >
        {/* Material 3 Top App Bar */}
        <AppBar
          position="sticky"
          color="transparent"
          elevation={0}
          sx={{
            pt: 'env(safe-area-inset-top)',
            bgcolor: `${theme.m3.surface}e6`,
            backdropFilter: 'blur(12px)',
            borderBottom: `1px solid ${theme.m3.outlineVariant}44`,
          }}
        >
          <Toolbar
            sx={{
              gap: { xs: 0.5, sm: 1, md: 1.2 },
              minHeight: { xs: 56, sm: 64, md: 70 },
              px: { xs: 1, sm: 2, md: 3 },
            }}
          >
            {!isTabletUp && (
              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
                <IconButton
                  size={isSmallPhone ? 'small' : 'medium'}
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open menu"
                >
                  <MenuRoundedIcon />
                </IconButton>
                <Box
                  component="img"
                  src={brandIconUrl}
                  alt="Maiterial Net"
                  onClick={() => onChangeSection('overview')}
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    objectFit: 'contain',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                />
              </Stack>
            )}

            {/* Inline Pill Search Bar on md+ screens; hidden on narrow/phone screens in favor of popup button */}
            {showInlineSearch && (
              <TextField
                size="small"
                value={globalSearch}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search songs, romaji, aliases, artists, BPM…"
                sx={{
                  flex: 1,
                  maxWidth: 440,
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 999,
                    bgcolor: theme.m3.surfaceContainerHigh,
                    '& fieldset': { borderColor: 'transparent' },
                    '&:hover fieldset': { borderColor: theme.m3.outlineVariant },
                    '&.Mui-focused fieldset': { borderColor: theme.palette.primary.main },
                  },
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon fontSize="small" color="action" />
                      </InputAdornment>
                    ),
                  },
                }}
              />
            )}

            <Box sx={{ flex: 1 }} />

            {/* Status & Utility Actions */}
            <Stack
              direction="row"
              spacing={{ xs: 0.4, sm: 0.75 }}
              alignItems="center"
              sx={{ flexShrink: 0 }}
            >
              {!showInlineSearch && (
                <Tooltip title="Search songs, artists, BPM, levels">
                  <IconButton
                    size={isSmallPhone ? 'small' : 'medium'}
                    onClick={() => setSearchPopupOpen(true)}
                    aria-label="Open search"
                    sx={{
                      bgcolor: globalSearch.trim()
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainerHigh,
                      color: globalSearch.trim()
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurfaceVariant,
                    }}
                  >
                    <Badge color="primary" variant="dot" invisible={!globalSearch.trim()}>
                      <SearchRoundedIcon fontSize="small" />
                    </Badge>
                  </IconButton>
                </Tooltip>
              )}

              <Tooltip title={`Switch server (Auto-Switch: ${autoSwitch ? 'ON' : 'OFF'})`}>
                <Chip
                  onClick={onOpenServerSwitcher}
                  icon={<DnsRoundedIcon sx={{ fontSize: 15 }} />}
                  label={
                    isSmallPhone
                      ? activeServerId.toUpperCase()
                      : `${activeServerId.toUpperCase()}${autoSwitch ? ' • Auto' : ''}`
                  }
                  size="small"
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
                    px: { xs: 0.25, sm: 0.5 },
                    height: { xs: 28, sm: 30 },
                    fontSize: { xs: '0.72rem', sm: '0.78rem' },
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                  }}
                />
              </Tooltip>

              <Chip
                onClick={onOpenConnect}
                icon={
                  isLive ? (
                    <CloudDoneRoundedIcon sx={{ fontSize: 15 }} />
                  ) : (
                    <CloudOffRoundedIcon sx={{ fontSize: 15 }} />
                  )
                }
                label={isSmallPhone ? (isLive ? 'Live' : 'Demo') : isLive ? 'Live NET' : 'Demo Mode'}
                size="small"
                sx={{
                  borderRadius: 999,
                  fontWeight: 700,
                  px: { xs: 0.25, sm: 0.6 },
                  height: { xs: 28, sm: 30 },
                  fontSize: { xs: '0.72rem', sm: '0.78rem' },
                  bgcolor: isLive ? 'rgba(22, 163, 74, 0.16)' : theme.m3.tertiaryContainer,
                  color: isLive ? 'success.main' : theme.m3.onTertiaryContainer,
                }}
              />

              <Tooltip title={fullSyncActive ? 'Full sync running — tap for progress' : 'Sync / Refresh data'}>
                <IconButton
                  size={isSmallPhone ? 'small' : 'medium'}
                  onClick={(e) => {
                    if (fullSyncActive) {
                      onOpenFullSync();
                    } else {
                      setSyncMenuAnchor(e.currentTarget);
                    }
                  }}
                  disabled={refreshing}
                  aria-label="Sync or refresh data"
                >
                  {fullSyncActive ? (
                    <SyncRoundedIcon
                      fontSize={isSmallPhone ? 'small' : 'medium'}
                      color="primary"
                      sx={{
                        animation: 'spin 1s linear infinite',
                        '@keyframes spin': {
                          from: { transform: 'rotate(0deg)' },
                          to: { transform: 'rotate(360deg)' },
                        },
                      }}
                    />
                  ) : (
                    <RefreshRoundedIcon
                      fontSize={isSmallPhone ? 'small' : 'medium'}
                      sx={{
                        animation: refreshing ? 'spin 1s linear infinite' : 'none',
                        '@keyframes spin': {
                          from: { transform: 'rotate(0deg)' },
                          to: { transform: 'rotate(360deg)' },
                        },
                      }}
                    />
                  )}
                </IconButton>
              </Tooltip>

              <Menu
                anchorEl={syncMenuAnchor}
                open={Boolean(syncMenuAnchor)}
                onClose={() => setSyncMenuAnchor(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              >
                <MenuItem
                  onClick={() => {
                    setSyncMenuAnchor(null);
                    onRefresh();
                  }}
                >
                  <ListItemIcon>
                    <RefreshRoundedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    primary="Quick Refresh"
                    secondary="Core profile + current tab"
                  />
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setSyncMenuAnchor(null);
                    onOpenFullSync();
                  }}
                >
                  <ListItemIcon>
                    <SyncRoundedIcon fontSize="small" color="primary" />
                  </ListItemIcon>
                  <ListItemText
                    primary="Full Account Sync…"
                    secondary={
                      lastFullSyncAt
                        ? `Last full sync ${formatRelativeSyncTime(lastFullSyncAt)}`
                        : 'All 11 sections + optional play counts'
                    }
                  />
                </MenuItem>
              </Menu>

              <Tooltip title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
                <IconButton
                  size={isSmallPhone ? 'small' : 'medium'}
                  onClick={onToggleMode}
                  aria-label="Toggle dark mode"
                >
                  {mode === 'dark' ? (
                    <LightModeRoundedIcon fontSize={isSmallPhone ? 'small' : 'medium'} />
                  ) : (
                    <DarkModeRoundedIcon fontSize={isSmallPhone ? 'small' : 'medium'} />
                  )}
                </IconButton>
              </Tooltip>

              <Tooltip title="Material You dynamic colors">
                <IconButton
                  onClick={onOpenThemeDrawer}
                  aria-label="Customize theme"
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  <PaletteRoundedIcon />
                </IconButton>
              </Tooltip>
            </Stack>
          </Toolbar>
        </AppBar>

        {/* Pull-to-Refresh Indicator */}
        {(pullDistance > 6 || refreshing) && (
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              overflow: 'hidden',
              height: refreshing ? 46 : Math.round(pullDistance * 0.72),
              transition: pullDistance === 0 ? 'height 180ms ease' : 'none',
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{
                px: 1.8,
                py: 0.6,
                borderRadius: 999,
                bgcolor: theme.m3.surfaceContainerHigh,
                border: `1px solid ${theme.m3.outlineVariant}66`,
                boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
              }}
            >
              {refreshing ? (
                <CircularProgress size={16} thickness={5} />
              ) : (
                <ArrowDownwardRoundedIcon
                  sx={{
                    fontSize: 16,
                    color:
                      pullDistance >= PULL_THRESHOLD_PX
                        ? theme.palette.primary.main
                        : theme.m3.onSurfaceVariant,
                    transform:
                      pullDistance >= PULL_THRESHOLD_PX ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 160ms ease',
                  }}
                />
              )}
              <Typography variant="caption" fontWeight={700} color="text.secondary">
                {refreshing
                  ? 'Syncing…'
                  : pullDistance >= PULL_THRESHOLD_PX
                    ? 'Release to refresh'
                    : 'Pull to refresh'}
              </Typography>
            </Stack>
          </Box>
        )}

        {/* Page Container */}
        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: 1380,
            mx: 'auto',
            px: { xs: 1.5, sm: 2.5, md: 3, lg: 4 },
            py: { xs: 1.75, sm: 2.5, md: 3.5 },
          }}
        >
          {children}
        </Box>
      </Box>

      {/* Mobile Material 3 Bottom Navigation Bar */}
      {!isTabletUp && (
        <Paper
          component="nav"
          aria-label="Mobile navigation"
          sx={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 1200,
            bgcolor: theme.m3.surfaceContainer,
            borderTop: `1px solid ${theme.m3.outlineVariant}66`,
            px: { xs: 0.5, sm: 1 },
            pt: 0.75,
            pb: 'max(8px, env(safe-area-inset-bottom))',
          }}
        >
          <Stack direction="row" justifyContent="space-around" alignItems="center">
            {MOBILE_QUICK_ITEMS.map((item) => {
              const active = section === item.id;
              return (
                <Box
                  key={item.id}
                  component="button"
                  type="button"
                  onClick={() => onChangeSection(item.id)}
                  sx={{
                    appearance: 'none',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.25,
                    color: active ? theme.m3.onSurface : theme.m3.onSurfaceVariant,
                    flex: 1,
                    minWidth: 0,
                    px: 0.25,
                  }}
                >
                  <Box
                    sx={{
                      px: { xs: 1.15, sm: 1.6 },
                      py: 0.35,
                      borderRadius: 999,
                      bgcolor: active ? theme.m3.secondaryContainer : 'transparent',
                      color: active ? theme.m3.onSecondaryContainer : 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {item.icon}
                  </Box>
                  <Typography sx={{ fontSize: '0.65rem', fontWeight: active ? 700 : 500 }} noWrap>
                    {item.label}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </Paper>
      )}
    </Box>
  );
}
