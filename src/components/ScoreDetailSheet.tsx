import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  Grid2 as Grid,
  IconButton,
  LinearProgress,
  Slider,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import LayersRoundedIcon from '@mui/icons-material/LayersRounded';
import PlayCircleOutlineRoundedIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import StickyNote2OutlinedIcon from '@mui/icons-material/StickyNote2Outlined';
import CalculateRoundedIcon from '@mui/icons-material/CalculateRounded';
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded';
import FavoriteBorderRoundedIcon from '@mui/icons-material/FavoriteBorderRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import type {
  ChartType,
  Difficulty,
  DifficultyIndex,
  PlayerProfile,
  PlayRecord,
  SongDetailInfo,
  SongScore,
} from '../types/maimai';
import { PlayCardDialog } from './PlayCardDialog';
import { CreditPhotoDialog } from './CreditPhotoDialog';
import { MarqueeText } from './MarqueeText';
import {
  ChartTypeBadge,
  DifficultyPill,
  ScoreBadges,
  SongArtThumb,
} from './RatingBadge';
import {
  computeSingleSongRating,
  getDxStarRatio,
  getRankFromAchievement,
  getRankStyle,
} from '../utils/rating';
import { maimaiApi } from '../services/api';
import { toSafeExternalHttpUrl } from '../utils/safeUrl';
import { useGrindQueue, useSongFolders } from '../utils/grindQueue';
import {
  getCuratedAliasesForSong,
  useCustomSongAliases,
} from '../utils/songAliases';
import {
  buildYouTubeChartSearchUrl,
  computeChartTolerances,
  computeDxScoreTolerances,
  computeJudgementLosses,
  formatLossCell,
  type DxStarTarget,
} from '../utils/chartMath';
import { useChartNotes } from '../utils/chartNotes';
import {
  computeFastLateStats,
  getAllPlayTimings,
  resolveRecordTiming,
  savePlayTiming,
} from '../utils/sessionTimingCache';
import { saveSongPlayCount, useSongPlayCountCache } from '../utils/songPlayCountCache';
import {
  buildLatestChartPlayedAtMap,
  computeTotalSongPlays,
  findMatchingSongIdx,
  formatPlayCountText,
  getChartPlayedAtKey,
  isPlayedDifficultyRow,
  resolveChartPlayStats,
  type PlayCardDifficultyRow,
} from '../utils/playCardStats';
import {
  getChartScoreHistory,
  mergePlaylogArchiveEntries,
  playRecordToArchivedEntry,
  usePlaylogArchive,
} from '../utils/playlogArchive';
import {
  findCreditForRecord,
  groupArchivedEntriesByCredit,
  groupRecordsByCredit,
} from '../utils/creditGrouping';

const TOLERANCE_TARGETS = [
  { value: 100.5, label: '100.5% (SSS+)' },
  { value: 100.0, label: '100.0% (SSS)' },
  { value: 99.5, label: '99.5% (SS+)' },
  { value: 99.0, label: '99.0% (SS)' },
  { value: 97.0, label: '97.0% (S)' },
] as const;

const DX_STAR_TARGETS: Array<{ stars: DxStarTarget; label: string }> = [
  { stars: 5, label: '5★ (97%)' },
  { stars: 4, label: '4★ (95%)' },
  { stars: 3, label: '3★ (93%)' },
  { stars: 2, label: '2★ (90%)' },
  { stars: 1, label: '1★ (85%)' },
];

const SIM_RANK_PRESETS = [
  { value: 97.0, label: 'S' },
  { value: 98.0, label: 'S+' },
  { value: 99.0, label: 'SS' },
  { value: 99.5, label: 'SS+' },
  { value: 100.0, label: 'SSS' },
  { value: 100.5, label: 'SSS+' },
] as const;

const DIFF_TO_INDEX: Record<Difficulty, DifficultyIndex> = {
  Basic: 0,
  Advanced: 1,
  Expert: 2,
  Master: 3,
  'Re:MASTER': 4,
};

function normalizeSongTitle(title: string): string {
  return title.normalize('NFKC').trim().toLowerCase();
}

function parseLevelNumber(level?: string): number {
  if (!level) return 0;
  const cleaned = level.trim();
  const base = Number.parseFloat(cleaned.replace('+', ''));
  if (!Number.isFinite(base)) return 0;
  return cleaned.endsWith('+') ? base + 0.6 : base;
}

export type InspectableItem =
  | { kind: 'song'; data: SongScore }
  | { kind: 'record'; data: PlayRecord };

interface ScoreDetailSheetProps {
  item: InspectableItem | null;
  onClose: () => void;
  allSongs?: SongScore[];
  recentRecords?: PlayRecord[];
  onSelectItem?: (next: InspectableItem) => void;
  b50Floor?: number;
  profile?: PlayerProfile | null;
  onFavoriteChanged?: (title: string, isFavorite: boolean) => void;
  onNotify?: (message: string, severity?: 'success' | 'info' | 'warning') => void;
}

const NOTE_TYPE_COLORS = [
  { key: 'tap' as const, label: 'Tap', color: '#ec4899' },
  { key: 'hold' as const, label: 'Hold', color: '#a855f7' },
  { key: 'slide' as const, label: 'Slide', color: '#38bdf8' },
  { key: 'touch' as const, label: 'Touch', color: '#facc15' },
  { key: 'break' as const, label: 'Break', color: '#f97316' },
];

export function ScoreDetailSheet({
  item,
  onClose,
  allSongs = [],
  recentRecords = [],
  onSelectItem,
  b50Floor = 300,
  profile,
  onFavoriteChanged,
  onNotify,
}: ScoreDetailSheetProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const lossDecimals = isMobile ? 2 : 4;
  const playlogArchive = usePlaylogArchive(profile?.name);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [simTarget, setSimTarget] = useState<number>(100.5);
  const [simAp, setSimAp] = useState<boolean>(false);
  const [toleranceMode, setToleranceMode] = useState<'achievement' | 'dx'>('achievement');
  const [toleranceTarget, setToleranceTarget] = useState<number>(100.5);
  const [dxStarTarget, setDxStarTarget] = useState<DxStarTarget>(3);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [liveDetail, setLiveDetail] = useState<Partial<PlayRecord> | null>(null);
  const [songDetail, setSongDetail] = useState<SongDetailInfo | null>(null);
  const songDetailKeyRef = useRef<string | null>(null);
  const [loadingSongDetail, setLoadingSongDetail] = useState(false);
  const [togglingFavorite, setTogglingFavorite] = useState(false);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [creditPhotoOpen, setCreditPhotoOpen] = useState(false);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const [aliasEditorOpen, setAliasEditorOpen] = useState(false);
  const [aliasDraft, setAliasDraft] = useState('');
  const grindQueue = useGrindQueue();
  const songFolders = useSongFolders();
  const customAliases = useCustomSongAliases();
  const chartNotes = useChartNotes();
  const playCountSource = profile?.source === 'demo' ? 'demo' : 'live';
  const playCountCache = useSongPlayCountCache(playCountSource);

  useEffect(() => {
    if (!item) {
      songDetailKeyRef.current = null;
      setSongDetail(null);
      return;
    }
    let cancelled = false;
    const isUnplayedItem = item.kind === 'song' && Boolean(item.data.isUnplayed);
    const baseAch = item.data.achievement;
    setSimTarget(
      isUnplayedItem
        ? 100.0
        : Math.min(100.5, Math.max(97.0, Number((baseAch + 0.3).toFixed(2))))
    );
    setSimAp(!isUnplayedItem && (item.data.fc === 'AP' || item.data.fc === 'AP+'));
    setToleranceTarget(isUnplayedItem || baseAch < 99.5 ? 100.0 : 100.5);
    setNoteDraft(chartNotes.getNote(item.data));
    setLiveDetail(null);
    setTogglingFavorite(false);
    setFolderPickerOpen(false);
    setNewFolderDraft('');
    setAliasEditorOpen(false);
    setAliasDraft('');
    setShowAllHistory(false);
    setCreditPhotoOpen(false);

    const nextSongKey = `${normalizeSongTitle(item.data.title)}::${item.data.chartType}`;
    const sameSongDetailLoaded = songDetailKeyRef.current === nextSongKey;
    if (!sameSongDetailLoaded) {
      songDetailKeyRef.current = null;
      setSongDetail(null);
    }
    setLoadingSongDetail(false);

    if (item.kind === 'record' && item.data.idx && !item.data.judgements) {
      const targetRec = item.data;
      const idx = item.data.idx;
      maimaiApi
        .getRecordDetail(idx)
        .then((d) => {
          if (!cancelled) {
            setLiveDetail(d);
            savePlayTiming(targetRec, d);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const isUnplayedItem = item.kind === 'song' && Boolean(item.data.isUnplayed);
    if (isUnplayedItem) return;

    const nextSongKey = `${normalizeSongTitle(item.data.title)}::${item.data.chartType}`;
    if (songDetailKeyRef.current === nextSongKey) return;

    const songIdx =
      (item.kind === 'song' ? item.data.idx : undefined) ||
      findMatchingSongIdx(item.data, allSongs);
    if (!songIdx) return;

    let cancelled = false;
    const targetItem = item.data;
    setLoadingSongDetail(true);
    maimaiApi
      .getSongDetail(songIdx, targetItem.title)
      .then((d) => {
        if (cancelled) return;
        songDetailKeyRef.current = nextSongKey;
        setSongDetail(d);
        saveSongPlayCount(targetItem, d);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingSongDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, allSongs]);

  const itemData = item?.data ?? null;
  const record: PlayRecord | null =
    item && item.kind === 'record' ? { ...item.data, ...(liveDetail || {}) } : null;

  const lossBreakdown = useMemo(
    () =>
      record?.judgements && itemData
        ? computeJudgementLosses(record.judgements, itemData.achievement)
        : null,
    [record?.judgements, itemData]
  );

  const tolerances = useMemo(
    () =>
      itemData && itemData.chartType !== 'UTAGE'
        ? computeChartTolerances(itemData.noteCounts, toleranceTarget)
        : null,
    [itemData, toleranceTarget]
  );

  const dxTolerances = useMemo(
    () =>
      itemData && itemData.chartType !== 'UTAGE'
        ? computeDxScoreTolerances(itemData.noteCounts, dxStarTarget)
        : null,
    [itemData, dxStarTarget]
  );

  const latestPlayedAtMap = useMemo(() => {
    const pool =
      profile?.source === 'live'
        ? mergePlaylogArchiveEntries(
            playlogArchive.entries,
            recentRecords.map(playRecordToArchivedEntry)
          )
        : recentRecords.map(playRecordToArchivedEntry);
    return buildLatestChartPlayedAtMap(pool);
  }, [profile?.source, playlogArchive.entries, recentRecords]);

  const recordCredit = useMemo(() => {
    if (!record) return null;
    const liveCredits = groupRecordsByCredit(recentRecords);
    const liveMatch = findCreditForRecord(liveCredits, record);
    if (liveMatch) return liveMatch;
    const archivePool =
      profile?.source === 'live'
        ? mergePlaylogArchiveEntries(
            playlogArchive.entries,
            recentRecords.map(playRecordToArchivedEntry)
          )
        : recentRecords.map(playRecordToArchivedEntry);
    const archiveCredits = groupArchivedEntriesByCredit(archivePool);
    return findCreditForRecord(archiveCredits, record);
  }, [record, recentRecords, profile?.source, playlogArchive.entries]);

  const latestChartHistoryPlayedAt = itemData
    ? latestPlayedAtMap.get(getChartPlayedAtKey(itemData))
    : undefined;

  if (!item || !itemData) return null;

  const data = itemData;
  const isUnplayed = item.kind === 'song' && Boolean(item.data.isUnplayed);
  const savedNote = chartNotes.getNote(data);
  const noteDirty = noteDraft.trim() !== savedNote;
  const youtubeSearchUrl = buildYouTubeChartSearchUrl(data.title, data.difficulty, data.chartType);

  const cachedCounts = playCountCache.getForSong(data);
  const resolvedStats = resolveChartPlayStats({
    difficulty: data.difficulty,
    isUnplayed,
    songDetail,
    cached: cachedCounts,
    historyLastPlayedAt: latestChartHistoryPlayedAt,
    recordPlayedAt: record?.playedAt,
  });
  const effectivePlayCountsByDiff = resolvedStats.byDifficulty;
  const totalSongPlays = resolvedStats.totalPlays;
  const effectiveLastPlayedAt = resolvedStats.lastPlayedAt;
  const playCountSummaryText = !isUnplayed
    ? formatPlayCountText(resolvedStats.playCount)
    : totalSongPlays > 0
      ? `Total: ${totalSongPlays} ${totalSongPlays === 1 ? 'play' : 'plays'}`
      : null;

  const handleToggleFavorite = async () => {
    if (!songDetail || !songDetail.canToggleFavorite || togglingFavorite) return;
    setTogglingFavorite(true);
    try {
      const res = await maimaiApi.toggleFavoriteSong({
        title: data.title,
        artist: data.artist,
        genre: item.kind === 'song' ? item.data.genre : undefined,
        isFavorite: songDetail.isFavorite,
        favoriteAction: songDetail.favoriteAction,
        favoriteFields: songDetail.favoriteFields,
      });
      setSongDetail((prev) => (prev ? { ...prev, isFavorite: res.isFavorite } : prev));
      onFavoriteChanged?.(data.title, res.isFavorite);
      onNotify?.(res.message, 'success');
      // Refresh song detail to obtain a fresh CSRF token for any subsequent toggle
      if (item.kind === 'song' && item.data.idx) {
        maimaiApi
          .getSongDetail(item.data.idx, data.title)
          .then((fresh) => {
            setSongDetail(fresh);
            saveSongPlayCount(data, fresh);
          })
          .catch(() => {});
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to update SEGA NET Favorites.',
        'warning'
      );
    } finally {
      setTogglingFavorite(false);
    }
  };

  const dxPct = getDxStarRatio(data.dxScore, data.dxScoreMax);
  const simulatedRating = computeSingleSongRating(data.levelValue, simTarget, simAp);
  const ratingGainOverCurrent = simulatedRating - (isUnplayed ? 0 : data.rating);
  const ratingGainOverFloor = Math.max(
    0,
    simulatedRating - Math.max(isUnplayed ? 0 : data.rating, b50Floor)
  );

  const resolvedRecordTiming = record ? resolveRecordTiming(record, getAllPlayTimings()) : null;
  const hasFastLate =
    record?.fastCount !== undefined ||
    record?.lateCount !== undefined ||
    resolvedRecordTiming !== null;
  const fast = record?.fastCount ?? resolvedRecordTiming?.fastCount ?? 0;
  const late = record?.lateCount ?? resolvedRecordTiming?.lateCount ?? 0;
  const fastLateStats = computeFastLateStats(fast, late);

  const designer = data.noteDesigner || record?.notesDesigner;
  const noteCounts = data.noteCounts;
  const regions = data.regions;
  const otherCharts = data.otherCharts;

  const resolveChartTarget = (
    targetDiff: Difficulty,
    targetChartType: ChartType = data.chartType,
    allowUnplayed = false
  ): SongScore | null => {
    const normTitle = normalizeSongTitle(data.title);
    const fromLibrary = allSongs.find(
      (s) =>
        normalizeSongTitle(s.title) === normTitle &&
        s.chartType === targetChartType &&
        s.difficulty === targetDiff &&
        !s.isUnplayed
    );
    const meta = otherCharts?.find(
      (c) => c.type === targetChartType && c.difficulty === targetDiff
    );
    const baseGenre = item.kind === 'song' ? item.data.genre : 'maimai';

    if (fromLibrary) {
      return {
        ...fromLibrary,
        artist: fromLibrary.artist || data.artist,
        bpm: fromLibrary.bpm ?? data.bpm,
        version: fromLibrary.version || meta?.version || data.version,
        jacketUrl: fromLibrary.jacketUrl || data.jacketUrl,
        jacketFullUrl: fromLibrary.jacketFullUrl || data.jacketFullUrl,
        noteDesigner: fromLibrary.noteDesigner || meta?.noteDesigner,
        noteCounts: fromLibrary.noteCounts || meta?.noteCounts,
        regions: fromLibrary.regions || meta?.regions || data.regions,
        otherCharts: fromLibrary.otherCharts || data.otherCharts,
        zetarakuUrl: fromLibrary.zetarakuUrl || data.zetarakuUrl,
        idx: fromLibrary.idx || (targetChartType === data.chartType ? data.idx : undefined),
      };
    }

    const detailScore =
      targetChartType === data.chartType
        ? songDetail?.scoresByDifficulty?.[targetDiff]
        : undefined;
    const detailPlays =
      targetChartType === data.chartType
        ? effectivePlayCountsByDiff[targetDiff] ?? 0
        : 0;
    if (detailScore && (detailScore.achievement > 0 || detailPlays > 0)) {
      const level = detailScore.level || meta?.level || '—';
      const levelValue =
        meta?.internalLevel ?? meta?.levelValue ?? parseLevelNumber(level);
      const fc = detailScore.fc ?? '';
      const fs = detailScore.fs ?? '';
      const dxScoreMax =
        detailScore.dxScoreMax ?? (meta?.noteCounts?.total ? meta.noteCounts.total * 3 : 0);
      return {
        id: `detail-${targetChartType}-${targetDiff}-${data.title}`,
        title: data.title,
        genre: baseGenre,
        difficulty: targetDiff,
        diffIndex: DIFF_TO_INDEX[targetDiff],
        chartType: targetChartType,
        level,
        levelValue,
        achievement: detailScore.achievement,
        rank: getRankFromAchievement(detailScore.achievement),
        fc,
        fs,
        dxScore: detailScore.dxScore ?? 0,
        dxScoreMax,
        dxStars: detailScore.dxStars ?? 0,
        rating:
          targetChartType === 'UTAGE'
            ? 0
            : computeSingleSongRating(
                levelValue,
                detailScore.achievement,
                fc === 'AP' || fc === 'AP+'
              ),
        idx: data.idx,
        artist: data.artist,
        bpm: data.bpm,
        version: meta?.version || data.version,
        releaseDate: data.releaseDate,
        jacketUrl: data.jacketUrl,
        jacketFullUrl: data.jacketFullUrl,
        noteDesigner: meta?.noteDesigner,
        noteCounts: meta?.noteCounts,
        regions: meta?.regions || data.regions,
        otherCharts: data.otherCharts,
        zetarakuUrl: data.zetarakuUrl,
      };
    }

    if (allowUnplayed && meta) {
      const levelValue = meta.internalLevel ?? meta.levelValue;
      return {
        id: `unplayed-${targetChartType}-${targetDiff}-${data.title}`,
        title: data.title,
        genre: baseGenre,
        difficulty: targetDiff,
        diffIndex: DIFF_TO_INDEX[targetDiff],
        chartType: targetChartType,
        level: meta.level,
        levelValue,
        achievement: 0,
        rank: 'None',
        fc: '',
        fs: '',
        dxScore: 0,
        dxScoreMax: meta.noteCounts?.total ? meta.noteCounts.total * 3 : 0,
        dxStars: 0,
        rating: 0,
        isUnplayed: true,
        idx: targetChartType === data.chartType ? data.idx : undefined,
        artist: data.artist,
        bpm: data.bpm,
        version: meta.version || data.version,
        releaseDate: data.releaseDate,
        jacketUrl: data.jacketUrl,
        jacketFullUrl: data.jacketFullUrl,
        noteDesigner: meta.noteDesigner,
        noteCounts: meta.noteCounts,
        regions: meta.regions || data.regions,
        otherCharts: data.otherCharts,
        zetarakuUrl: data.zetarakuUrl,
      };
    }

    return null;
  };

  const handleSwitchChart = (
    targetDiff: Difficulty,
    targetChartType: ChartType = data.chartType,
    allowUnplayed = false
  ) => {
    if (!onSelectItem) return;
    if (targetDiff === data.difficulty && targetChartType === data.chartType) return;
    const next = resolveChartTarget(targetDiff, targetChartType, allowUnplayed);
    if (next) {
      onSelectItem({ kind: 'song', data: next });
    }
  };

  const allDifficultyRows: PlayCardDifficultyRow[] =
    data.chartType === 'UTAGE'
      ? []
      : (['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER'] as Difficulty[]).reduce<
          PlayCardDifficultyRow[]
        >((acc, diff) => {
          const resolved = resolveChartTarget(diff, data.chartType, false);
          const target = resolved || (diff === data.difficulty && !isUnplayed ? data : null);
          const diffStats = resolveChartPlayStats({
            difficulty: diff,
            isUnplayed: false,
            songDetail,
            cached: cachedCounts,
            historyLastPlayedAt: latestPlayedAtMap.get(
              getChartPlayedAtKey({ title: data.title, chartType: data.chartType, difficulty: diff })
            ),
            recordPlayedAt: diff === data.difficulty ? record?.playedAt : undefined,
          });
          const diffPlays = diffStats.chartPlays;
          if (!target && !(diffPlays && diffPlays > 0)) return acc;

          const meta = otherCharts?.find(
            (c) => c.type === data.chartType && c.difficulty === diff
          );
          const candidate: PlayCardDifficultyRow = target
            ? {
                difficulty: diff,
                level: target.level,
                levelValue: target.levelValue,
                achievement: target.achievement,
                rank: target.rank,
                fc: target.fc,
                fs: target.fs,
                dxScore: target.dxScore,
                dxScoreMax: target.dxScoreMax,
                dxStars: target.dxStars,
                rating: target.rating,
                playCount: diffPlays,
                lastPlayedAt: diffStats.lastPlayedAt,
                noteDesigner: target.noteDesigner || meta?.noteDesigner,
                isCurrent: diff === data.difficulty && !isUnplayed,
              }
            : {
                difficulty: diff,
                level: meta?.level || '—',
                levelValue:
                  meta?.internalLevel ?? meta?.levelValue ?? parseLevelNumber(meta?.level || '—'),
                achievement: 0,
                rank: 'D',
                fc: '',
                fs: '',
                dxScore: 0,
                dxScoreMax: meta?.noteCounts?.total ? meta.noteCounts.total * 3 : 0,
                dxStars: 0,
                rating: 0,
                playCount: diffPlays,
                lastPlayedAt: diffStats.lastPlayedAt,
                noteDesigner: meta?.noteDesigner,
                isCurrent: diff === data.difficulty && !isUnplayed,
              };
          if (isPlayedDifficultyRow(candidate)) {
            acc.push(candidate);
          }
          return acc;
        }, []);

  const allDiffTotalPlays = computeTotalSongPlays(allDifficultyRows, totalSongPlays);

  return (
    <Drawer
      anchor="right"
      open={Boolean(item)}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 480 },
          bgcolor: theme.m3.surfaceContainerLow,
          borderTopLeftRadius: { xs: 0, sm: '28px' },
          borderBottomLeftRadius: { xs: 0, sm: '28px' },
          px: { xs: 2, sm: 3 },
          pt: { xs: 'calc(env(safe-area-inset-top, 0px) + 16px)', sm: 3 },
          pb: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 24px)', sm: 3 },
        },
      }}
    >
      <Stack spacing={2.5}>
        {/* Header with High-Res Jacket Artwork */}
        <Stack
          direction={{ xs: 'column-reverse', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'flex-start' }}
          spacing={{ xs: 1, sm: 1.5 }}
        >
          <Stack direction="row" spacing={1.8} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
            <SongArtThumb
              title={data.title}
              difficulty={data.chartType === 'UTAGE' ? 'Utage' : data.difficulty}
              jacketUrl={data.jacketFullUrl || data.jacketUrl}
              size={78}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.6 }}>
                <DifficultyPill
                  difficulty={data.chartType === 'UTAGE' ? 'Utage' : data.difficulty}
                  level={data.level !== '—' ? data.level : undefined}
                />
                <ChartTypeBadge chartType={data.chartType} utageType={data.utageType} />
                {data.chartType !== 'UTAGE' && (
                  <Typography variant="caption" color="text.secondary" className="mono-num" fontWeight={700}>
                    CC {data.levelValue.toFixed(1)}
                  </Typography>
                )}
              </Stack>
              <MarqueeText variant="h6" fontWeight={800} sx={{ lineHeight: 1.25 }}>
                {data.title}
              </MarqueeText>
              {data.artist && (
                <MarqueeText variant="caption" color="text.secondary" sx={{ mt: 0.2 }}>
                  {data.artist}
                </MarqueeText>
              )}
              {record?.playedAt && (
                <Typography variant="caption" color="text.secondary" display="block">
                  Track {record.trackNumber} • {record.playedAt}
                </Typography>
              )}
            </Box>
          </Stack>
          <Stack
            direction="row"
            spacing={0.3}
            alignItems="center"
            justifyContent="flex-end"
            sx={{ flexShrink: 0 }}
          >
            {!isUnplayed && (
              <Tooltip title="Share Play Card PNG">
                <IconButton
                  onClick={() => setShareCardOpen(true)}
                  aria-label="Share Play Card PNG"
                  sx={{ color: 'primary.main' }}
                >
                  <ImageRoundedIcon />
                </IconButton>
              </Tooltip>
            )}
            {recordCredit && (
              <Tooltip title="Credit Photo PNG (all songs in this credit)">
                <IconButton
                  onClick={() => setCreditPhotoOpen(true)}
                  aria-label="Credit Photo PNG"
                  sx={{ color: 'primary.main' }}
                >
                  <PhotoCameraRoundedIcon />
                </IconButton>
              </Tooltip>
            )}
            {item.kind === 'song' && !isUnplayed && songDetail?.canToggleFavorite && (
              <Tooltip
                title={
                  songDetail.isFavorite
                    ? 'Remove from SEGA NET Favorites'
                    : 'Add to SEGA NET Favorites'
                }
              >
                <IconButton
                  onClick={() => void handleToggleFavorite()}
                  disabled={togglingFavorite}
                  aria-label={
                    songDetail.isFavorite
                      ? 'Remove from SEGA NET Favorites'
                      : 'Add to SEGA NET Favorites'
                  }
                  sx={{ color: songDetail.isFavorite ? '#ec4899' : 'text.secondary' }}
                >
                  {togglingFavorite ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : songDetail.isFavorite ? (
                    <FavoriteRoundedIcon />
                  ) : (
                    <FavoriteBorderRoundedIcon />
                  )}
                </IconButton>
              </Tooltip>
            )}
            <Tooltip
              title={
                grindQueue.isPinned(data) ? 'Remove from Grind List' : 'Pin to Grind List'
              }
            >
              <IconButton
                onClick={() => grindQueue.toggle(data)}
                aria-label={
                  grindQueue.isPinned(data) ? 'Remove from Grind List' : 'Pin to Grind List'
                }
                sx={{ color: grindQueue.isPinned(data) ? 'warning.main' : 'text.secondary' }}
              >
                {grindQueue.isPinned(data) ? (
                  <BookmarkRoundedIcon />
                ) : (
                  <BookmarkBorderRoundedIcon />
                )}
              </IconButton>
            </Tooltip>
            <IconButton onClick={onClose} aria-label="Close detail sheet">
              <CloseRoundedIcon />
            </IconButton>
          </Stack>
        </Stack>

        {/* Main Score Highlight */}
        <Box
          sx={{
            p: 2.2,
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerHigh,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="flex-end">
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                ACHIEVEMENT
              </Typography>
              <Typography
                variant="h4"
                className="mono-num"
                fontWeight={800}
                color={isUnplayed ? 'text.secondary' : 'text.primary'}
              >
                {isUnplayed ? 'UNPLAYED' : `${data.achievement.toFixed(4)}%`}
              </Typography>
            </Box>
            <Box textAlign="right">
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                DX RATING
              </Typography>
              <Typography
                variant="h5"
                className="mono-num"
                fontWeight={800}
                color={isUnplayed ? 'text.secondary' : 'primary.main'}
              >
                {isUnplayed || data.chartType === 'UTAGE' ? '—' : data.rating}
              </Typography>
            </Box>
          </Stack>

          {!isUnplayed && (
            <Box sx={{ mt: 1.5 }}>
              <ScoreBadges
                rank={data.rank}
                fc={data.fc}
                fs={data.fs}
                dxStars={data.dxStars}
              />
            </Box>
          )}

          {/* DX Score Bar */}
          {!isUnplayed && data.dxScoreMax > 0 && (
            <Box sx={{ mt: 2 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.6 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  DX SCORE ({dxPct.toFixed(1)}%)
                </Typography>
                <Typography variant="caption" className="mono-num" fontWeight={700}>
                  {data.dxScore.toLocaleString()} / {data.dxScoreMax.toLocaleString()}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={dxPct}
                sx={{
                  height: 8,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                }}
              />
            </Box>
          )}

          {/* Song Play Count & Last Played Summary (fetched on-demand from /record/musicDetail/ & cached) */}
          {(!isUnplayed || totalSongPlays > 0) &&
            (totalSongPlays > 0 || Boolean(!isUnplayed && effectiveLastPlayedAt) || loadingSongDetail) && (
            <Box
              sx={{
                mt: 1.8,
                pt: 1.4,
                borderTop: `1px solid ${theme.m3.outlineVariant}55`,
              }}
            >
              {(totalSongPlays > 0 || loadingSongDetail) && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  spacing={1}
                  flexWrap="wrap"
                  useFlexGap
                >
                  <Stack direction="row" spacing={0.7} alignItems="center">
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      PLAY COUNT
                    </Typography>
                    {loadingSongDetail && totalSongPlays === 0 && <CircularProgress size={12} />}
                  </Stack>
                  {playCountSummaryText && (
                    <Typography variant="caption" className="mono-num" fontWeight={800}>
                      {playCountSummaryText}
                    </Typography>
                  )}
                </Stack>
              )}

              {!isUnplayed && effectiveLastPlayedAt && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  spacing={1}
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mt: totalSongPlays > 0 || loadingSongDetail ? 0.6 : 0 }}
                >
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    LAST PLAYED
                  </Typography>
                  <Typography variant="caption" className="mono-num" fontWeight={700} color="text.secondary">
                    {effectiveLastPlayedAt}
                  </Typography>
                </Stack>
              )}

              {Object.keys(effectivePlayCountsByDiff).length > 1 && (
                <Stack direction="row" spacing={0.7} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                  {(['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER'] as Difficulty[]).map(
                    (d) => {
                      const cnt = effectivePlayCountsByDiff[d];
                      if (cnt === undefined) return null;
                      const short = d === 'Re:MASTER' ? 'Re:M' : d.slice(0, 3).toUpperCase();
                      const isCurrent = d === data.difficulty && !isUnplayed;
                      const canSwitch =
                        Boolean(onSelectItem) &&
                        !isCurrent &&
                        Boolean(resolveChartTarget(d, data.chartType, false));
                      return (
                        <Chip
                          key={d}
                          size="small"
                          clickable={canSwitch}
                          onClick={
                            canSwitch ? () => handleSwitchChart(d, data.chartType, false) : undefined
                          }
                          aria-label={canSwitch ? `Switch to ${d} difficulty` : undefined}
                          label={`${short} ${cnt}`}
                          className="mono-num"
                          sx={{
                            minHeight: 28,
                            height: 28,
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            bgcolor: isCurrent
                              ? theme.m3.primaryContainer
                              : theme.m3.surfaceContainerLowest,
                            color: isCurrent
                              ? theme.m3.onPrimaryContainer
                              : theme.m3.onSurfaceVariant,
                            border: isCurrent
                              ? `1px solid ${theme.palette.primary.main}55`
                              : `1px solid ${theme.m3.outlineVariant}88`,
                            ...(canSwitch
                              ? {
                                  cursor: 'pointer',
                                  '&:hover': {
                                    bgcolor: theme.m3.secondaryContainer,
                                    color: theme.m3.onSecondaryContainer,
                                  },
                                }
                              : {}),
                          }}
                        />
                      );
                    }
                  )}
                  {totalSongPlays > 0 && (
                    <Chip
                      size="small"
                      label={`Total ${totalSongPlays}`}
                      className="mono-num"
                      sx={{
                        minHeight: 28,
                        height: 28,
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        bgcolor: theme.m3.surfaceContainerHigh,
                        color: theme.m3.onSurfaceVariant,
                      }}
                    />
                  )}
                </Stack>
              )}
            </Box>
          )}
        </Box>

                {/* Note Judgements & Timing (Playlog Detail) */}
        {record?.judgements && record.judgements.length > 0 && (
          <Box
            sx={{
              p: 2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
              <Typography variant="subtitle2" fontWeight={800}>
                Note Judgement Breakdown
              </Typography>
              {record.maxCombo && (
                <Chip
                  size="small"
                  label={`Combo ${record.maxCombo}`}
                  className="mono-num"
                  sx={{ bgcolor: theme.m3.secondaryContainer, color: theme.m3.onSecondaryContainer }}
                />
              )}
            </Stack>

            <Box sx={{ overflowX: 'auto', mx: -0.5, px: 0.5 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ px: 0.5, fontWeight: 700, fontSize: '0.7rem', verticalAlign: 'top' }}>
                      Type
                    </TableCell>
                    <TableCell align="right" sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: '#f59e0b', verticalAlign: 'top' }}>
                      CRIT
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: '#fb923c', verticalAlign: 'top' }}
                      title={formatLossCell(lossBreakdown?.columnTotals.perfect, 4) || undefined}
                    >
                      PERF
                      {lossBreakdown?.columnTotals.perfect && (
                        <Typography
                          component="span"
                          display="block"
                          className="mono-num"
                          sx={{ fontSize: '0.58rem', lineHeight: 1.15, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          {formatLossCell(lossBreakdown.columnTotals.perfect, 2)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: '#ec4899', verticalAlign: 'top' }}
                      title={formatLossCell(lossBreakdown?.columnTotals.great, 4) || undefined}
                    >
                      GRT
                      {lossBreakdown?.columnTotals.great && (
                        <Typography
                          component="span"
                          display="block"
                          className="mono-num"
                          sx={{ fontSize: '0.58rem', lineHeight: 1.15, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          {formatLossCell(lossBreakdown.columnTotals.great, 2)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: '#22c55e', verticalAlign: 'top' }}
                      title={formatLossCell(lossBreakdown?.columnTotals.good, 4) || undefined}
                    >
                      GOOD
                      {lossBreakdown?.columnTotals.good && (
                        <Typography
                          component="span"
                          display="block"
                          className="mono-num"
                          sx={{ fontSize: '0.58rem', lineHeight: 1.15, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          {formatLossCell(lossBreakdown.columnTotals.good, 2)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: '#94a3b8', verticalAlign: 'top' }}
                      title={formatLossCell(lossBreakdown?.columnTotals.miss, 4) || undefined}
                    >
                      MISS
                      {lossBreakdown?.columnTotals.miss && (
                        <Typography
                          component="span"
                          display="block"
                          className="mono-num"
                          sx={{ fontSize: '0.58rem', lineHeight: 1.15, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          {formatLossCell(lossBreakdown.columnTotals.miss, 2)}
                        </Typography>
                      )}
                    </TableCell>
                    {lossBreakdown && (
                      <TableCell align="right" sx={{ px: 0.45, fontWeight: 700, fontSize: '0.7rem', color: 'error.main', verticalAlign: 'top' }}>
                        LOST
                      </TableCell>
                    )}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {record.judgements.map((row) => {
                    const rowLoss = lossBreakdown?.rows[row.type];
                    const perfLoss = formatLossCell(rowLoss?.perfect, lossDecimals);
                    const greatLoss = formatLossCell(rowLoss?.great, lossDecimals);
                    const goodLoss = formatLossCell(rowLoss?.good, lossDecimals);
                    const missLoss = formatLossCell(rowLoss?.miss, lossDecimals);
                    const rowTotalText = formatLossCell(rowLoss?.rowTotal, lossDecimals);
                    const perfSplit = rowLoss?.perfectSplit;
                    const greatSplit = rowLoss?.greatSplit;
                    return (
                      <TableRow key={row.type}>
                        <TableCell sx={{ px: 0.5, fontWeight: 600, fontSize: '0.75rem', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                          {row.type}
                          {rowLoss && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.58rem', lineHeight: 1.15, color: 'text.secondary', fontWeight: 500 }}
                            >
                              ({rowLoss.weightPct.toFixed(2)}%)
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right" className="mono-num" sx={{ px: 0.45, fontSize: '0.75rem', verticalAlign: 'top' }}>
                          {row.critical}
                        </TableCell>
                        <TableCell
                          align="right"
                          className="mono-num"
                          sx={{ px: 0.45, fontSize: '0.75rem', verticalAlign: 'top' }}
                          title={
                            perfSplit
                              ? `Break 2550: ${perfSplit[0]}, Break 2500: ${perfSplit[1]}`
                              : undefined
                          }
                        >
                          {row.perfect}
                          {perfSplit && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.58rem', lineHeight: 1.15, color: '#fb923c', whiteSpace: 'nowrap' }}
                            >
                              ({perfSplit[0]}-{perfSplit[1]})
                            </Typography>
                          )}
                          {perfLoss && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.6rem', lineHeight: 1.15, color: 'error.main', whiteSpace: 'nowrap' }}
                            >
                              {perfLoss}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell
                          align="right"
                          className="mono-num"
                          sx={{ px: 0.45, fontSize: '0.75rem', verticalAlign: 'top' }}
                          title={
                            greatSplit
                              ? `Break 2000: ${greatSplit[0]}, 1500: ${greatSplit[1]}, 1250: ${greatSplit[2]}`
                              : undefined
                          }
                        >
                          {row.great}
                          {greatSplit && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.58rem', lineHeight: 1.15, color: '#ec4899', whiteSpace: 'nowrap' }}
                            >
                              ({greatSplit[0]}-{greatSplit[1]}-{greatSplit[2]})
                            </Typography>
                          )}
                          {greatLoss && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.6rem', lineHeight: 1.15, color: 'error.main', whiteSpace: 'nowrap' }}
                            >
                              {greatLoss}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell
                          align="right"
                          className="mono-num"
                          sx={{ px: 0.45, fontSize: '0.75rem', verticalAlign: 'top' }}
                        >
                          {row.good}
                          {goodLoss && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.6rem', lineHeight: 1.15, color: 'error.main', whiteSpace: 'nowrap' }}
                            >
                              {goodLoss}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell
                          align="right"
                          className="mono-num"
                          sx={{ px: 0.45, fontSize: '0.75rem', verticalAlign: 'top' }}
                        >
                          {row.miss}
                          {missLoss && (
                            <Typography
                              component="span"
                              display="block"
                              className="mono-num"
                              sx={{ fontSize: '0.6rem', lineHeight: 1.15, color: 'error.main', whiteSpace: 'nowrap' }}
                            >
                              {missLoss}
                            </Typography>
                          )}
                        </TableCell>
                        {lossBreakdown && (
                          <TableCell
                            align="right"
                            className="mono-num"
                            sx={{
                              px: 0.45,
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: rowTotalText ? 'error.main' : 'text.disabled',
                              whiteSpace: 'nowrap',
                              verticalAlign: 'top',
                            }}
                          >
                            {rowTotalText || '0%'}
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>

            {lossBreakdown && (
              <Stack spacing={0.35} sx={{ mt: 1 }}>
                <Typography variant="caption" color="text.secondary" className="mono-num">
                  Total lost: <strong>-{lossBreakdown.totalLost.toFixed(4)}%</strong> from{' '}
                  {lossBreakdown.maxAchievement.toFixed(4)}%
                </Typography>
                {lossBreakdown.rows.Break &&
                  !lossBreakdown.rows.Break.perfect?.exact &&
                  lossBreakdown.rows.Break.perfect &&
                  lossBreakdown.rows.Break.great && (
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                      SEGA NET combines Break 2550/2500 and 2000/1500/1250 counts, so Break PERF/GRT show tight bounds while the Break row total is exact.
                    </Typography>
                  )}
              </Stack>
            )}

            {/* Fast / Late Balance */}
            {hasFastLate && (
              <Box sx={{ mt: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
                  <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#0ea5e9' }}>
                    FAST {fastLateStats.fast}
                    {fastLateStats.total > 0 ? ` (${Math.round(fastLateStats.fastPct)}%)` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" fontWeight={700} className="mono-num">
                    {fastLateStats.summaryLabel}
                  </Typography>
                  <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#f43f5e' }}>
                    LATE {fastLateStats.late}
                    {fastLateStats.total > 0 ? ` (${Math.round(fastLateStats.latePct)}%)` : ''}
                  </Typography>
                </Stack>
                <Box
                  sx={{
                    height: 8,
                    borderRadius: 999,
                    overflow: 'hidden',
                    display: 'flex',
                    bgcolor: theme.m3.surfaceContainer,
                  }}
                >
                  <Box sx={{ width: `${fastLateStats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                  <Box sx={{ width: `${fastLateStats.latePct}%`, bgcolor: '#f43f5e' }} />
                </Box>
              </Box>
            )}
          </Box>
        )}

        {/* Practice Tools: YouTube Chart Search + Personal Chart Note */}
        <Box
          sx={{
            p: 2,
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerLowest,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
            sx={{ mb: 1.4 }}
          >
            <Stack direction="row" spacing={0.8} alignItems="center">
              <StickyNote2OutlinedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle2" fontWeight={800}>
                Practice Note &amp; Chart Video
              </Typography>
            </Stack>
            <Button
              size="small"
              variant="outlined"
              href={youtubeSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<PlayCircleOutlineRoundedIcon sx={{ fontSize: '17px !important' }} />}
              sx={{ minHeight: 32, px: 1.5, fontSize: '0.75rem', fontWeight: 700, borderRadius: 999 }}
            >
              YouTube
            </Button>
          </Stack>

          <TextField
            fullWidth
            size="small"
            multiline
            minRows={1}
            maxRows={3}
            placeholder="Personal note (e.g. mirror, slide +0.5, delay at chorus)..."
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value.slice(0, 160))}
            onBlur={() => {
              if (noteDirty) chartNotes.saveNote(data, noteDraft);
            }}
            slotProps={{ htmlInput: { maxLength: 160, 'aria-label': 'Personal chart note' } }}
          />
          {(noteDraft || savedNote || noteDirty) && (
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 0.8 }}>
              <Typography variant="caption" color="text.secondary">
                Saved locally ({noteDraft.length}/160)
              </Typography>
              <Stack direction="row" spacing={0.8}>
                {savedNote && (
                  <Button
                    size="small"
                    color="inherit"
                    onClick={() => {
                      setNoteDraft('');
                      chartNotes.saveNote(data, '');
                    }}
                    sx={{ minHeight: 28, fontSize: '0.72rem' }}
                  >
                    Clear
                  </Button>
                )}
                {noteDirty && (
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => chartNotes.saveNote(data, noteDraft)}
                    sx={{ minHeight: 28, fontSize: '0.72rem' }}
                  >
                    Save
                  </Button>
                )}
              </Stack>
            </Stack>
          )}

          {/* Compact Inline Folders & Custom Search Aliases (no extra card) */}
          {(() => {
            const assignedFolders = songFolders.getFoldersForChart(data);
            const songCustomAliases = customAliases.getForSong(data.title);
            const curatedHint = getCuratedAliasesForSong(data.title)[0];
            return (
              <Box sx={{ mt: 1.2, pt: 1.1, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}>
                <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap alignItems="center">
                  {assignedFolders.map((f) => (
                    <Chip
                      key={f.id}
                      size="small"
                      icon={<FolderOutlinedIcon sx={{ fontSize: '13px !important' }} />}
                      label={f.name}
                      onDelete={() => songFolders.toggleChart(f.id, data)}
                      sx={{
                        height: 24,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        borderRadius: 999,
                        bgcolor: theme.m3.primaryContainer,
                        color: theme.m3.onPrimaryContainer,
                      }}
                    />
                  ))}
                  {songCustomAliases.map((alias) => (
                    <Chip
                      key={alias}
                      size="small"
                      icon={<LocalOfferOutlinedIcon sx={{ fontSize: '13px !important' }} />}
                      label={alias}
                      onDelete={() => customAliases.remove(data.title, alias)}
                      sx={{
                        height: 24,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        borderRadius: 999,
                        bgcolor: theme.m3.secondaryContainer,
                        color: theme.m3.onSecondaryContainer,
                      }}
                    />
                  ))}
                  <Chip
                    size="small"
                    clickable
                    icon={<AddRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    label="Folder"
                    onClick={() => {
                      setFolderPickerOpen((v) => !v);
                      setAliasEditorOpen(false);
                    }}
                    sx={{
                      height: 24,
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      borderRadius: 999,
                      bgcolor: folderPickerOpen
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainerHigh,
                      color: folderPickerOpen
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurfaceVariant,
                    }}
                  />
                  <Chip
                    size="small"
                    clickable
                    icon={<AddRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    label="Nickname"
                    onClick={() => {
                      setAliasEditorOpen((v) => !v);
                      setFolderPickerOpen(false);
                    }}
                    sx={{
                      height: 24,
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      borderRadius: 999,
                      bgcolor: aliasEditorOpen
                        ? theme.m3.secondaryContainer
                        : theme.m3.surfaceContainerHigh,
                      color: aliasEditorOpen
                        ? theme.m3.onSecondaryContainer
                        : theme.m3.onSurfaceVariant,
                    }}
                  />
                </Stack>

                {folderPickerOpen && (
                  <Stack spacing={0.9} sx={{ mt: 1 }}>
                    <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap>
                      {songFolders.folders.map((f) => {
                        const active = songFolders.isInFolder(f.id, data);
                        return (
                          <Chip
                            key={f.id}
                            size="small"
                            clickable
                            label={f.name}
                            onClick={() => songFolders.toggleChart(f.id, data)}
                            sx={{
                              height: 26,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              borderRadius: 999,
                              bgcolor: active
                                ? theme.palette.primary.main
                                : theme.m3.surfaceContainerHigh,
                              color: active ? '#fff' : theme.m3.onSurfaceVariant,
                            }}
                          />
                        );
                      })}
                    </Stack>
                    <Stack
                      component="form"
                      direction="row"
                      spacing={0.8}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const created = songFolders.createFolder(newFolderDraft);
                        if (created) {
                          songFolders.toggleChart(created.id, data);
                          setNewFolderDraft('');
                        }
                      }}
                    >
                      <TextField
                        size="small"
                        fullWidth
                        placeholder="Create folder & add (e.g. Warmup)..."
                        value={newFolderDraft}
                        onChange={(e) => setNewFolderDraft(e.target.value.slice(0, 32))}
                        slotProps={{ htmlInput: { maxLength: 32, 'aria-label': 'Create folder' } }}
                      />
                      <Button
                        type="submit"
                        size="small"
                        variant="contained"
                        disabled={!newFolderDraft.trim()}
                        sx={{ flexShrink: 0 }}
                      >
                        Add
                      </Button>
                    </Stack>
                  </Stack>
                )}

                {aliasEditorOpen && (
                  <Stack
                    component="form"
                    direction="row"
                    spacing={0.8}
                    sx={{ mt: 1 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!aliasDraft.trim()) return;
                      customAliases.add(data.title, aliasDraft);
                      setAliasDraft('');
                      setAliasEditorOpen(false);
                    }}
                  >
                    <TextField
                      size="small"
                      fullWidth
                      placeholder={
                        curatedHint
                          ? `Add search nickname (built-in: ${curatedHint})...`
                          : 'Add custom search nickname...'
                      }
                      value={aliasDraft}
                      onChange={(e) => setAliasDraft(e.target.value.slice(0, 40))}
                      slotProps={{ htmlInput: { maxLength: 40, 'aria-label': 'Custom search nickname' } }}
                    />
                    <Button
                      type="submit"
                      size="small"
                      variant="contained"
                      disabled={!aliasDraft.trim()}
                      sx={{ flexShrink: 0 }}
                    >
                      Save
                    </Button>
                  </Stack>
                )}
              </Box>
            );
          })()}
        </Box>

        {/* Note Tolerance Calculator (maimai DX 101% Achievement & DX Score ★ modes) */}
        {tolerances && dxTolerances && (
          <Box
            sx={{
              p: 2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              spacing={1}
              flexWrap="wrap"
              useFlexGap
              sx={{ mb: 1.2 }}
            >
              <Stack direction="row" spacing={0.8} alignItems="center">
                <CalculateRoundedIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" fontWeight={800}>
                  Note Tolerance Calculator
                </Typography>
              </Stack>
              <Stack
                direction="row"
                spacing={0.4}
                sx={{
                  p: 0.35,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerHigh,
                }}
              >
                {(
                  [
                    { id: 'achievement' as const, label: 'DX %' },
                    { id: 'dx' as const, label: 'DX ★' },
                  ]
                ).map((tab) => {
                  const active = toleranceMode === tab.id;
                  return (
                    <Chip
                      key={tab.id}
                      size="small"
                      clickable
                      label={tab.label}
                      onClick={() => setToleranceMode(tab.id)}
                      sx={{
                        height: 24,
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        borderRadius: 999,
                        bgcolor: active ? theme.palette.primary.main : 'transparent',
                        color: active ? '#fff' : theme.m3.onSurfaceVariant,
                        '& .MuiChip-label': { px: 1 },
                      }}
                    />
                  );
                })}
              </Stack>
            </Stack>

            {toleranceMode === 'achievement' ? (
              <>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  spacing={1}
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mb: 1.5 }}
                >
                  <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap>
                    {TOLERANCE_TARGETS.map((t) => {
                      const active = toleranceTarget === t.value;
                      return (
                        <Chip
                          key={t.value}
                          size="small"
                          clickable
                          label={t.label}
                          onClick={() => setToleranceTarget(t.value)}
                          sx={{
                            minHeight: 28,
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            borderRadius: 999,
                            bgcolor: active ? theme.palette.primary.main : theme.m3.surfaceContainerHigh,
                            color: active ? '#fff' : theme.m3.onSurfaceVariant,
                          }}
                        />
                      );
                    })}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" className="mono-num" fontWeight={700}>
                    Budget -{tolerances.lossBudget.toFixed(2)}%
                  </Typography>
                </Stack>

                <Grid container spacing={1}>
                  {(
                    [
                      {
                        label: 'Tap / Touch Great',
                        max: tolerances.allowed.tapGreats,
                        unit: tolerances.unitLoss.tapGreat,
                      },
                      {
                        label: 'Tap / Touch Good',
                        max: tolerances.allowed.tapGoods,
                        unit: tolerances.unitLoss.tapGood,
                      },
                      ...(tolerances.allowed.holdGreats !== null
                        ? [
                            {
                              label: 'Hold Great',
                              max: tolerances.allowed.holdGreats,
                              unit: tolerances.unitLoss.holdGreat,
                            },
                          ]
                        : []),
                      ...(tolerances.allowed.slideGreats !== null
                        ? [
                            {
                              label: 'Slide Great',
                              max: tolerances.allowed.slideGreats,
                              unit: tolerances.unitLoss.slideGreat,
                            },
                          ]
                        : []),
                      {
                        label: 'Tap / Touch Miss',
                        max: tolerances.allowed.tapMisses,
                        unit: tolerances.unitLoss.tapMiss,
                      },
                      ...(tolerances.allowed.breakPerfHigh !== null
                        ? [
                            {
                              label: 'Break Perf (High)',
                              max: tolerances.allowed.breakPerfHigh,
                              unit: tolerances.unitLoss.breakPerfHigh,
                            },
                            {
                              label: 'Break Perf (Low)',
                              max: tolerances.allowed.breakPerfLow!,
                              unit: tolerances.unitLoss.breakPerfLow,
                            },
                            {
                              label: 'Break Great (High)',
                              max: tolerances.allowed.breakGreatHigh!,
                              unit: tolerances.unitLoss.breakGreatHigh,
                            },
                            {
                              label: 'Break Great (Mid)',
                              max: tolerances.allowed.breakGreatMid!,
                              unit: tolerances.unitLoss.breakGreatMid,
                            },
                            {
                              label: 'Break Great (Low)',
                              max: tolerances.allowed.breakGreatLow!,
                              unit: tolerances.unitLoss.breakGreatLow,
                            },
                            {
                              label: 'Break Good',
                              max: tolerances.allowed.breakGood!,
                              unit: tolerances.unitLoss.breakGood,
                            },
                            {
                              label: 'Break Miss',
                              max: tolerances.allowed.breakMiss!,
                              unit: tolerances.unitLoss.breakMiss,
                            },
                          ]
                        : []),
                    ] as Array<{ label: string; max: number; unit: number }>
                  ).map((entry) => (
                    <Grid key={entry.label} size={{ xs: 6 }}>
                      <Box sx={{ p: 1.15, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" noWrap>
                          {entry.label}
                        </Typography>
                        <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={0.5}>
                          <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                            {entry.max} max
                          </Typography>
                          <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.66rem' }}>
                            -{entry.unit.toFixed(3)}%
                          </Typography>
                        </Stack>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </>
            ) : (
              <>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary" className="mono-num">
                    Min {dxTolerances.minDxScore.toLocaleString()} / {dxTolerances.maxDxScore.toLocaleString()} pts
                  </Typography>
                  <Typography variant="caption" color="text.secondary" className="mono-num" fontWeight={700}>
                    Budget -{dxTolerances.pointBudget.toLocaleString()} pts
                  </Typography>
                </Stack>

                <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                  {DX_STAR_TARGETS.map((t) => {
                    const active = dxStarTarget === t.stars;
                    return (
                      <Chip
                        key={t.stars}
                        size="small"
                        clickable
                        label={t.label}
                        onClick={() => setDxStarTarget(t.stars)}
                        sx={{
                          minHeight: 28,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          borderRadius: 999,
                          bgcolor: active ? theme.palette.primary.main : theme.m3.surfaceContainerHigh,
                          color: active ? '#fff' : theme.m3.onSurfaceVariant,
                        }}
                      />
                    );
                  })}
                </Stack>

                <Grid container spacing={1}>
                  {[
                    { label: 'Perfect (Non-Crit)', max: dxTolerances.allowed.perfects, unit: '-1 pt' },
                    { label: 'Great', max: dxTolerances.allowed.greats, unit: '-2 pts' },
                    { label: 'Good / Miss', max: dxTolerances.allowed.goodsOrMisses, unit: '-3 pts' },
                  ].map((entry) => (
                    <Grid key={entry.label} size={{ xs: 4 }}>
                      <Box sx={{ p: 1.15, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" noWrap>
                          {entry.label}
                        </Typography>
                        <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                          {entry.max} max
                        </Typography>
                        <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.66rem' }}>
                          {entry.unit}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </>
            )}
          </Box>
        )}

        {/* Song & Chart Details from arcade-songs.zetaraku.dev */}
        {(data.bpm || data.version || data.releaseDate || designer || noteCounts || regions) && (
          <Box
            sx={{
              p: 2.2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 1.6 }}
            >
              <Typography variant="subtitle2" fontWeight={800}>
                Song & Chart Details
              </Typography>
              {(() => {
                const safeZetarakuUrl = toSafeExternalHttpUrl(data.zetarakuUrl, ['arcade-songs.zetaraku.dev']);
                return safeZetarakuUrl ? (
                  <Button
                    size="small"
                    href={safeZetarakuUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    sx={{ py: 0.25, px: 1.2, fontSize: '0.72rem' }}
                  >
                    arcade-songs
                  </Button>
                ) : null;
              })()}
            </Stack>

            <Grid container spacing={1.2}>
              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <SpeedRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      BPM
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                    {data.bpm ? `${data.bpm} BPM` : '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <LayersRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      VERSION
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" fontWeight={800} noWrap>
                    {data.version || '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <CalendarMonthRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      RELEASE DATE
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                    {data.releaseDate || '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <BrushRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      NOTES DESIGNER
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" fontWeight={800} noWrap>
                    {designer || '—'}
                  </Typography>
                </Box>
              </Grid>
            </Grid>

            {/* Region availability */}
            {regions && (
              <Stack direction="row" spacing={0.7} alignItems="center" sx={{ mt: 1.5 }}>
                <PublicRoundedIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
                <Typography variant="caption" color="text.secondary">
                  Regions:{' '}
                  <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                    {(
                      [
                        ['JP', regions.jp],
                        ['INTL', regions.intl],
                        ['USA', regions.usa],
                        ['CN', regions.cn],
                      ] as const
                    )
                      .filter(([, available]) => available)
                      .map(([code]) => code)
                      .join(', ') || '—'}
                  </Box>
                </Typography>
              </Stack>
            )}

            {/* Chart Note Composition Bar */}
            {noteCounts && noteCounts.total > 0 && (
              <Box sx={{ mt: 2 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.7 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    CHART NOTE COMPOSITION
                  </Typography>
                  <Typography variant="caption" className="mono-num" fontWeight={800}>
                    {noteCounts.total.toLocaleString()} Total Notes
                  </Typography>
                </Stack>

                <Box
                  sx={{
                    height: 9,
                    borderRadius: 999,
                    overflow: 'hidden',
                    display: 'flex',
                    bgcolor: theme.m3.surfaceContainerHigh,
                  }}
                >
                  {NOTE_TYPE_COLORS.map((nt) => {
                    const val = noteCounts[nt.key] ?? 0;
                    if (val <= 0) return null;
                    const pct = (val / noteCounts.total) * 100;
                    return (
                      <Tooltip key={nt.key} title={`${nt.label}: ${val} (${pct.toFixed(1)}%)`}>
                        <Box sx={{ width: `${pct}%`, bgcolor: nt.color }} />
                      </Tooltip>
                    );
                  })}
                </Box>

                <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                  {NOTE_TYPE_COLORS.map((nt) => {
                    const val = noteCounts[nt.key];
                    if (val === null || val === undefined) return null;
                    return (
                      <Stack key={nt.key} direction="row" spacing={0.5} alignItems="center">
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            bgcolor: nt.color,
                          }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {nt.label}
                        </Typography>
                        <Typography variant="caption" className="mono-num" fontWeight={700}>
                          {val}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
            )}
          </Box>
        )}

        {/* All Charts for This Song */}
        {otherCharts && otherCharts.length > 0 && (
          <Box
            sx={{
              p: 2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1.2 }}>
              All Charts for This Song ({otherCharts.length})
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>Chart</TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>
                    CC
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>
                    Notes
                  </TableCell>
                  <TableCell sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>Designer</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {otherCharts.map((ch, idx) => {
                  const isCurrent =
                    ch.type === data.chartType && ch.difficulty === data.difficulty;
                  const canSwitchRow = Boolean(onSelectItem) && !isCurrent;
                  return (
                    <TableRow
                      key={`${ch.type}-${ch.difficulty}-${idx}`}
                      hover={canSwitchRow}
                      onClick={
                        canSwitchRow
                          ? () => handleSwitchChart(ch.difficulty, ch.type, true)
                          : undefined
                      }
                      onKeyDown={
                        canSwitchRow
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSwitchChart(ch.difficulty, ch.type, true);
                              }
                            }
                          : undefined
                      }
                      tabIndex={canSwitchRow ? 0 : undefined}
                      role={canSwitchRow ? 'button' : undefined}
                      aria-label={
                        canSwitchRow
                          ? `Inspect ${ch.type} ${ch.difficulty} chart`
                          : undefined
                      }
                      sx={{
                        bgcolor: isCurrent ? `${theme.palette.primary.main}18` : 'transparent',
                        cursor: canSwitchRow ? 'pointer' : 'default',
                      }}
                    >
                      <TableCell sx={{ px: 0.6 }}>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <ChartTypeBadge chartType={ch.type} />
                          <DifficultyPill difficulty={ch.difficulty} level={ch.level} />
                        </Stack>
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.76rem', fontWeight: 700 }}>
                        {ch.levelValue.toFixed(1)}
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.76rem' }}>
                        {ch.noteCounts?.total ?? '—'}
                      </TableCell>
                      <TableCell sx={{ px: 0.6, fontSize: '0.74rem', maxWidth: 110 }} title={ch.noteDesigner || ''}>
                        <Typography variant="caption" noWrap display="block">
                          {ch.noteDesigner || '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        )}

        {/* Compact Per-Song Score History (only shown when 2+ archived/recent plays exist) */}
        {(() => {
          const pool =
            profile?.source === 'live'
              ? mergePlaylogArchiveEntries(
                  playlogArchive.entries,
                  recentRecords.map(playRecordToArchivedEntry)
                )
              : mergePlaylogArchiveEntries([], recentRecords.map(playRecordToArchivedEntry));
          const history = getChartScoreHistory(pool, data);
          if (history.length < 2) return null;

          const chrono = [...history].reverse();
          const minAch = Math.min(...chrono.map((h) => h.entry.achievement));
          const maxAch = Math.max(...chrono.map((h) => h.entry.achievement));
          const span = Math.max(0.05, maxAch - minAch);
          const netGain = Number(
            (chrono[chrono.length - 1].entry.achievement - chrono[0].entry.achievement).toFixed(4)
          );
          const visibleHistory = showAllHistory ? history : history.slice(0, 5);

          return (
            <Box
              sx={{
                p: 1.75,
                borderRadius: 4,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}`,
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                spacing={1}
                sx={{ mb: 1 }}
              >
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <HistoryRoundedIcon sx={{ fontSize: 17, color: 'primary.main' }} />
                  <Typography variant="subtitle2" fontWeight={800}>
                    Score History
                  </Typography>
                  <Typography variant="caption" color="text.secondary" className="mono-num">
                    ({history.length})
                  </Typography>
                </Stack>
                {netGain !== 0 && (
                  <Chip
                    size="small"
                    className="mono-num"
                    label={`${netGain > 0 ? '+' : ''}${netGain.toFixed(4)}%`}
                    sx={{
                      height: 20,
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      bgcolor:
                        netGain > 0
                          ? 'rgba(22, 163, 74, 0.16)'
                          : theme.m3.surfaceContainerHighest,
                      color: netGain > 0 ? 'success.main' : 'text.secondary',
                    }}
                  />
                )}
              </Stack>

              {chrono.length >= 3 && (
                <Box sx={{ width: '100%', height: 42, mb: 1 }}>
                  <svg
                    viewBox="0 0 280 42"
                    width="100%"
                    height="42"
                    preserveAspectRatio="none"
                    aria-label="Chart score trend"
                  >
                    <polyline
                      fill="none"
                      stroke={theme.palette.primary.main}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={chrono
                        .map((pt, idx) => {
                          const x = 6 + (idx / Math.max(1, chrono.length - 1)) * 268;
                          const y = 36 - ((pt.entry.achievement - minAch) / span) * 28;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ')}
                    />
                    {chrono.map((pt, idx) => {
                      const x = 6 + (idx / Math.max(1, chrono.length - 1)) * 268;
                      const y = 36 - ((pt.entry.achievement - minAch) / span) * 28;
                      return (
                        <circle
                          key={pt.entry.key}
                          cx={x}
                          cy={y}
                          r={idx === chrono.length - 1 ? 3.4 : 2.3}
                          fill={theme.palette.primary.main}
                        />
                      );
                    })}
                  </svg>
                </Box>
              )}

              <Stack spacing={0.6}>
                {visibleHistory.map((pt) => {
                  const rStyle = getRankStyle(pt.entry.rank);
                  return (
                    <Stack
                      key={pt.entry.key}
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={1}
                      sx={{
                        px: 1,
                        py: 0.55,
                        borderRadius: 1.5,
                        bgcolor: theme.m3.surfaceContainerLowest,
                      }}
                    >
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        className="mono-num"
                        sx={{ fontSize: '0.7rem' }}
                      >
                        {pt.entry.playedAt || 'Unknown date'}
                      </Typography>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        {pt.deltaFromPrevious !== null && pt.deltaFromPrevious !== 0 && (
                          <Typography
                            variant="caption"
                            className="mono-num"
                            fontWeight={700}
                            sx={{
                              fontSize: '0.68rem',
                              color:
                                pt.deltaFromPrevious > 0 ? 'success.main' : 'text.secondary',
                            }}
                          >
                            {pt.deltaFromPrevious > 0 ? '+' : ''}
                            {pt.deltaFromPrevious.toFixed(4)}%
                          </Typography>
                        )}
                        <Typography variant="caption" className="mono-num" fontWeight={800}>
                          {pt.entry.achievement.toFixed(4)}%
                        </Typography>
                        <Box
                          className="mono-num"
                          sx={{
                            px: 0.55,
                            py: '1px',
                            borderRadius: 0.75,
                            background: rStyle.bg,
                            color: rStyle.color,
                            fontSize: '0.6rem',
                            fontWeight: 900,
                            lineHeight: 1.2,
                          }}
                        >
                          {pt.entry.rank}
                        </Box>
                      </Stack>
                    </Stack>
                  );
                })}
              </Stack>

              {history.length > 5 && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() => setShowAllHistory((v) => !v)}
                  sx={{ mt: 0.5, fontSize: '0.72rem', p: 0.25, minWidth: 0 }}
                >
                  {showAllHistory ? 'Show fewer' : `Show all ${history.length} plays`}
                </Button>
              )}
            </Box>
          );
        })()}

        <Divider />

        {/* Interactive What-If Rating Simulator (not applicable to Utage charts) */}
        {data.chartType !== 'UTAGE' && (
        <Box
          sx={{
            p: 2.2,
            borderRadius: 5,
            bgcolor: theme.m3.primaryContainer,
            color: theme.m3.onPrimaryContainer,
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <AutoAwesomeRoundedIcon fontSize="small" />
              <Typography variant="subtitle2" fontWeight={800}>
                Rating Gain Simulator
              </Typography>
            </Stack>
            <Chip
              size="small"
              clickable
              label={simAp ? 'AP (+1) ✓' : 'AP (+1)'}
              onClick={() => setSimAp((v) => !v)}
              sx={{
                height: 28,
                fontSize: '0.7rem',
                fontWeight: 800,
                bgcolor: simAp ? '#f59e0b' : theme.m3.surfaceContainerLowest,
                color: simAp ? '#fff' : theme.m3.onSurface,
              }}
            />
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography variant="body2">
              Target: <strong className="mono-num">{simTarget.toFixed(2)}%</strong> (
              {getRankFromAchievement(simTarget)})
            </Typography>
            <Typography variant="h6" className="mono-num" fontWeight={800}>
              {simulatedRating} RT
            </Typography>
          </Stack>

          <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap sx={{ mt: 1.2, mb: 0.6 }}>
            {SIM_RANK_PRESETS.map((preset) => {
              const selected = Math.abs(simTarget - preset.value) < 0.001;
              return (
                <Chip
                  key={preset.label}
                  size="small"
                  clickable
                  label={preset.label}
                  aria-label={`Set target rank to ${preset.label}`}
                  onClick={() => setSimTarget(preset.value)}
                  className="mono-num"
                  sx={{
                    minHeight: 28,
                    height: 28,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    borderRadius: 999,
                    bgcolor: selected
                      ? theme.palette.primary.main
                      : theme.m3.surfaceContainerLowest,
                    color: selected ? '#fff' : theme.m3.onSurface,
                  }}
                />
              );
            })}
          </Stack>

          <Box sx={{ px: 1.2 }}>
            <Slider
              aria-label="Target achievement percentage"
              value={simTarget}
              min={97.0}
              max={100.5}
              step={0.05}
              marks={[
                { value: 97.0, label: 'S' },
                { value: 99.0, label: 'SS' },
                { value: 100.0, label: 'SSS' },
                { value: 100.5, label: 'SSS+' },
              ]}
              onChange={(_, v) => setSimTarget(v as number)}
              sx={{
                color: theme.palette.primary.main,
                '& .MuiSlider-markLabel': {
                  color: theme.m3.onPrimaryContainer,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                },
              }}
            />
          </Box>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
            <Chip
              size="small"
              label={
                ratingGainOverCurrent >= 0
                  ? `+${ratingGainOverCurrent} vs current chart`
                  : `${ratingGainOverCurrent} vs current`
              }
              sx={{
                bgcolor: theme.m3.surfaceContainerLowest,
                color: theme.m3.onSurface,
                fontWeight: 700,
              }}
            />
            <Chip
              size="small"
              label={`+${ratingGainOverFloor} net B50 gain`}
              sx={{
                bgcolor: theme.m3.surfaceContainerLowest,
                color: theme.m3.onSurface,
                fontWeight: 700,
              }}
            />
          </Stack>
        </Box>
        )}
      </Stack>

      <PlayCardDialog
        open={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        data={data}
        record={record}
        profile={profile}
        playCount={resolvedStats.playCount}
        lastPlayedAt={effectiveLastPlayedAt}
        allDifficulties={allDifficultyRows}
        totalPlayCount={allDiffTotalPlays}
        loadingPlayStats={loadingSongDetail}
      />

      <CreditPhotoDialog
        credit={creditPhotoOpen ? recordCredit : null}
        profile={profile}
        onClose={() => setCreditPhotoOpen(false)}
      />
    </Drawer>
  );
}
