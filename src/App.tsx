import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CssBaseline,
  LinearProgress,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  ThemeProvider,
  Typography,
} from '@mui/material';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import { createM3Theme, type M3SeedId } from './theme/m3Theme';
import { AppShell } from './components/AppShell';
import { ConnectDialog } from './components/ConnectDialog';
import { CautionDialog, CAUTION_STORAGE_KEY } from './components/CautionDialog';
import { ServerSwitcherDialog } from './components/ServerSwitcherDialog';
import { ThemeDrawer } from './components/ThemeDrawer';
import { ScoreDetailSheet, type InspectableItem } from './components/ScoreDetailSheet';
import {
  FullSyncDialog,
  type FullSyncProgressState,
} from './components/FullSyncDialog';
import { UpdateDialog } from './components/UpdateDialog';
import {
  StartupSplash,
  STARTUP_ANIM_STORAGE_KEY,
  isStartupAnimationEnabled,
} from './components/StartupSplash';
import { NetAuthStatusDialog } from './components/NetAuthStatusDialog';
import {
  cancelActiveAuthFlow,
  setAuthProgress,
  subscribeAuthProgress,
  type AuthProgressState,
} from './services/authProgress';
import { OverviewPage } from './pages/OverviewPage';
import { NewsPage } from './pages/NewsPage';
import { RatingPage } from './pages/RatingPage';
import { SongsPage } from './pages/SongsPage';
import { RecordsPage } from './pages/RecordsPage';
import { AlbumPage } from './pages/AlbumPage';
import { EventsPage } from './pages/EventsPage';
import { ShopPage } from './pages/ShopPage';
import { CirclePage } from './pages/CirclePage';
import { FriendsPage } from './pages/FriendsPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { OptionsPage } from './pages/OptionsPage';
import {
  getBackendBaseUrl,
  isNativeApp,
  maimaiApi,
  setBackendBaseUrl,
  testBackendHealth,
} from './services/api';
import { setRootBackHandler, useBackHandler } from './native/backNavigation';
import {
  checkForAppUpdate,
  getInstalledAppVersion,
  type UpdateReleaseInfo,
} from './native/appUpdater';
import {
  clearLiveSnapshot,
  formatRelativeSyncTime,
  loadLiveSnapshot,
  saveLiveSnapshotPatch,
} from './utils/offlineCache';
import {
  clearProgressHistory,
  loadProgressHistory,
  recordProgressSnapshot,
  type PlayerProgressData,
} from './utils/progressHistory';
import {
  archiveLivePlayRecords,
  clearPlaylogArchive,
} from './utils/playlogArchive';
import {
  getAllPlayTimings,
  savePlayTiming,
} from './utils/sessionTimingCache';
import {
  getAllSongPlayCounts,
  saveSongPlayCount,
} from './utils/songPlayCountCache';
import {
  buildSongDetailSyncTargets,
  buildTimingSyncTargets,
  createInitialSyncSteps,
  estimateSyncDurationSec,
  formatEtaLabel,
  FULL_SYNC_SECTIONS,
  loadFullSyncPrefs,
  loadLastFullSyncMeta,
  saveFullSyncPrefs,
  saveLastFullSyncMeta,
  type FullSyncPreferences,
  type FullSyncRunMeta,
  type FullSyncStepId,
  type FullSyncStepState,
} from './utils/accountSync';
import {
  detectMaintenanceCause,
  type ActiveMaintenanceInfo,
} from './utils/maintenanceDetector';
import {
  CIRCLE_SUBTAB_PATH,
  EVENTS_SUBTAB_PATH,
  parseMaimaiPathname,
  SECTION_DEFAULT_PATH,
  type CircleSubTab,
  type EventsSubTab,
  type NavSection,
} from './router/maimaiRoutes';
import type {
  AlbumData,
  CircleData,
  CollectionItem,
  EventsData,
  FavoriteSongItem,
  FriendItem,
  GameOptionsData,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  ServerId,
  ServerState,
  ShopData,
  ShopItem,
  SongScore,
  TourMemberFormationData,
  TourMemberPreset,
} from './types/maimai';

export function App() {
  const [mode, setMode] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('mdxm_mode');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [seedId, setSeedId] = useState<M3SeedId>(() => {
    const saved = localStorage.getItem('mdxm_seed') as M3SeedId | null;
    return saved && ['sky', 'master', 'coral', 'emerald', 'amber'].includes(saved)
      ? saved
      : 'sky';
  });

  const theme = useMemo(() => createM3Theme(mode, seedId), [mode, seedId]);

  const initialRoute = useMemo(() => parseMaimaiPathname(window.location.pathname), []);
  const [section, setSection] = useState<NavSection>(initialRoute.section);
  const [currentPath, setCurrentPath] = useState<string>(initialRoute.canonicalPath);
  const [eventsTab, setEventsTab] = useState<EventsSubTab>(initialRoute.eventsTab || 'maps');
  const [circleTab, setCircleTab] = useState<CircleSubTab>(initialRoute.circleTab || 'overview');
  const [navAnim, setNavAnim] = useState<{ key: number; direction: 'forward' | 'back' | 'none' }>({
    key: 0,
    direction: 'none',
  });
  const currentPathRef = useRef<string>(initialRoute.canonicalPath);
  const pathHistoryRef = useRef<string[]>([initialRoute.canonicalPath]);
  const lastExitPromptAtRef = useRef<number>(0);

  const navigateToPath = useCallback(
    (
      rawPath: string,
      replace = false,
      recordHistory = true,
      direction: 'forward' | 'back' | 'none' = 'forward'
    ) => {
      const parsed = parseMaimaiPathname(rawPath);
      const changed = parsed.canonicalPath !== currentPathRef.current;
      currentPathRef.current = parsed.canonicalPath;
      setSection(parsed.section);
      setCurrentPath(parsed.canonicalPath);
      if (parsed.eventsTab) setEventsTab(parsed.eventsTab);
      if (parsed.circleTab) setCircleTab(parsed.circleTab);

      if (changed && direction !== 'none') {
        setNavAnim((prev) => ({ key: prev.key + 1, direction }));
        window.scrollTo({ top: 0, left: 0 });
      }

      if (recordHistory) {
        const stack = pathHistoryRef.current;
        if (replace && stack.length > 0) {
          stack[stack.length - 1] = parsed.canonicalPath;
        } else if (stack[stack.length - 1] !== parsed.canonicalPath) {
          stack.push(parsed.canonicalPath);
          if (stack.length > 50) stack.shift();
        }
      }

      if (window.location.pathname !== parsed.canonicalPath) {
        if (replace) {
          window.history.replaceState({}, '', parsed.canonicalPath);
        } else {
          window.history.pushState({}, '', parsed.canonicalPath);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (
      window.location.pathname === '/' ||
      !window.location.pathname.startsWith('/maimai-mobile/')
    ) {
      window.history.replaceState({}, '', initialRoute.canonicalPath);
    }

    const onPopState = () => {
      const parsed = parseMaimaiPathname(window.location.pathname);
      if (parsed.canonicalPath !== currentPathRef.current) {
        currentPathRef.current = parsed.canonicalPath;
        setNavAnim((prev) => ({ key: prev.key + 1, direction: 'back' }));
      }
      setSection(parsed.section);
      setCurrentPath(parsed.canonicalPath);
      if (parsed.eventsTab) setEventsTab(parsed.eventsTab);
      if (parsed.circleTab) setCircleTab(parsed.circleTab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialRoute.canonicalPath]);

  const handleChangeSection = useCallback(
    (nextSection: NavSection) => {
      navigateToPath(SECTION_DEFAULT_PATH[nextSection]);
    },
    [navigateToPath]
  );

  const handleEventsTabChange = useCallback(
    (tab: EventsSubTab) => {
      setEventsTab(tab);
      navigateToPath(EVENTS_SUBTAB_PATH[tab]);
    },
    [navigateToPath]
  );

  const handleCircleTabChange = useCallback(
    (tab: CircleSubTab) => {
      setCircleTab(tab);
      navigateToPath(CIRCLE_SUBTAB_PATH[tab]);
    },
    [navigateToPath]
  );

  const [globalSearch, setGlobalSearch] = useState('');
  const [focusSongSearchPending, setFocusSongSearchPending] = useState(false);

  const handleFocusSongSearch = useCallback(() => {
    if (section !== 'songs') {
      handleChangeSection('songs');
      setFocusSongSearchPending(true);
      return;
    }
    const existingInput = document.getElementById(
      'songs-inline-search-input'
    ) as HTMLInputElement | null;
    if (existingInput) {
      existingInput.focus({ preventScroll: true });
      existingInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setFocusSongSearchPending(true);
  }, [section, handleChangeSection]);

  const handleSongSearchFocusHandled = useCallback(() => {
    setFocusSongSearchPending(false);
  }, []);
  const [connectOpen, setConnectOpen] = useState(false);
  const [sessionExpiredPrompt, setSessionExpiredPrompt] = useState(false);
  const sessionExpiredPromptRef = useRef(false);
  const [serverDialogOpen, setServerDialogOpen] = useState(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [inspectItem, setInspectItem] = useState<InspectableItem | null>(null);
  const [showStartupCaution, setShowStartupCaution] = useState<boolean>(
    () => localStorage.getItem(CAUTION_STORAGE_KEY) !== '1'
  );
  const [cautionOpen, setCautionOpen] = useState<boolean>(
    () => localStorage.getItem(CAUTION_STORAGE_KEY) !== '1'
  );
  const [startupAnimEnabled, setStartupAnimEnabled] = useState<boolean>(() =>
    isStartupAnimationEnabled()
  );
  const [splashVisible, setSplashVisible] = useState<boolean>(() => isStartupAnimationEnabled());
  const [authProgress, setAuthProgressState] = useState<AuthProgressState | null>(null);
  const authCancelledRef = useRef(false);

  useEffect(() => {
    return subscribeAuthProgress(setAuthProgressState);
  }, []);

  const [loading, setLoading] = useState(true);
  const [appVersion, setAppVersion] = useState<string>('1.0.0');
  const [allowSelfUpdate, setAllowSelfUpdate] = useState<boolean>(() => !isNativeApp());
  const [updateRelease, setUpdateRelease] = useState<UpdateReleaseInfo | null>(null);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [offlineBanner, setOfflineBanner] = useState<{
    savedAt: string;
    reason?: string;
  } | null>(null);
  const [maintenanceBanner, setMaintenanceBanner] = useState<ActiveMaintenanceInfo | null>(null);
  const [progressHistory, setProgressHistory] = useState<PlayerProgressData>({
    playerName: 'PLAYER',
    snapshots: [],
    gains: [],
  });

  const checkLiveMaintenance = useCallback(async (region: 'intl' | 'jp') => {
    try {
      const newsRes = await maimaiApi.getNews(region);
      return detectMaintenanceCause(newsRes?.items || [], new Date(), region);
    } catch {
      return detectMaintenanceCause([], new Date(), region);
    }
  }, []);

  const restoreCachedLiveSnapshot = useCallback(async (reason: string): Promise<boolean> => {
    const cached = await loadLiveSnapshot();
    if (!cached?.profile || !cached?.rating) return false;
    setProfile(cached.profile);
    setRating(cached.rating);
    if (cached.records) {
      setRecords(cached.records);
      loadedSectionsRef.current.add('records');
    }
    if (cached.songs) {
      setSongs(cached.songs);
      loadedSectionsRef.current.add('songs');
    }
    if (cached.friends) {
      setFriends(cached.friends);
      loadedSectionsRef.current.add('friends');
    }
    if (cached.events) {
      setEvents(cached.events);
      loadedSectionsRef.current.add('events');
    }
    if (cached.album) {
      setAlbum(cached.album);
      loadedSectionsRef.current.add('album');
    }
    if (cached.shop) {
      setShop(cached.shop);
      loadedSectionsRef.current.add('shop');
    }
    if (cached.circle) {
      setCircle(cached.circle);
      loadedSectionsRef.current.add('circle');
    }
    if (cached.collections) {
      setCollections(cached.collections);
      setTourMembers(cached.tourMembers);
      loadedSectionsRef.current.add('collections');
    }
    if (cached.options) {
      setOptionsData(cached.options);
      loadedSectionsRef.current.add('options');
    }
    loadedSectionsRef.current.add('rating');
    setProgressHistory(loadProgressHistory(cached.profile.name));
    setOfflineBanner({
      savedAt: cached.savedAt,
      reason,
    });
    return true;
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkForAppUpdate({ manual: true });
      if (info?.hasUpdate) {
        setUpdateRelease(info);
        setUpdateDialogOpen(true);
      } else {
        setToast({
          message: `You're on the latest version (v${info?.currentVersion || appVersion}).`,
          severity: 'success',
        });
      }
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Unable to check for updates.',
        severity: 'warning',
      });
    } finally {
      setCheckingUpdate(false);
    }
  }, [appVersion]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    void getInstalledAppVersion().then((v) => {
      if (cancelled) return;
      setAppVersion(v.versionName);
      const canSelfUpdate = !isNativeApp() || v.allowSelfUpdate !== false;
      setAllowSelfUpdate(canSelfUpdate);
      if (isNativeApp() && canSelfUpdate) {
        timer = window.setTimeout(() => {
          void checkForAppUpdate({ manual: false })
            .then((info) => {
              if (!cancelled && info?.hasUpdate) {
                setUpdateRelease(info);
                setUpdateDialogOpen(true);
              }
            })
            .catch(() => {});
        }, 1800);
      }
    });
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  // Android hardware / gesture back button support for dialogs, drawers, and route history
  useBackHandler(cautionOpen, () => setCautionOpen(false));
  useBackHandler(serverDialogOpen, () => setServerDialogOpen(false));
  useBackHandler(themeDrawerOpen, () => setThemeDrawerOpen(false));
  useBackHandler(Boolean(inspectItem), () => setInspectItem(null));

  useEffect(() => {
    return setRootBackHandler(() => {
      const stack = pathHistoryRef.current;
      if (stack.length > 1) {
        stack.pop();
        const prevPath = stack[stack.length - 1];
        navigateToPath(prevPath, true, false, 'back');
        return true;
      }

      const homePath = SECTION_DEFAULT_PATH.overview;
      if (currentPath !== homePath) {
        pathHistoryRef.current = [homePath];
        navigateToPath(homePath, true, false, 'back');
        return true;
      }

      // Already on Overview root — require a second press within 2s to exit cleanly
      const now = Date.now();
      if (now - lastExitPromptAtRef.current < 2000) {
        return false;
      }
      lastExitPromptAtRef.current = now;
      setToast({ message: 'Press back again to exit Maiterial Net', severity: 'info' });
      return true;
    });
  }, [currentPath, navigateToPath]);
  const [refreshing, setRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [serverState, setServerState] = useState<ServerState | null>(null);
  const [quickBackendUrl, setQuickBackendUrl] = useState(() => getBackendBaseUrl());
  const [quickBackendBusy, setQuickBackendBusy] = useState(false);
  const [quickBackendError, setQuickBackendError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    severity: 'success' | 'info' | 'warning';
  } | null>(null);

  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [rating, setRating] = useState<RatingBreakdown | null>(null);
  const [songs, setSongs] = useState<SongScore[]>([]);
  const [records, setRecords] = useState<PlayRecord[]>([]);
  const [album, setAlbum] = useState<AlbumData | null>(null);
  const [events, setEvents] = useState<EventsData | null>(null);
  const [shop, setShop] = useState<ShopData | null>(null);
  const [circle, setCircle] = useState<CircleData | null>(null);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [tourMembers, setTourMembers] = useState<TourMemberFormationData | undefined>(undefined);
  const [optionsData, setOptionsData] = useState<GameOptionsData | null>(null);

  const favoriteTitles = useMemo(() => {
    const set = new Set<string>();
    for (const f of optionsData?.favoriteSongs || []) {
      if (f.title) set.add(f.title.trim().toLowerCase());
    }
    return set;
  }, [optionsData]);

  const knownSongs = useMemo(() => {
    const seen = new Set<string>();
    const merged: SongScore[] = [];
    const lists = [
      songs,
      rating?.newSongs || [],
      rating?.oldSongs || [],
      rating?.newCandidates || [],
      rating?.oldCandidates || [],
    ];
    for (const list of lists) {
      for (const s of list) {
        const key = `${s.title.normalize('NFKC').trim().toLowerCase()}::${s.chartType}::${s.difficulty}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(s);
        }
      }
    }
    return merged;
  }, [songs, rating]);

  const handleLoadFavorites = useCallback(async () => {
    try {
      const opts = await maimaiApi.getOptions();
      setOptionsData(opts);
      loadedSectionsRef.current.add('options');
    } catch {
      // ignore if session expired or unavailable
    }
  }, []);

  const handleFavoriteChanged = useCallback((title: string, nextFav: boolean) => {
    setOptionsData((prev) => {
      if (!prev) return prev;
      const key = title.trim().toLowerCase();
      const existing = prev.favoriteSongs || [];
      if (nextFav) {
        if (existing.some((f) => f.title.trim().toLowerCase() === key)) return prev;
        return {
          ...prev,
          favoriteSongs: [
            ...existing,
            { id: `fav-local-${Date.now()}`, title, genre: 'maimai' },
          ],
        };
      }
      return {
        ...prev,
        favoriteSongs: existing.filter((f) => f.title.trim().toLowerCase() !== key),
      };
    });
  }, []);

  const loadedSectionsRef = useRef<Set<NavSection>>(new Set());

  const triggerSessionExpiredPrompt = useCallback(() => {
    setIsLive(false);
    sessionExpiredPromptRef.current = true;
    setSessionExpiredPrompt(true);
    setConnectOpen(true);
  }, []);

  const resetPrivateState = useCallback(() => {
    loadedSectionsRef.current.clear();
    setSongs([]);
    setRecords([]);
    setAlbum(null);
    setEvents(null);
    setShop(null);
    setCircle(null);
    setFriends([]);
    setCollections([]);
    setTourMembers(undefined);
    setOptionsData(null);
    setInspectItem(null);
  }, []);

  // Lazy-load each section strictly on demand (polite browser-wrapper pattern — never bulk-scrapes SEGA!)
  const loadSectionData = useCallback(async (targetSection: NavSection, force = false) => {
    if (!force && loadedSectionsRef.current.has(targetSection)) return;

    try {
      if (targetSection === 'rating') {
        const res = await maimaiApi.getRating();
        setRating(res);
        loadedSectionsRef.current.add('rating');
        if (res.totalRating > 0 && profile?.source === 'live') {
          void saveLiveSnapshotPatch({ rating: res });
          setProgressHistory(recordProgressSnapshot(profile, res));
        }
      } else if (targetSection === 'songs') {
        const res = await maimaiApi.getSongs('all');
        setSongs(res.songs);
        loadedSectionsRef.current.add('songs');
        if (res.source === 'live' && res.songs.length > 0) {
          void saveLiveSnapshotPatch({ songs: res.songs });
        }
      } else if (targetSection === 'records') {
        const res = await maimaiApi.getRecords();
        setRecords(res.records);
        loadedSectionsRef.current.add('records');
        if (res.source === 'live' && res.records.length > 0) {
          void saveLiveSnapshotPatch({ records: res.records });
          if (profile?.name) {
            archiveLivePlayRecords(profile.name, res.records);
          }
        }
      } else if (targetSection === 'album') {
        const res = await maimaiApi.getAlbum();
        setAlbum(res);
        loadedSectionsRef.current.add('album');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({ album: res });
        }
      } else if (targetSection === 'events') {
        const res = await maimaiApi.getEvents();
        setEvents(res);
        loadedSectionsRef.current.add('events');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({ events: res });
        }
      } else if (targetSection === 'shop') {
        const res = await maimaiApi.getShop();
        setShop(res);
        loadedSectionsRef.current.add('shop');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({ shop: res });
        }
      } else if (targetSection === 'circle') {
        const res = await maimaiApi.getCircle();
        setCircle(res);
        loadedSectionsRef.current.add('circle');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({ circle: res });
        }
      } else if (targetSection === 'friends') {
        const res = await maimaiApi.getFriends();
        setFriends(res.friends);
        loadedSectionsRef.current.add('friends');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({ friends: res.friends });
        }
      } else if (targetSection === 'collections') {
        const res = await maimaiApi.getCollections();
        setCollections(res.collections);
        setTourMembers(res.tourMembers);
        loadedSectionsRef.current.add('collections');
        if (res.source === 'live') {
          void saveLiveSnapshotPatch({
            collections: res.collections,
            ...(res.tourMembers ? { tourMembers: res.tourMembers } : {}),
          });
        }
      } else if (targetSection === 'options') {
        const optsRes = await maimaiApi.getOptions();
        setOptionsData(optsRes);
        loadedSectionsRef.current.add('options');
        if (optsRes.source === 'live') {
          void saveLiveSnapshotPatch({ options: optsRes });
        }
      }
      } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        if (!authCancelledRef.current) triggerSessionExpiredPrompt();
      }
    }
  }, [triggerSessionExpiredPrompt, profile]);

  // Foreground keep-alive while Live Mode is active: prevents SEGA's ~15-30 min idle timeout
  useEffect(() => {
    if (!isLive) return;
    let lastPingAt = Date.now();
    const INTERVAL_MS = 10 * 60_000;
    const MIN_RESUME_GAP_MS = 8 * 60_000;

    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      lastPingAt = Date.now();
      void maimaiApi
        .keepaliveSession()
        .then((res) => {
          if (res?.expired && !authCancelledRef.current) {
            triggerSessionExpiredPrompt();
          }
        })
        .catch(() => {});
    };

    const timer = window.setInterval(ping, INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastPingAt >= MIN_RESUME_GAP_MS) {
        ping();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isLive, triggerSessionExpiredPrompt]);

  // Load ONLY the core profile + active tab on startup/refresh (never blasts SEGA with 10+ simultaneous tabs)
  const loadCoreData = useCallback(
    async (isManualRefresh = false, customToast?: string) => {
      if (isManualRefresh) {
        setRefreshing(true);
        await maimaiApi.clearCache().catch(() => {});
      } else {
        setLoading(true);
      }

      loadedSectionsRef.current.clear();
      authCancelledRef.current = false;
      let activeRegionForSync: 'intl' | 'jp' =
        serverState?.activeServerId === 'jp' ? 'jp' : 'intl';
      let wasOrIsLive = isLive || profile?.source === 'live';

      try {
        const [auth, srvState] = await Promise.all([
          maimaiApi.getAuthStatus(),
          maimaiApi.getServers(),
        ]);
        const liveNow = auth.authenticated && auth.mode === 'live';
        const wasLive = isLive || profile?.source === 'live';
        wasOrIsLive = wasLive || liveNow;
        activeRegionForSync = srvState.activeServerId === 'jp' ? 'jp' : 'intl';
        setServerState(srvState);

        // If the user was live and refreshed after getting kicked out (session already cleared server-side),
        // check for active SEGA NET maintenance before showing the re-login dialog.
        if (isManualRefresh && wasLive && !liveNow) {
          const maint = await checkLiveMaintenance(activeRegionForSync);
          if (maint) {
            setMaintenanceBanner(maint);
            await restoreCachedLiveSnapshot(maint.title);
            return;
          }
          triggerSessionExpiredPrompt();
          return;
        }
        setIsLive(liveNow);

        const activeSrv = srvState.servers.find((s) => s.id === srvState.activeServerId);
        if (!isManualRefresh && liveNow) {
          setAuthProgress({
            active: true,
            context: 'startup',
            phase: 'checking',
            message: 'Connecting to NET portal...',
            serverName: activeSrv?.name,
          });
        }

        let profileRes: PlayerProfile;
        try {
          profileRes = await maimaiApi.getProfile();
        } catch (err) {
          setAuthProgress(null);
          if (authCancelledRef.current || (err instanceof Error && err.message === 'SESSION_REVOKED')) {
            setIsLive(false);
            setMaintenanceBanner(null);
            return;
          }
          if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
            const maint = await checkLiveMaintenance(activeRegionForSync);
            if (maint) {
              setMaintenanceBanner(maint);
              await restoreCachedLiveSnapshot(maint.title);
              return;
            }
            triggerSessionExpiredPrompt();
            return;
          } else {
            throw err;
          }
        }
        setAuthProgress(null);
        if (!profileRes || typeof profileRes.name !== 'string') {
          throw new Error('BACKEND_NOT_CONFIGURED');
        }
        setOfflineBanner(null);
        setMaintenanceBanner(null);
        setProfile(profileRes);

        // On Overview, load only Rating + Recent (paced); for any other initial tab, load just that tab!
        const [ratingSettled, recordsSettled] = await Promise.allSettled([
          maimaiApi.getRating(),
          maimaiApi.getRecords(),
        ]);

        const subExpired =
          (ratingSettled.status === 'rejected' &&
            ratingSettled.reason instanceof Error &&
            ratingSettled.reason.message === 'SESSION_EXPIRED') ||
          (recordsSettled.status === 'rejected' &&
            recordsSettled.reason instanceof Error &&
            recordsSettled.reason.message === 'SESSION_EXPIRED');
        if (subExpired) {
          const maint = await checkLiveMaintenance(activeRegionForSync);
          if (maint) {
            setMaintenanceBanner(maint);
            await restoreCachedLiveSnapshot(maint.title);
            return;
          }
          triggerSessionExpiredPrompt();
          return;
        }

        const nextRating =
          ratingSettled.status === 'fulfilled' && Array.isArray(ratingSettled.value?.newSongs)
            ? ratingSettled.value
            : null;
        const nextRecords =
          recordsSettled.status === 'fulfilled' && Array.isArray(recordsSettled.value?.records)
            ? recordsSettled.value.records
            : null;

        if (nextRating) {
          setRating(nextRating);
          loadedSectionsRef.current.add('rating');
        }
        if (nextRecords) {
          setRecords(nextRecords);
          loadedSectionsRef.current.add('records');
        }

        if (profileRes.source === 'live') {
          void saveLiveSnapshotPatch({
            serverId: srvState.activeServerId,
            profile: profileRes,
            ...(nextRating ? { rating: nextRating } : {}),
            ...(nextRecords ? { records: nextRecords } : {}),
          });
          if (nextRecords && nextRecords.length > 0) {
            archiveLivePlayRecords(profileRes.name, nextRecords);
          }
          if (nextRating) {
            setProgressHistory(recordProgressSnapshot(profileRes, nextRating));
          } else {
            setProgressHistory(loadProgressHistory(profileRes.name));
          }
        } else {
          setProgressHistory(loadProgressHistory(profileRes.name));
        }

        if (
          ['songs', 'album', 'events', 'shop', 'circle', 'friends', 'collections', 'options'].includes(
            section
          )
        ) {
          await loadSectionData(section, true);
        }

        if (customToast) {
          setToast({ message: customToast, severity: 'success' });
        } else if (isManualRefresh) {
          setToast({
            message:
              profileRes.source === 'live'
                ? `Synced live data from ${srvState.activeServerId.toUpperCase()} for ${profileRes.name}`
                : 'Demo sandbox data refreshed',
            severity: 'success',
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'BACKEND_NOT_CONFIGURED') {
          setProfile(null);
          setRating(null);
        } else {
          const maint = wasOrIsLive ? await checkLiveMaintenance(activeRegionForSync) : null;
          setMaintenanceBanner(maint);

          // Automatically fall back to last synced Live snapshot if available (offline / SEGA maintenance)
          const restored = await restoreCachedLiveSnapshot(
            maint?.title || msg || 'No network connection or upstream maintenance'
          );
          if (!restored && !maint) {
            setToast({
              message: msg ? `Unable to sync: ${msg}` : 'Unable to sync with local backend.',
              severity: 'warning',
            });
          }
        }
      } finally {
        setAuthProgress(null);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      section,
      loadSectionData,
      isLive,
      profile?.source,
      serverState?.activeServerId,
      triggerSessionExpiredPrompt,
      checkLiveMaintenance,
      restoreCachedLiveSnapshot,
    ]
  );

  useEffect(() => {
    loadCoreData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loading) {
      loadSectionData(section, false);
    }
  }, [section, loading, loadSectionData]);

  const handleToggleMode = () => {
    setMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('mdxm_mode', next);
      return next;
    });
  };

  const handleChangeSeed = (seed: M3SeedId) => {
    setSeedId(seed);
    localStorage.setItem('mdxm_seed', seed);
  };

  const handleToggleStartupAnimation = (enabled: boolean) => {
    setStartupAnimEnabled(enabled);
    localStorage.setItem(STARTUP_ANIM_STORAGE_KEY, enabled ? '1' : '0');
  };

  const handleCancelAuthToDemo = useCallback(async () => {
    authCancelledRef.current = true;
    cancelActiveAuthFlow();
    if (!isNativeApp()) {
      await maimaiApi.logout().catch(() => {});
    }
    setSplashVisible(false);
    sessionExpiredPromptRef.current = false;
    setSessionExpiredPrompt(false);
    setIsLive(false);
    resetPrivateState();
    await loadCoreData(false);
    setToast({ message: 'Cancelled NET sign-in. Switched to Demo Sandbox.', severity: 'info' });
  }, [loadCoreData, resetPrivateState]);

  const handleSelectServer = async (
    serverId: ServerId,
    customOrigin?: string,
    autoSwitch?: boolean
  ) => {
    const res = await maimaiApi.selectServer({ serverId, customOrigin, autoSwitch });
    setServerState(res);
    setOfflineBanner(null);
    await clearLiveSnapshot();
    resetPrivateState();
    await loadCoreData(false, `Switched server to ${serverId.toUpperCase()}`);
  };

  const handleAutoSelectServer = async (customOrigin?: string) => {
    const res = await maimaiApi.autoSelectServer(customOrigin);
    setServerState(res);
    setOfflineBanner(null);
    await clearLiveSnapshot();
    resetPrivateState();
    await loadCoreData(false, res.reason);
  };

  const handleProbeServers = async (customOrigin?: string) => {
    const res = await maimaiApi.probeServers(customOrigin);
    setServerState(res);
    setToast({ message: 'Server health & latency updated.', severity: 'info' });
  };

  const handleExchangeShopItem = async (item: ShopItem) => {
    try {
      const res = await maimaiApi.exchangeShopItem({
        itemId: item.id,
        formAction: item.formAction,
        formFields: item.formFields,
      });
      const nextShop = await maimaiApi.getShop();
      setShop(nextShop);
      loadedSectionsRef.current.delete('events');
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Shop exchange failed.',
        severity: 'warning',
      });
    }
  };

  const handleVoteFesta = async (teamId: string) => {
    try {
      const res = await maimaiApi.voteCircleFesta(teamId);
      const nextCircle = await maimaiApi.getCircle();
      setCircle(nextCircle);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to update Festa vote.',
        severity: 'warning',
      });
    }
  };

  const handleSaveOptions = async (values: Record<string, string>) => {
    try {
      const res = await maimaiApi.updateOptions({
        values,
        formAction: optionsData?.formAction,
        hiddenFields: optionsData?.hiddenFields,
      });
      const nextOpts = await maimaiApi.getOptions();
      setOptionsData(nextOpts);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to save options.',
        severity: 'warning',
      });
    }
  };

  const handleSavePlayerName = async (userName: string, token?: string) => {
    try {
      const res = await maimaiApi.updatePlayerName({ userName, token });
      const [nextOpts, nextProfile] = await Promise.all([
        maimaiApi.getOptions(),
        maimaiApi.getProfile(),
      ]);
      setOptionsData(nextOpts);
      setProfile(nextProfile);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to update Player Name.',
        severity: 'warning',
      });
    }
  };

  const handleSaveFriendRegist = async (userOption: string, token?: string) => {
    try {
      const res = await maimaiApi.updateFriendRegistSkip({ userOption, token });
      const nextOpts = await maimaiApi.getOptions();
      setOptionsData(nextOpts);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to save setting.',
        severity: 'warning',
      });
    }
  };

  const handleRemoveFavorite = async (fav: FavoriteSongItem) => {
    try {
      const res = await maimaiApi.removeFavoriteSong({
        id: fav.id,
        orderId: fav.orderId,
        musicId: fav.musicId,
        token: fav.token,
        removeAction: fav.removeAction,
      });
      const nextOpts = await maimaiApi.getOptions();
      setOptionsData(nextOpts);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to remove favorite song.',
        severity: 'warning',
      });
    }
  };

  const handleEquipCollection = async (item: CollectionItem) => {
    try {
      const res = await maimaiApi.equipCollection({
        id: item.id,
        category: item.category,
        idx: item.idx,
        token: item.token,
        formAction: item.formAction,
      });
      const nextCols = await maimaiApi.getCollections();
      setCollections(nextCols.collections);
      setTourMembers(nextCols.tourMembers);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        triggerSessionExpiredPrompt();
        return;
      }
      setToast({
        message: err instanceof Error ? err.message : 'Failed to equip item.',
        severity: 'warning',
      });
    }
  };

  const handleActivateTourPreset = async (preset: TourMemberPreset) => {
    try {
      const res = await maimaiApi.equipCollection({
        id: preset.id,
        category: 'Tour Preset',
        idx: preset.idx,
        token: preset.token,
        formAction: preset.formAction,
      });
      const nextCols = await maimaiApi.getCollections();
      setCollections(nextCols.collections);
      setTourMembers(nextCols.tourMembers);
      setToast({ message: res.message, severity: 'success' });
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        triggerSessionExpiredPrompt();
        return;
      }
      setToast({
        message: err instanceof Error ? err.message : 'Failed to switch tour member preset.',
        severity: 'warning',
      });
    }
  };

  const handleCloseConnectDialog = useCallback(() => {
    setConnectOpen(false);
    if (sessionExpiredPromptRef.current) {
      sessionExpiredPromptRef.current = false;
      setSessionExpiredPrompt(false);
      setOfflineBanner(null);
      void clearLiveSnapshot();
      resetPrivateState();
      void loadCoreData(false, 'Switched to Demo Sandbox mode.');
    }
  }, [resetPrivateState, loadCoreData]);

  useBackHandler(connectOpen, handleCloseConnectDialog);

  const [fullSyncDialogOpen, setFullSyncDialogOpen] = useState(false);
  const fullSyncDialogOpenRef = useRef(false);
  fullSyncDialogOpenRef.current = fullSyncDialogOpen;

  const [fullSyncPrefs, setFullSyncPrefs] = useState<FullSyncPreferences>(() => loadFullSyncPrefs());
  const [liveFullSyncMeta, setLiveFullSyncMeta] = useState<FullSyncRunMeta | null>(() =>
    loadLastFullSyncMeta()
  );
  const [demoFullSyncMeta, setDemoFullSyncMeta] = useState<FullSyncRunMeta | null>(null);
  const [fullSyncProgress, setFullSyncProgress] = useState<FullSyncProgressState>(() => ({
    phase: 'idle',
    steps: createInitialSyncSteps(loadFullSyncPrefs()),
    activeLabel: '',
    progressPct: 0,
    etaSec: 0,
    sectionsSynced: 0,
    timingSynced: 0,
    songDetailsSynced: 0,
    failedCount: 0,
  }));
  const fullSyncCancelRef = useRef(false);
  const fullSyncRunningRef = useRef(false);

  const activeFullSyncMeta = isLive ? liveFullSyncMeta : demoFullSyncMeta;

  const handleChangeFullSyncPrefs = useCallback((next: FullSyncPreferences) => {
    setFullSyncPrefs(next);
    saveFullSyncPrefs(next);
  }, []);

  const estimatedTimingTargets = useMemo(() => {
    if (!fullSyncPrefs.includeTiming || records.length === 0) return 0;
    return buildTimingSyncTargets(records, getAllPlayTimings(), fullSyncPrefs.forceRefreshCached)
      .length;
  }, [fullSyncPrefs.includeTiming, fullSyncPrefs.forceRefreshCached, records]);

  const estimatedSongTargets = useMemo(() => {
    if (fullSyncPrefs.playCountsScope === 'off') return 0;
    return buildSongDetailSyncTargets({
      scope: fullSyncPrefs.playCountsScope,
      songs: knownSongs,
      rating,
      records,
      playCountCache: getAllSongPlayCounts(isLive ? 'live' : 'demo'),
      forceRefresh: fullSyncPrefs.forceRefreshCached,
    }).length;
  }, [
    fullSyncPrefs.playCountsScope,
    fullSyncPrefs.forceRefreshCached,
    knownSongs,
    rating,
    records,
    isLive,
  ]);

  const handleOpenFullSync = useCallback(() => {
    if (!fullSyncRunningRef.current && fullSyncProgress.phase !== 'running') {
      setFullSyncProgress((prev) =>
        prev.phase === 'idle'
          ? { ...prev, steps: createInitialSyncSteps(fullSyncPrefs) }
          : prev
      );
    }
    setFullSyncDialogOpen(true);
  }, [fullSyncPrefs, fullSyncProgress.phase]);

  const handleResetFullSyncToConfig = useCallback(() => {
    if (fullSyncRunningRef.current) return;
    setFullSyncProgress({
      phase: 'idle',
      steps: createInitialSyncSteps(fullSyncPrefs),
      activeLabel: '',
      progressPct: 0,
      etaSec: 0,
      sectionsSynced: 0,
      timingSynced: 0,
      songDetailsSynced: 0,
      failedCount: 0,
    });
  }, [fullSyncPrefs]);

  const handleCloseFullSyncDialog = useCallback(() => {
    setFullSyncDialogOpen(false);
    if (!fullSyncRunningRef.current) {
      setFullSyncProgress((prev) =>
        prev.phase === 'completed' || prev.phase === 'cancelled'
          ? {
              phase: 'idle',
              steps: createInitialSyncSteps(fullSyncPrefs),
              activeLabel: '',
              progressPct: 0,
              etaSec: 0,
              sectionsSynced: 0,
              timingSynced: 0,
              songDetailsSynced: 0,
              failedCount: 0,
            }
          : prev
      );
    }
  }, [fullSyncPrefs]);

  const handleCancelFullSync = useCallback(() => {
    fullSyncCancelRef.current = true;
    setFullSyncProgress((prev) =>
      prev.phase === 'running' ? { ...prev, activeLabel: 'Cancelling after current request…' } : prev
    );
  }, []);

  const runFullAccountSync = useCallback(
    async (retryOnlyStepIds?: Set<FullSyncStepId>) => {
      if (fullSyncRunningRef.current) return;
      fullSyncRunningRef.current = true;
      fullSyncCancelRef.current = false;

      const isRetry = Boolean(retryOnlyStepIds && retryOnlyStepIds.size > 0);
      const prefs = fullSyncPrefs;
      const baseSteps: FullSyncStepState[] = isRetry
        ? fullSyncProgress.steps.map((s) =>
            retryOnlyStepIds!.has(s.id)
              ? { ...s, status: 'pending', error: undefined, detail: undefined, done: undefined, total: undefined }
              : s
          )
        : createInitialSyncSteps(prefs);

      const stepsRef: FullSyncStepState[] = baseSteps.map((s) => ({ ...s }));
      let sectionsSynced = isRetry
        ? stepsRef.filter(
            (s) => FULL_SYNC_SECTIONS.some((sec) => sec.id === s.id) && s.status === 'done'
          ).length
        : 0;
      let timingSynced = isRetry && !retryOnlyStepIds?.has('timing') ? fullSyncProgress.timingSynced : 0;
      let songDetailsSynced =
        isRetry && !retryOnlyStepIds?.has('song_details') ? fullSyncProgress.songDetailsSynced : 0;

      const countFailed = () => stepsRef.filter((s) => s.status === 'failed').length;

      let totalUnits = stepsRef.filter((s) => s.status === 'pending').length;
      let completedUnits = 0;

      const sleep = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms));

      const pushProgress = (
        phase: FullSyncProgressState['phase'],
        activeLabel: string,
        remainingSec: number,
        notice?: string
      ) => {
        const pct = totalUnits > 0 ? Math.min(100, (completedUnits / totalUnits) * 100) : 100;
        setFullSyncProgress({
          phase,
          steps: stepsRef.map((s) => ({ ...s })),
          activeLabel,
          progressPct: phase === 'completed' ? 100 : pct,
          etaSec: phase === 'running' ? remainingSec : 0,
          sectionsSynced,
          timingSynced,
          songDetailsSynced,
          failedCount: countFailed(),
          notice,
        });
      };

      const setStep = (id: FullSyncStepId, patch: Partial<FullSyncStepState>) => {
        const target = stepsRef.find((s) => s.id === id);
        if (target) Object.assign(target, patch);
      };

      let liveMode = isLive;
      let activeRegion: 'intl' | 'jp' = serverState?.activeServerId === 'jp' ? 'jp' : 'intl';
      let activeSrvId: ServerId = serverState?.activeServerId || 'intl';
      let syncedProfile: PlayerProfile | null = profile;
      let syncedRating: RatingBreakdown | null = rating;
      let syncedRecords: PlayRecord[] = records;
      let syncedSongs: SongScore[] = songs;

      const remainingPendingSections = () =>
        stepsRef.filter(
          (s) =>
            FULL_SYNC_SECTIONS.some((sec) => sec.id === s.id) &&
            (s.status === 'pending' || s.status === 'running')
        ).length;

      const handleSessionExpiredDuringSync = async () => {
        const maint = await checkLiveMaintenance(activeRegion);
        if (maint) {
          setMaintenanceBanner(maint);
          await restoreCachedLiveSnapshot(maint.title);
          pushProgress(
            'cancelled',
            'Paused for SEGA maintenance',
            0,
            `${maint.title}. Partial sync progress was saved.`
          );
          return;
        }
        triggerSessionExpiredPrompt();
        pushProgress(
          'cancelled',
          'Session expired',
          0,
          'Your SEGA NET session expired mid-sync. Everything synced so far was saved; reconnect and re-run to resume.'
        );
      };

      pushProgress(
        'running',
        'Preparing full account sync…',
        estimateSyncDurationSec({
          pendingSections: remainingPendingSections(),
          timingTargets: prefs.includeTiming ? estimatedTimingTargets : 0,
          songTargets: prefs.playCountsScope !== 'off' ? estimatedSongTargets : 0,
          isDemo: !liveMode,
        })
      );

      try {
        const [auth, srvState] = await Promise.all([
          maimaiApi.getAuthStatus(),
          maimaiApi.getServers(),
        ]);
        const wasLive = isLive || profile?.source === 'live';
        liveMode = auth.authenticated && auth.mode === 'live';
        activeRegion = srvState.activeServerId === 'jp' ? 'jp' : 'intl';
        activeSrvId = srvState.activeServerId;
        setServerState(srvState);

        if (wasLive && !liveMode) {
          await handleSessionExpiredDuringSync();
          return;
        }
        setIsLive(liveMode);

        if (!isRetry) {
          await maimaiApi.clearCache().catch(() => {});
          loadedSectionsRef.current.clear();
        }

        const sectionRunners: Array<{
          id: FullSyncStepId;
          run: () => Promise<string>;
        }> = [
          {
            id: 'profile',
            run: async () => {
              const res = await maimaiApi.getProfile();
              if (!res || typeof res.name !== 'string') throw new Error('Invalid profile response');
              syncedProfile = res;
              setProfile(res);
              setOfflineBanner(null);
              setMaintenanceBanner(null);
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ serverId: activeSrvId, profile: res });
              }
              return res.name;
            },
          },
          {
            id: 'rating',
            run: async () => {
              const res = await maimaiApi.getRating();
              syncedRating = res;
              setRating(res);
              loadedSectionsRef.current.add('rating');
              if (liveMode && res.totalRating > 0 && syncedProfile) {
                void saveLiveSnapshotPatch({ rating: res });
                setProgressHistory(recordProgressSnapshot(syncedProfile, res));
              }
              return `${res.totalRating.toLocaleString()} RT`;
            },
          },
          {
            id: 'records',
            run: async () => {
              const res = await maimaiApi.getRecords();
              syncedRecords = res.records;
              setRecords(res.records);
              loadedSectionsRef.current.add('records');
              if (res.source === 'live' && res.records.length > 0) {
                void saveLiveSnapshotPatch({ records: res.records });
                if (syncedProfile?.name) {
                  archiveLivePlayRecords(syncedProfile.name, res.records);
                }
              }
              return `${res.records.length} plays`;
            },
          },
          {
            id: 'songs',
            run: async () => {
              const res = await maimaiApi.getSongs('all');
              syncedSongs = res.songs;
              setSongs(res.songs);
              loadedSectionsRef.current.add('songs');
              if (res.source === 'live' && res.songs.length > 0) {
                void saveLiveSnapshotPatch({ songs: res.songs });
              }
              return `${res.songs.length} charts`;
            },
          },
          {
            id: 'events',
            run: async () => {
              const res = await maimaiApi.getEvents();
              setEvents(res);
              loadedSectionsRef.current.add('events');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ events: res });
              }
              return `${res.maps.length} maps`;
            },
          },
          {
            id: 'album',
            run: async () => {
              const res = await maimaiApi.getAlbum();
              setAlbum(res);
              loadedSectionsRef.current.add('album');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ album: res });
              }
              return `${res.photos.length} photos`;
            },
          },
          {
            id: 'shop',
            run: async () => {
              const res = await maimaiApi.getShop();
              setShop(res);
              loadedSectionsRef.current.add('shop');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ shop: res });
              }
              return `${res.maiMiles.toLocaleString()} miles`;
            },
          },
          {
            id: 'circle',
            run: async () => {
              const res = await maimaiApi.getCircle();
              setCircle(res);
              loadedSectionsRef.current.add('circle');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ circle: res });
              }
              return res.circleName || 'Loaded';
            },
          },
          {
            id: 'friends',
            run: async () => {
              const res = await maimaiApi.getFriends();
              setFriends(res.friends);
              loadedSectionsRef.current.add('friends');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ friends: res.friends });
              }
              return `${res.friends.length} friends`;
            },
          },
          {
            id: 'collections',
            run: async () => {
              const res = await maimaiApi.getCollections();
              setCollections(res.collections);
              setTourMembers(res.tourMembers);
              loadedSectionsRef.current.add('collections');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({
                  collections: res.collections,
                  ...(res.tourMembers ? { tourMembers: res.tourMembers } : {}),
                });
              }
              return `${res.collections.length} items`;
            },
          },
          {
            id: 'options',
            run: async () => {
              const res = await maimaiApi.getOptions();
              setOptionsData(res);
              loadedSectionsRef.current.add('options');
              if (res.source === 'live') {
                void saveLiveSnapshotPatch({ options: res });
              }
              return `${res.favoriteSongs?.length || 0} favorites`;
            },
          },
        ];

        for (const sec of sectionRunners) {
          const stepState = stepsRef.find((s) => s.id === sec.id);
          if (!stepState || stepState.status !== 'pending') continue;
          if (fullSyncCancelRef.current) break;

          setStep(sec.id, { status: 'running', error: undefined });
          pushProgress(
            'running',
            `Syncing ${stepState.label}…`,
            estimateSyncDurationSec({
              pendingSections: remainingPendingSections(),
              timingTargets: prefs.includeTiming ? estimatedTimingTargets : 0,
              songTargets: prefs.playCountsScope !== 'off' ? estimatedSongTargets : 0,
              isDemo: !liveMode,
            })
          );

          try {
            const detail = await sec.run();
            setStep(sec.id, { status: 'done', detail });
            sectionsSynced += 1;
          } catch (err) {
            if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
              setStep(sec.id, { status: 'failed', error: 'Session expired' });
              await handleSessionExpiredDuringSync();
              return;
            }
            const msg = err instanceof Error ? err.message : 'Unable to sync section';
            setStep(sec.id, { status: 'failed', error: msg });
          }

          completedUnits += 1;
          pushProgress(
            'running',
            `Synced ${stepState.label}`,
            estimateSyncDurationSec({
              pendingSections: remainingPendingSections(),
              timingTargets: prefs.includeTiming ? estimatedTimingTargets : 0,
              songTargets: prefs.playCountsScope !== 'off' ? estimatedSongTargets : 0,
              isDemo: !liveMode,
            })
          );

          if (liveMode && !fullSyncCancelRef.current) {
            await sleep(200);
          }
        }

        // Deep Stage 1: Playlog FAST/LATE Timing
        const timingStep = stepsRef.find((s) => s.id === 'timing');
        if (!fullSyncCancelRef.current && timingStep && timingStep.status === 'pending') {
          const timingTargets = buildTimingSyncTargets(
            syncedRecords,
            getAllPlayTimings(),
            prefs.forceRefreshCached
          );

          if (timingTargets.length === 0) {
            setStep('timing', { status: 'done', detail: 'All cached' });
            completedUnits += 1;
          } else {
            totalUnits += Math.max(0, timingTargets.length - 1);
            setStep('timing', { status: 'running', done: 0, total: timingTargets.length });
            let stepFailed = 0;

            for (let i = 0; i < timingTargets.length; i++) {
              if (fullSyncCancelRef.current) break;
              const rec = timingTargets[i];
              pushProgress(
                'running',
                `Timing details (${i + 1} / ${timingTargets.length})`,
                estimateSyncDurationSec({
                  pendingSections: 0,
                  timingTargets: timingTargets.length - i,
                  songTargets: prefs.playCountsScope !== 'off' ? estimatedSongTargets : 0,
                  isDemo: !liveMode,
                })
              );

              try {
                const detail = await maimaiApi.getRecordDetail(rec.idx!);
                if (
                  liveMode &&
                  typeof detail.fastCount === 'number' &&
                  typeof detail.lateCount === 'number'
                ) {
                  savePlayTiming(rec, detail);
                }
                timingSynced += 1;
              } catch (err) {
                if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
                  setStep('timing', {
                    status: 'failed',
                    done: i,
                    total: timingTargets.length,
                    error: 'Session expired',
                  });
                  await handleSessionExpiredDuringSync();
                  return;
                }
                stepFailed += 1;
              }

              completedUnits += 1;
              setStep('timing', {
                status: 'running',
                done: i + 1,
                total: timingTargets.length,
                detail: `${i + 1} / ${timingTargets.length}`,
              });
              if (i < timingTargets.length - 1 && !fullSyncCancelRef.current) {
                await sleep(liveMode ? 350 : 15);
              }
            }

            if (!fullSyncCancelRef.current) {
              setStep('timing', {
                status: stepFailed > 0 ? 'failed' : 'done',
                detail:
                  stepFailed > 0
                    ? `${timingTargets.length - stepFailed}/${timingTargets.length} synced`
                    : `${timingTargets.length} synced`,
                ...(stepFailed > 0 ? { error: `${stepFailed} records failed` } : {}),
              });
            }
          }
        }

        // Deep Stage 2: Song Play Counts & Last Played
        const songStep = stepsRef.find((s) => s.id === 'song_details');
        if (!fullSyncCancelRef.current && songStep && songStep.status === 'pending') {
          const songTargets = buildSongDetailSyncTargets({
            scope: prefs.playCountsScope,
            songs: syncedSongs,
            rating: syncedRating,
            records: syncedRecords,
            playCountCache: getAllSongPlayCounts(liveMode ? 'live' : 'demo'),
            forceRefresh: prefs.forceRefreshCached,
          });

          if (songTargets.length === 0) {
            setStep('song_details', { status: 'done', detail: 'All cached' });
            completedUnits += 1;
          } else {
            totalUnits += Math.max(0, songTargets.length - 1);
            setStep('song_details', { status: 'running', done: 0, total: songTargets.length });
            let stepFailed = 0;

            for (let i = 0; i < songTargets.length; i++) {
              if (fullSyncCancelRef.current) break;
              const target = songTargets[i];
              pushProgress(
                'running',
                `Song details (${i + 1} / ${songTargets.length}) • ${target.title}`,
                estimateSyncDurationSec({
                  pendingSections: 0,
                  timingTargets: 0,
                  songTargets: songTargets.length - i,
                  isDemo: !liveMode,
                })
              );

              try {
                const detail = await maimaiApi.getSongDetail(target.idx, target.title);
                saveSongPlayCount({ title: target.title, chartType: target.chartType }, detail);
                songDetailsSynced += 1;
              } catch (err) {
                if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
                  setStep('song_details', {
                    status: 'failed',
                    done: i,
                    total: songTargets.length,
                    error: 'Session expired',
                  });
                  await handleSessionExpiredDuringSync();
                  return;
                }
                stepFailed += 1;
              }

              completedUnits += 1;
              setStep('song_details', {
                status: 'running',
                done: i + 1,
                total: songTargets.length,
                detail: `${i + 1} / ${songTargets.length}`,
              });
              if (i < songTargets.length - 1 && !fullSyncCancelRef.current) {
                await sleep(liveMode ? 400 : 15);
              }
            }

            if (!fullSyncCancelRef.current) {
              setStep('song_details', {
                status: stepFailed > 0 ? 'failed' : 'done',
                detail:
                  stepFailed > 0
                    ? `${songTargets.length - stepFailed}/${songTargets.length} songs`
                    : `${songTargets.length} songs`,
                ...(stepFailed > 0 ? { error: `${stepFailed} songs failed` } : {}),
              });
            }
          }
        }

        const wasCancelled = fullSyncCancelRef.current;
        if (wasCancelled) {
          for (const s of stepsRef) {
            if (s.status === 'pending' || s.status === 'running') {
              s.status = 'skipped';
            }
          }
          pushProgress('cancelled', 'Cancelled', 0);
          if (!fullSyncDialogOpenRef.current) {
            setToast({
              message: `Full sync cancelled (${sectionsSynced}/${FULL_SYNC_SECTIONS.length} sections saved).`,
              severity: 'info',
            });
          }
          return;
        }

        const completedAt = new Date().toISOString();
        const failedCount = countFailed();
        const runMeta: FullSyncRunMeta = {
          completedAt,
          serverId: activeSrvId,
          playerName: syncedProfile?.name,
          sectionsSynced,
          timingSynced,
          songDetailsSynced,
          failedCount,
        };

        if (liveMode) {
          saveLastFullSyncMeta(runMeta);
          setLiveFullSyncMeta(runMeta);
          void saveLiveSnapshotPatch({ fullSyncedAt: completedAt });
        } else {
          setDemoFullSyncMeta(runMeta);
        }

        pushProgress('completed', 'Full sync complete', 0);
        if (!fullSyncDialogOpenRef.current) {
          setToast({
            message:
              failedCount > 0
                ? `Full account sync finished with ${failedCount} failed step${failedCount === 1 ? '' : 's'}.`
                : `Full account sync complete (${sectionsSynced}/${FULL_SYNC_SECTIONS.length} sections).`,
            severity: failedCount > 0 ? 'warning' : 'success',
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to complete full account sync.';
        pushProgress('cancelled', 'Sync stopped', 0, msg);
      } finally {
        fullSyncRunningRef.current = false;
      }
    },
    [
      fullSyncPrefs,
      fullSyncProgress.steps,
      fullSyncProgress.timingSynced,
      fullSyncProgress.songDetailsSynced,
      isLive,
      serverState?.activeServerId,
      profile,
      rating,
      records,
      songs,
      estimatedTimingTargets,
      estimatedSongTargets,
      checkLiveMaintenance,
      restoreCachedLiveSnapshot,
      triggerSessionExpiredPrompt,
    ]
  );

  const handleRetryFailedFullSync = useCallback(() => {
    const failedIds = new Set<FullSyncStepId>(
      fullSyncProgress.steps.filter((s) => s.status === 'failed').map((s) => s.id)
    );
    if (failedIds.size > 0) {
      void runFullAccountSync(failedIds);
    }
  }, [fullSyncProgress.steps, runFullAccountSync]);

  const fullSyncActive = fullSyncProgress.phase === 'running';
  const activeServerMeta = serverState?.servers.find((s) => s.id === serverState.activeServerId);

  const b50Floor = rating ? Math.min(rating.newFloor || 300, rating.oldFloor || 300) : 300;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />

      <AppShell
        section={section}
        currentPath={currentPath}
        onChangeSection={handleChangeSection}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        onFocusSongSearch={handleFocusSongSearch}
        isLive={isLive}
        activeServerId={serverState?.activeServerId || 'intl'}
        autoSwitch={serverState?.autoSwitch ?? true}
        playerName={profile?.name || 'SKY☆RUNNER'}
        mode={mode}
        onToggleMode={handleToggleMode}
        onOpenThemeDrawer={() => setThemeDrawerOpen(true)}
        onOpenConnect={() => setConnectOpen(true)}
        onOpenServerSwitcher={() => setServerDialogOpen(true)}
        onRefresh={() => loadCoreData(true)}
        onOpenFullSync={handleOpenFullSync}
        refreshing={refreshing}
        fullSyncActive={fullSyncActive}
        lastFullSyncAt={activeFullSyncMeta?.completedAt}
      >
        {loading ? (
          <Stack spacing={3}>
            <Skeleton variant="rounded" height={180} sx={{ borderRadius: 6 }} />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' },
                gap: 2,
              }}
            >
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} variant="rounded" height={116} sx={{ borderRadius: 6 }} />
              ))}
            </Box>
            <Skeleton variant="rounded" height={340} sx={{ borderRadius: 6 }} />
          </Stack>
        ) : !profile || !rating ? (
          <Card sx={{ maxWidth: 540, mx: 'auto', mt: { xs: 1.5, sm: 4 } }}>
            <CardContent sx={{ p: { xs: 2.2, sm: 3.5 }, textAlign: 'center' }}>
              <Box
                component="img"
                src="/derakuma.png"
                alt="Maiterial Net"
                sx={{ width: 64, height: 64, mb: 1.5, borderRadius: '50%' }}
              />
              <Typography variant="h5" fontWeight={800} gutterBottom>
                Connect to Maiterial Net Server
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {isNativeApp()
                  ? 'Unable to reach your configured remote server. Switch to the built-in Internal On-Device Server to use Maiterial Net anywhere, or update your remote URL below.'
                  : 'Unable to reach a local Maiterial Net backend yet. Enter a remote server URL below or start the local server.'}
              </Typography>

              {isNativeApp() && getBackendBaseUrl() && (
                <Button
                  variant="contained"
                  color="success"
                  fullWidth
                  sx={{ mb: 2 }}
                  onClick={async () => {
                    setBackendBaseUrl('');
                    setQuickBackendUrl('');
                    setQuickBackendError(null);
                    setOfflineBanner(null);
                    await clearLiveSnapshot();
                    resetPrivateState();
                    await loadCoreData(false, 'Switched to Internal On-Device Server!');
                  }}
                >
                  Use Internal (On-Device) Server
                </Button>
              )}

              <Stack
                component="form"
                spacing={1.5}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setQuickBackendError(null);
                  setQuickBackendBusy(true);
                  try {
                    const check = await testBackendHealth(quickBackendUrl);
                    if (!check.ok) {
                      setQuickBackendError(check.error || 'Could not reach server.');
                      return;
                    }
                    const saved = setBackendBaseUrl(quickBackendUrl);
                    setQuickBackendUrl(saved);
                    setOfflineBanner(null);
                    await clearLiveSnapshot();
                    resetPrivateState();
                    await loadCoreData(false, `Connected to ${saved}!`);
                  } finally {
                    setQuickBackendBusy(false);
                  }
                }}
              >
                <TextField
                  size="small"
                  fullWidth
                  label="Maiterial Net Server URL"
                  placeholder="http://192.168.1.50:3001 or https://maiterial.example.com"
                  value={quickBackendUrl}
                  onChange={(e) => setQuickBackendUrl(e.target.value)}
                />
                {quickBackendError && (
                  <Alert severity="error" sx={{ borderRadius: 3, textAlign: 'left' }}>
                    {quickBackendError}
                  </Alert>
                )}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.2} justifyContent="center">
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={quickBackendBusy || !quickBackendUrl.trim()}
                  >
                    {quickBackendBusy ? 'Connecting…' : 'Test & Connect'}
                  </Button>
                  <Button variant="outlined" onClick={() => loadCoreData(false)}>
                    Retry Connection
                  </Button>
                </Stack>
              </Stack>

              <Alert severity="info" sx={{ mt: 2.2, borderRadius: 3, textAlign: 'left' }}>
                On your PC (same Wi-Fi), start the server with <code>HOST=0.0.0.0 npm start</code>,
                then enter <code>http://YOUR-PC-IP:3001</code> above.
              </Alert>
            </CardContent>
          </Card>
        ) : (
          <Box
            key={navAnim.key}
            sx={{
              willChange: navAnim.direction !== 'none' ? 'transform, opacity' : undefined,
              animation:
                navAnim.direction === 'back'
                  ? 'm3SharedAxisBack 230ms cubic-bezier(0.2, 0, 0, 1) both'
                  : navAnim.direction === 'forward'
                    ? 'm3SharedAxisForward 220ms cubic-bezier(0.2, 0, 0, 1) both'
                    : 'none',
              '@keyframes m3SharedAxisBack': {
                from: {
                  opacity: 0,
                  transform: 'translate3d(-28px, 0, 0) scale(0.985)',
                },
                to: {
                  opacity: 1,
                  transform: 'translate3d(0, 0, 0) scale(1)',
                },
              },
              '@keyframes m3SharedAxisForward': {
                from: {
                  opacity: 0,
                  transform: 'translate3d(28px, 0, 0) scale(0.985)',
                },
                to: {
                  opacity: 1,
                  transform: 'translate3d(0, 0, 0) scale(1)',
                },
              },
              '@media (prefers-reduced-motion: reduce)': {
                animation: 'none',
              },
            }}
          >
            {maintenanceBanner && (
              <Alert
                severity="warning"
                sx={{ mb: 2.5, borderRadius: 4 }}
                action={
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    {maintenanceBanner.kind !== 'daily' && (
                      <Button
                        color="inherit"
                        size="small"
                        onClick={() => handleChangeSection('news')}
                      >
                        View News
                      </Button>
                    )}
                    <Button
                      color="inherit"
                      size="small"
                      disabled={refreshing}
                      onClick={() => loadCoreData(true)}
                    >
                      {refreshing ? 'Retrying…' : 'Retry Sync'}
                    </Button>
                  </Stack>
                }
              >
                <strong>{maintenanceBanner.title}</strong> • {maintenanceBanner.detail}
                {offlineBanner
                  ? ` Showing your last synced Live data (saved ${formatRelativeSyncTime(offlineBanner.savedAt)}).`
                  : ' Live sync is temporarily unavailable.'}
              </Alert>
            )}
            {!maintenanceBanner && offlineBanner && (
              <Alert
                severity="info"
                sx={{ mb: 2.5, borderRadius: 4 }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    disabled={refreshing}
                    onClick={() => loadCoreData(true)}
                  >
                    {refreshing ? 'Retrying…' : 'Retry Sync'}
                  </Button>
                }
              >
                <strong>Offline Cache</strong> • Showing your last synced Live data (saved{' '}
                {formatRelativeSyncTime(offlineBanner.savedAt)}).
              </Alert>
            )}
            {fullSyncActive && !fullSyncDialogOpen && (
              <Card
                sx={{
                  mb: 2.5,
                  borderRadius: 4,
                  bgcolor: theme.m3.surfaceContainerHigh,
                  border: `1px solid ${theme.palette.primary.main}44`,
                }}
              >
                <CardContent sx={{ py: 1.4, px: 2, '&:last-child': { pb: 1.4 } }}>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1.2}
                    alignItems={{ xs: 'stretch', sm: 'center' }}
                    justifyContent="space-between"
                  >
                    <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
                      <SyncRoundedIcon
                        color="primary"
                        sx={{
                          fontSize: 20,
                          flexShrink: 0,
                          animation: 'fullSyncBannerSpin 1.1s linear infinite',
                          '@keyframes fullSyncBannerSpin': {
                            from: { transform: 'rotate(0deg)' },
                            to: { transform: 'rotate(360deg)' },
                          },
                        }}
                      />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" fontWeight={700} noWrap>
                          Full Account Sync • {fullSyncProgress.activeLabel}
                        </Typography>
                        <LinearProgress
                          variant="determinate"
                          value={Math.max(2, Math.min(100, fullSyncProgress.progressPct))}
                          sx={{ mt: 0.75, height: 6, borderRadius: 999 }}
                        />
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
                      <Typography variant="caption" fontWeight={700} className="mono-num" color="text.secondary">
                        {Math.round(fullSyncProgress.progressPct)}% • {formatEtaLabel(fullSyncProgress.etaSec)}
                      </Typography>
                      <Button size="small" variant="outlined" onClick={() => setFullSyncDialogOpen(true)}>
                        Details
                      </Button>
                      <Button size="small" color="warning" onClick={handleCancelFullSync}>
                        Cancel
                      </Button>
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            )}
            {section === 'overview' && (
              <OverviewPage
                profile={profile}
                rating={rating}
                records={records}
                allSongs={songs}
                progressHistory={progressHistory}
                activeServerId={serverState?.activeServerId || 'intl'}
                onNavigate={handleChangeSection}
                onInspect={setInspectItem}
                onOpenConnect={() => setConnectOpen(true)}
                onOpenFullSync={handleOpenFullSync}
                fullSyncActive={fullSyncActive}
                onSessionExpired={triggerSessionExpiredPrompt}
              />
            )}
            {section === 'news' && (
              <NewsPage activeServerId={serverState?.activeServerId || 'intl'} />
            )}
            {section === 'rating' && (
              <RatingPage
                profile={profile}
                rating={rating}
                allSongs={songs}
                recentRecords={records}
                progressHistory={progressHistory}
                onClearProgressHistory={() => {
                  clearProgressHistory(profile.name);
                  setProgressHistory(loadProgressHistory(profile.name));
                  setToast({ message: 'Cleared local progress history.', severity: 'info' });
                }}
                onInspect={setInspectItem}
              />
            )}
            {section === 'songs' && (
              <SongsPage
                songs={songs}
                recentRecords={records}
                activeServerId={serverState?.activeServerId}
                profile={profile}
                favoriteTitles={favoriteTitles}
                favoritesLoaded={Boolean(optionsData)}
                onLoadFavorites={handleLoadFavorites}
                searchQuery={globalSearch}
                onSearchChange={setGlobalSearch}
                onClearSearch={() => setGlobalSearch('')}
                focusSearchRequest={focusSongSearchPending}
                onFocusSearchHandled={handleSongSearchFocusHandled}
                onInspect={setInspectItem}
              />
            )}
            {section === 'records' && (
              <RecordsPage records={records} profile={profile} onInspect={setInspectItem} />
            )}
            {section === 'album' &&
              (album ? (
                <AlbumPage
                  album={album}
                  onNotify={(message, severity = 'info') => setToast({ message, severity })}
                />
              ) : (
                <Skeleton variant="rounded" height={360} sx={{ borderRadius: 6 }} />
              ))}
            {section === 'events' &&
              (events ? (
                <EventsPage
                  events={events}
                  activeTab={eventsTab}
                  onChangeTab={handleEventsTabChange}
                />
              ) : (
                <Skeleton variant="rounded" height={360} sx={{ borderRadius: 6 }} />
              ))}
            {section === 'shop' &&
              (shop ? (
                <ShopPage shop={shop} onExchange={handleExchangeShopItem} />
              ) : (
                <Skeleton variant="rounded" height={360} sx={{ borderRadius: 6 }} />
              ))}
            {section === 'circle' &&
              (circle ? (
                <CirclePage
                  circle={circle}
                  activeTab={circleTab}
                  onChangeTab={handleCircleTabChange}
                  onVoteFesta={handleVoteFesta}
                />
              ) : (
                <Skeleton variant="rounded" height={360} sx={{ borderRadius: 6 }} />
              ))}
            {section === 'friends' && (
              <FriendsPage profile={profile} friends={friends} songs={songs} />
            )}
            {section === 'collections' && (
              <CollectionsPage
                collections={collections}
                tourMembers={tourMembers}
                onEquip={handleEquipCollection}
                onActivateTourPreset={handleActivateTourPreset}
              />
            )}
            {section === 'options' &&
              (optionsData ? (
                <OptionsPage
                  optionsData={optionsData}
                  showStartupCaution={showStartupCaution}
                  onToggleStartupCaution={(show) => {
                    setShowStartupCaution(show);
                    if (show) localStorage.removeItem(CAUTION_STORAGE_KEY);
                    else localStorage.setItem(CAUTION_STORAGE_KEY, '1');
                  }}
                  onSaveOptions={handleSaveOptions}
                  onSavePlayerName={handleSavePlayerName}
                  onSaveFriendRegist={handleSaveFriendRegist}
                  onRemoveFavorite={handleRemoveFavorite}
                  appVersion={appVersion}
                  checkingUpdate={checkingUpdate}
                  onCheckForUpdates={allowSelfUpdate ? handleCheckForUpdates : undefined}
                />
              ) : (
                <Skeleton variant="rounded" height={360} sx={{ borderRadius: 6 }} />
              ))}
          </Box>
        )}
      </AppShell>

      <CautionDialog
        open={cautionOpen && !splashVisible}
        onAcknowledge={(dontShowAgain) => {
          setCautionOpen(false);
          if (dontShowAgain) {
            localStorage.setItem(CAUTION_STORAGE_KEY, '1');
            setShowStartupCaution(false);
          }
        }}
      />

      <ConnectDialog
        open={connectOpen}
        onClose={handleCloseConnectDialog}
        isLive={isLive}
        serverState={serverState}
        sessionExpiredNotice={
          sessionExpiredPrompt
            ? 'Your live NET session expired (signed in on another device or timed out). Sign in again to resume Live Mode, or close this dialog to switch to Demo Sandbox.'
            : null
        }
        onConnected={async (msg) => {
          sessionExpiredPromptRef.current = false;
          setSessionExpiredPrompt(false);
          await loadCoreData(true, msg);
        }}
        onDisconnected={async () => {
          fullSyncCancelRef.current = true;
          sessionExpiredPromptRef.current = false;
          setSessionExpiredPrompt(false);
          setIsLive(false);
          setOfflineBanner(null);
          await clearLiveSnapshot();
          if (isNativeApp() && profile?.name) {
            // On Android "Disconnect & Forget", also clear local rating progress history & playlog archive cleanly
            clearProgressHistory(profile.name);
            clearPlaylogArchive(profile.name);
            setProgressHistory(loadProgressHistory(profile.name));
          }
          resetPrivateState();
          await loadCoreData(false);
          setToast({ message: 'Disconnected. Returned to Demo Sandbox mode.', severity: 'info' });
        }}
      />

      <ServerSwitcherDialog
        open={serverDialogOpen}
        onClose={() => setServerDialogOpen(false)}
        serverState={serverState}
        onSelectServer={handleSelectServer}
        onAutoSelect={handleAutoSelectServer}
        onProbeAll={handleProbeServers}
        onBackendUrlChanged={async () => {
          fullSyncCancelRef.current = true;
          setOfflineBanner(null);
          await clearLiveSnapshot();
          resetPrivateState();
          await loadCoreData(false, 'Updated Maiterial Net backend server URL.');
        }}
      />

      <ThemeDrawer
        open={themeDrawerOpen}
        onClose={() => setThemeDrawerOpen(false)}
        mode={mode}
        onToggleMode={handleToggleMode}
        seedId={seedId}
        onChangeSeed={handleChangeSeed}
        startupAnimationEnabled={startupAnimEnabled}
        onToggleStartupAnimation={handleToggleStartupAnimation}
        onBackupRestored={(prefs) => {
          if (prefs.mode && prefs.mode !== mode) {
            setMode(prefs.mode);
            localStorage.setItem('mdxm_mode', prefs.mode);
          }
          if (prefs.seedId) {
            handleChangeSeed(prefs.seedId);
          }
          if (typeof prefs.startupAnimationEnabled === 'boolean') {
            handleToggleStartupAnimation(prefs.startupAnimationEnabled);
          }
          if (profile?.name) {
            setProgressHistory(loadProgressHistory(profile.name));
          }
        }}
      />

      <StartupSplash
        visible={splashVisible}
        authProgress={authProgress}
        onIntroComplete={() => setSplashVisible(false)}
        onSkip={() => setSplashVisible(false)}
        onCancelAuth={() => {
          void handleCancelAuthToDemo();
        }}
      />

      <NetAuthStatusDialog
        open={
          Boolean(authProgress?.active) &&
          !(splashVisible && authProgress?.context === 'startup')
        }
        progress={authProgress}
        onCancelToDemo={() => {
          void handleCancelAuthToDemo();
        }}
      />

      <ScoreDetailSheet
        item={inspectItem}
        onClose={() => setInspectItem(null)}
        allSongs={knownSongs}
        recentRecords={records}
        onSelectItem={setInspectItem}
        b50Floor={b50Floor}
        profile={profile}
        onFavoriteChanged={handleFavoriteChanged}
        onNotify={(message, severity = 'info') => setToast({ message, severity })}
      />

      <UpdateDialog
        open={updateDialogOpen}
        release={updateRelease}
        onClose={() => setUpdateDialogOpen(false)}
      />

      <FullSyncDialog
        open={fullSyncDialogOpen}
        onClose={handleCloseFullSyncDialog}
        onMinimize={() => setFullSyncDialogOpen(false)}
        isLive={isLive}
        serverLabel={activeServerMeta?.region || (serverState?.activeServerId || 'intl').toUpperCase()}
        prefs={fullSyncPrefs}
        onChangePrefs={handleChangeFullSyncPrefs}
        lastMeta={activeFullSyncMeta}
        estimatedTimingTargets={estimatedTimingTargets}
        estimatedSongTargets={estimatedSongTargets}
        progress={fullSyncProgress}
        onStart={() => void runFullAccountSync()}
        onCancel={handleCancelFullSync}
        onRetryFailed={handleRetryFailedFullSync}
        onResetToConfig={handleResetFullSyncToConfig}
      />

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert
            onClose={() => setToast(null)}
            severity={toast.severity}
            variant="filled"
            sx={{ borderRadius: 999 }}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </ThemeProvider>
  );
}

export default App;
