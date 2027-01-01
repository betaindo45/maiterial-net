import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import StickyNote2RoundedIcon from '@mui/icons-material/StickyNote2Rounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded';
import FavoriteBorderRoundedIcon from '@mui/icons-material/FavoriteBorderRounded';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import FolderRoundedIcon from '@mui/icons-material/FolderRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import type { Difficulty, PlayerProfile, PlayRecord, ServerId, SongScore } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { MarqueeText } from '../components/MarqueeText';
import { LevelTierGridPanel } from '../components/LevelTierGridPanel';
import { PlateTrackerPanel } from '../components/PlateTrackerPanel';
import { RandomSongPickerPanel } from '../components/RandomSongPickerPanel';
import { SkillProfilePanel } from '../components/SkillProfilePanel';
import { DIFFICULTY_META, getNextDxStarInfo, isNearNextDxStar } from '../utils/rating';
import { exportScoresFile, type ScoreExportFormat } from '../utils/scoreExporter';
import {
  computeFolderStats,
  matchesLevelRange,
  TRADITIONAL_LEVELS,
  type LevelFilterMode,
  type SortDirection,
} from '../utils/levelFilter';
import {
  DEFAULT_GRIND_FOLDER_ID,
  useGrindQueue,
  useSongFolders,
} from '../utils/grindQueue';
import {
  buildSongAliasSearchText,
  useCustomSongAliases,
} from '../utils/songAliases';
import { useChartNotes } from '../utils/chartNotes';
import { useSongPlayCountCache } from '../utils/songPlayCountCache';
import {
  mergePlaylogArchiveEntries,
  playRecordToArchivedEntry,
  usePlaylogArchive,
} from '../utils/playlogArchive';
import {
  buildLatestChartPlayedAtMap,
  formatChartMetaLabel,
  getChartPlayedAtKey,
  resolveChartPlayStats,
} from '../utils/playCardStats';
import { useBackHandler } from '../native/backNavigation';

interface SongsPageProps {
  songs: SongScore[];
  recentRecords?: PlayRecord[];
  activeServerId?: ServerId;
  profile?: PlayerProfile | null;
  favoriteTitles?: Set<string>;
  favoritesLoaded?: boolean;
  onLoadFavorites?: () => Promise<void>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  focusSearchRequest?: boolean;
  onFocusSearchHandled?: () => void;
  onInspect: (item: InspectableItem) => void;
}

type SortKey = 'rating' | 'achievement' | 'level' | 'dxPct' | 'dxNextStar' | 'title';

const PAGE_SIZE = 60;

const DIFFS: Array<'All' | Difficulty> = [
  'All',
  'Basic',
  'Advanced',
  'Expert',
  'Master',
  'Re:MASTER',
];

const SongTableRow = memo(function SongTableRow({
  song,
  pinned,
  note,
  playCountLabel,
  showNextStarDelta,
  onTogglePin,
  onInspect,
  primaryContainer,
  onPrimaryContainer,
}: {
  song: SongScore;
  pinned: boolean;
  note?: string;
  playCountLabel?: string;
  showNextStarDelta?: boolean;
  onTogglePin: (song: SongScore) => void;
  onInspect: (item: InspectableItem) => void;
  primaryContainer: string;
  onPrimaryContainer: string;
}) {
  const dxPct = !song.isUnplayed && song.dxScoreMax ? ((song.dxScore / song.dxScoreMax) * 100).toFixed(1) : '—';
  const nextStar = !song.isUnplayed && showNextStarDelta ? getNextDxStarInfo(song.dxScore, song.dxScoreMax) : null;
  return (
    <TableRow
      hover
      onClick={() => onInspect({ kind: 'song', data: song })}
      sx={{
        cursor: 'pointer',
        contentVisibility: 'auto',
        containIntrinsicSize: '64px',
        opacity: song.isUnplayed ? 0.78 : 1,
      }}
    >
      <TableCell sx={{ py: 1.2, px: 1.5, overflow: 'hidden' }}>
        <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0 }}>
          <Tooltip title={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}>
            <IconButton
              size="small"
              aria-label={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(song);
              }}
              sx={{ p: 0.4, color: pinned ? 'warning.main' : 'text.disabled' }}
            >
              {pinned ? (
                <BookmarkRoundedIcon fontSize="small" />
              ) : (
                <BookmarkBorderRoundedIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
          <SongArtThumb
            title={song.title}
            difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
            jacketUrl={song.jacketUrl}
            size={38}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
              <MarqueeText variant="subtitle2" fontWeight={700}>
                {song.title}
              </MarqueeText>
              {note && (
                <Tooltip title={note}>
                  <StickyNote2RoundedIcon sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }} />
                </Tooltip>
              )}
            </Stack>
            <MarqueeText variant="caption" color="text.secondary">
              {song.artist ? `${song.artist}` : song.genre}
              {song.bpm ? ` • ${song.bpm} BPM` : ''}
              {playCountLabel ? ` • ${playCountLabel}` : ''}
            </MarqueeText>
          </Box>
        </Stack>
      </TableCell>
      <TableCell sx={{ px: 1 }}>
        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
          <DifficultyPill
            difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
            level={song.level}
          />
          <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
        </Stack>
      </TableCell>
      <TableCell align="right" sx={{ px: 1, whiteSpace: 'nowrap' }}>
        <Typography
          variant="subtitle2"
          className="mono-num"
          fontWeight={800}
          color={song.isUnplayed ? 'text.secondary' : 'text.primary'}
        >
          {song.isUnplayed ? 'Unplayed' : `${song.achievement.toFixed(4)}%`}
        </Typography>
      </TableCell>
      <TableCell sx={{ px: 1 }}>
        {song.isUnplayed ? (
          <Typography variant="caption" color="text.disabled">
            —
          </Typography>
        ) : (
          <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
        )}
      </TableCell>
      <TableCell align="right" sx={{ px: 1, whiteSpace: 'nowrap' }}>
        {song.isUnplayed ? (
          <Typography variant="caption" color="text.disabled">
            —
          </Typography>
        ) : (
          <>
            <Typography variant="caption" className="mono-num" fontWeight={700} display="block">
              {song.dxScore.toLocaleString()}
            </Typography>
            <Typography variant="caption" color="text.secondary" className="mono-num">
              {dxPct}%
            </Typography>
            {nextStar && (
              <Typography
                variant="caption"
                className="mono-num"
                display="block"
                sx={{ fontSize: '0.66rem', fontWeight: 800, color: '#d97706' }}
              >
                +{nextStar.pointsNeeded} → {nextStar.nextStar}★
              </Typography>
            )}
          </>
        )}
      </TableCell>
      <TableCell align="right" sx={{ px: 1.5, whiteSpace: 'nowrap' }}>
        <Chip
          size="small"
          label={song.isUnplayed || song.chartType === 'UTAGE' ? '—' : song.rating}
          className="mono-num"
          sx={{
            fontWeight: 800,
            bgcolor: primaryContainer,
            color: onPrimaryContainer,
          }}
        />
      </TableCell>
    </TableRow>
  );
});

const SongGridCard = memo(function SongGridCard({
  song,
  pinned,
  note,
  playCountLabel,
  onTogglePin,
  onInspect,
  primaryMain,
  primaryContainer,
  onPrimaryContainer,
  outlineVariant,
}: {
  song: SongScore;
  pinned: boolean;
  note?: string;
  playCountLabel?: string;
  onTogglePin: (song: SongScore) => void;
  onInspect: (item: InspectableItem) => void;
  primaryMain: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  outlineVariant: string;
}) {
  return (
    <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => onInspect({ kind: 'song', data: song })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: song });
        }}
        sx={{
          height: '100%',
          cursor: 'pointer',
          contentVisibility: 'auto',
          containIntrinsicSize: '156px',
          opacity: song.isUnplayed ? 0.8 : 1,
          '&:hover': { borderColor: primaryMain },
        }}
      >
        <CardContent sx={{ p: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <SongArtThumb
              title={song.title}
              difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
              jacketUrl={song.jacketUrl}
              size={50}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                <MarqueeText variant="subtitle2" fontWeight={800}>
                  {song.title}
                </MarqueeText>
                {note && (
                  <Tooltip title={note}>
                    <StickyNote2RoundedIcon sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }} />
                  </Tooltip>
                )}
              </Stack>
              <MarqueeText variant="caption" color="text.secondary">
                {song.artist || song.genre}
                {song.bpm ? ` • ${song.bpm} BPM` : ''}
                {playCountLabel ? ` • ${playCountLabel}` : ''}
              </MarqueeText>
              <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.6 }}>
                <DifficultyPill
                  difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
                  level={song.level}
                />
                <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
              </Stack>
            </Box>
            <Stack direction="row" spacing={0.2} alignItems="center">
              <Tooltip title={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}>
                <IconButton
                  size="small"
                  aria-label={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePin(song);
                  }}
                  sx={{ color: pinned ? 'warning.main' : 'text.disabled' }}
                >
                  {pinned ? (
                    <BookmarkRoundedIcon fontSize="small" />
                  ) : (
                    <BookmarkBorderRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
              <Chip
                size="small"
                label={song.isUnplayed || song.chartType === 'UTAGE' ? '—' : song.rating}
                className="mono-num"
                sx={{
                  fontWeight: 800,
                  bgcolor: primaryContainer,
                  color: onPrimaryContainer,
                }}
              />
            </Stack>
          </Stack>

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mt: 1.5, pt: 1.2, borderTop: `1px solid ${outlineVariant}44` }}
          >
            <Typography
              variant="subtitle1"
              className="mono-num"
              fontWeight={800}
              color={song.isUnplayed ? 'text.secondary' : 'text.primary'}
            >
              {song.isUnplayed ? 'Unplayed' : `${song.achievement.toFixed(4)}%`}
            </Typography>
            {!song.isUnplayed && (
              <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
            )}
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );
});

const SongMobileListRow = memo(function SongMobileListRow({
  song,
  pinned,
  note,
  playCountLabel,
  showNextStarDelta,
  onTogglePin,
  onInspect,
  primaryContainer,
  onPrimaryContainer,
  outlineVariant,
  hoverBg,
  isLast,
}: {
  song: SongScore;
  pinned: boolean;
  note?: string;
  playCountLabel?: string;
  showNextStarDelta?: boolean;
  onTogglePin: (song: SongScore) => void;
  onInspect: (item: InspectableItem) => void;
  primaryContainer: string;
  onPrimaryContainer: string;
  outlineVariant: string;
  hoverBg: string;
  isLast: boolean;
}) {
  const diffColor =
    song.chartType === 'UTAGE' ? '#EC4899' : DIFFICULTY_META[song.difficulty]?.color || '#9333EA';
  const dxPct = !song.isUnplayed && song.dxScoreMax ? `${((song.dxScore / song.dxScoreMax) * 100).toFixed(1)}%` : null;
  const nextStar = !song.isUnplayed && showNextStarDelta ? getNextDxStarInfo(song.dxScore, song.dxScoreMax) : null;

  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={() => onInspect({ kind: 'song', data: song })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInspect({ kind: 'song', data: song });
        }
      }}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'stretch',
        gap: 1.25,
        px: 1.5,
        py: 1.3,
        pl: 2,
        cursor: 'pointer',
        opacity: song.isUnplayed ? 0.8 : 1,
        borderBottom: isLast ? 'none' : `1px solid ${outlineVariant}44`,
        contentVisibility: 'auto',
        containIntrinsicSize: '112px',
        transition: 'background-color 120ms ease',
        '&:active': { bgcolor: hoverBg },
      }}
    >
      {/* Left difficulty accent bar */}
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          top: 8,
          bottom: 8,
          width: 4,
          borderRadius: '0 4px 4px 0',
          bgcolor: diffColor,
        }}
      />

      <Box sx={{ pt: 0.25, flexShrink: 0 }}>
        <SongArtThumb
          title={song.title}
          difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
          jacketUrl={song.jacketUrl}
          size={46}
        />
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        {/* Row 1: Title + Rating */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Stack direction="row" spacing={0.4} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
            <MarqueeText
              variant="subtitle2"
              fontWeight={800}
              sx={{ minWidth: 0, lineHeight: 1.25 }}
            >
              {song.title}
            </MarqueeText>
            {note && (
              <Tooltip title={note}>
                <StickyNote2RoundedIcon sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }} />
              </Tooltip>
            )}
          </Stack>
          <Stack direction="row" spacing={0.4} alignItems="center" sx={{ flexShrink: 0 }}>
            <IconButton
              size="small"
              aria-label={pinned ? 'Remove from Grind List' : 'Pin to Grind List'}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(song);
              }}
              sx={{
                minWidth: 32,
                minHeight: 32,
                p: 0.75,
                color: pinned ? 'warning.main' : 'text.disabled',
              }}
            >
              {pinned ? (
                <BookmarkRoundedIcon sx={{ fontSize: 18 }} />
              ) : (
                <BookmarkBorderRoundedIcon sx={{ fontSize: 18 }} />
              )}
            </IconButton>
            <Chip
              size="small"
              label={
                song.isUnplayed
                  ? 'NEW'
                  : song.chartType === 'UTAGE'
                    ? 'UTAGE'
                    : `${song.rating} RT`
              }
              className="mono-num"
              sx={{
                height: 21,
                fontSize: '0.7rem',
                fontWeight: 800,
                flexShrink: 0,
                bgcolor: primaryContainer,
                color: onPrimaryContainer,
              }}
            />
          </Stack>
        </Stack>

        {/* Row 2: Artist & BPM & Cached Playcount */}
        <MarqueeText
          variant="caption"
          color="text.secondary"
          sx={{ fontSize: '0.72rem', mt: 0.15 }}
        >
          {song.artist || song.genre}
          {song.bpm ? ` • ${song.bpm} BPM` : ''}
          {song.version ? ` • ${song.version}` : ''}
          {playCountLabel ? ` • ${playCountLabel}` : ''}
        </MarqueeText>

        {/* Row 3: Difficulty + DX/STD + Achievement % */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          spacing={1}
          sx={{ mt: 0.7 }}
        >
          <Stack direction="row" spacing={0.55} alignItems="center" sx={{ minWidth: 0 }}>
            <DifficultyPill
              difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
              level={song.level}
            />
            <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
          </Stack>
          <Typography
            variant="subtitle2"
            className="mono-num"
            fontWeight={800}
            color={song.isUnplayed ? 'text.secondary' : 'text.primary'}
            sx={{ flexShrink: 0, fontSize: '0.9rem' }}
          >
            {song.isUnplayed ? 'Unplayed' : `${song.achievement.toFixed(4)}%`}
          </Typography>
        </Stack>

        {/* Row 4: Medals + DX Score */}
        {!song.isUnplayed && (
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mt: 0.6 }}
          >
            <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
            <Typography
              variant="caption"
              className="mono-num"
              color="text.secondary"
              sx={{ fontSize: '0.7rem', ml: 'auto' }}
            >
              DX {song.dxScore.toLocaleString()}
              {dxPct ? ` (${dxPct})` : ''}
              {nextStar ? ` • +${nextStar.pointsNeeded}→${nextStar.nextStar}★` : ''}
            </Typography>
          </Stack>
        )}
      </Box>
    </Box>
  );
});

export function SongsPage({
  songs,
  recentRecords = [],
  activeServerId = 'intl',
  profile,
  favoriteTitles,
  favoritesLoaded = false,
  onLoadFavorites,
  searchQuery,
  onSearchChange,
  onClearSearch,
  focusSearchRequest = false,
  onFocusSearchHandled,
  onInspect,
}: SongsPageProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [subMode, setSubMode] = useState<'library' | 'tier' | 'plates' | 'random' | 'skill'>('library');
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty>('All');
  const [chartType, setChartType] = useState<'ALL' | 'DX' | 'STD' | 'UTAGE'>('ALL');
  const [medalFilter, setMedalFilter] = useState<string>('all');
  const [levelMode, setLevelMode] = useState<LevelFilterMode>('level');
  const [minLevel, setMinLevel] = useState<string>('');
  const [maxLevel, setMaxLevel] = useState<string>('');
  const [minConstantStr, setMinConstantStr] = useState<string>('');
  const [maxConstantStr, setMaxConstantStr] = useState<string>('');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [versionFilter, setVersionFilter] = useState<string>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [folderMenuAnchor, setFolderMenuAnchor] = useState<HTMLElement | null>(null);
  const [folderManagerOpen, setFolderManagerOpen] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [loadingFavorites, setLoadingFavorites] = useState<boolean>(false);
  const [nearDxStarOnly, setNearDxStarOnly] = useState<boolean>(false);
  const [showUnplayed, setShowUnplayed] = useState<boolean>(false);
  const [unplayedCharts, setUnplayedCharts] = useState<SongScore[]>([]);
  const [loadingUnplayed, setLoadingUnplayed] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortKey>('rating');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const prevSearchQueryRef = useRef<string>(searchQuery);
  const grindQueue = useGrindQueue();
  const songFolders = useSongFolders();
  const customAliases = useCustomSongAliases();
  const chartNotes = useChartNotes();
  const playCountCache = useSongPlayCountCache(profile?.source === 'demo' ? 'demo' : 'live');
  const playlogArchive = usePlaylogArchive(profile?.name);
  const catalogRegion: 'intl' | 'jp' = activeServerId === 'jp' ? 'jp' : 'intl';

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

  useBackHandler(folderManagerOpen, () => setFolderManagerOpen(false));

  // Switch back to Score Library when the user edits search from the desktop AppBar while on another subtab
  useEffect(() => {
    const prev = prevSearchQueryRef.current;
    prevSearchQueryRef.current = searchQuery;
    if (searchQuery !== prev && searchQuery.trim() && subMode !== 'library') {
      setSubMode('library');
    }
  }, [searchQuery, subMode]);

  // Handle top-bar search icon tap: switch to Score Library, scroll to inline bar, and focus
  useEffect(() => {
    if (!focusSearchRequest) return;
    if (subMode !== 'library') {
      setSubMode('library');
      return;
    }
    const input = searchInputRef.current;
    if (input) {
      input.focus({ preventScroll: true });
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    onFocusSearchHandled?.();
  }, [focusSearchRequest, subMode, onFocusSearchHandled]);

  const activeFolder = useMemo(
    () =>
      selectedFolderId === 'all'
        ? null
        : songFolders.folders.find((f) => f.id === selectedFolderId) || null,
    [selectedFolderId, songFolders.folders]
  );

  useEffect(() => {
    if (selectedFolderId !== 'all' && !activeFolder) {
      setSelectedFolderId('all');
    }
  }, [selectedFolderId, activeFolder]);

  const getPlayCountLabel = useCallback(
    (song: SongScore): string | undefined => {
      if (song.isUnplayed) return undefined;
      const stats = resolveChartPlayStats({
        difficulty: song.difficulty,
        isUnplayed: song.isUnplayed,
        cached: playCountCache.getForSong(song),
        historyLastPlayedAt: latestPlayedAtMap.get(getChartPlayedAtKey(song)),
      });
      return formatChartMetaLabel(stats);
    },
    [playCountCache, latestPlayedAtMap]
  );

  const handleToggleFavoritesFilter = async () => {
    const next = !favoritesOnly;
    setFavoritesOnly(next);
    if (next && !favoritesLoaded && onLoadFavorites) {
      setLoadingFavorites(true);
      try {
        await onLoadFavorites();
      } finally {
        setLoadingFavorites(false);
      }
    }
  };

  useEffect(() => {
    if (!showUnplayed) return;
    let cancelled = false;
    setLoadingUnplayed(true);
    import('../native/browserSongCatalog')
      .then((mod) => mod.buildUnplayedCatalogCharts(songs, catalogRegion))
      .then((list) => {
        if (!cancelled) setUnplayedCharts(list);
      })
      .catch(() => {
        if (!cancelled) setUnplayedCharts([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingUnplayed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showUnplayed, songs, catalogRegion]);

  const combinedSongs = useMemo(
    () => (showUnplayed && unplayedCharts.length > 0 ? [...songs, ...unplayedCharts] : songs),
    [songs, showUnplayed, unplayedCharts]
  );

  const parsedMinConst = useMemo(() => {
    const t = minConstantStr.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 1 && n <= 15.5 ? n : null;
  }, [minConstantStr]);

  const parsedMaxConst = useMemo(() => {
    const t = maxConstantStr.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 1 && n <= 15.5 ? n : null;
  }, [maxConstantStr]);

  const hasLevelRangeFilter =
    levelMode === 'level'
      ? Boolean(minLevel || maxLevel)
      : parsedMinConst !== null || parsedMaxConst !== null;

  const nearDxStarCount = useMemo(
    () => songs.filter((s) => !s.isUnplayed && isNearNextDxStar(s.dxScore, s.dxScoreMax)).length,
    [songs]
  );

  const activeExtraFilterCount =
    (chartType !== 'ALL' ? 1 : 0) +
    (hasLevelRangeFilter ? 1 : 0) +
    (genreFilter !== 'all' ? 1 : 0) +
    (versionFilter !== 'all' ? 1 : 0) +
    (medalFilter !== 'all' ? 1 : 0) +
    (selectedFolderId !== 'all' ? 1 : 0) +
    (favoritesOnly ? 1 : 0) +
    (nearDxStarOnly ? 1 : 0);

  const handleResetExtraFilters = () => {
    setChartType('ALL');
    setMinLevel('');
    setMaxLevel('');
    setMinConstantStr('');
    setMaxConstantStr('');
    setGenreFilter('all');
    setVersionFilter('all');
    setMedalFilter('all');
    setSelectedFolderId('all');
    setFavoritesOnly(false);
    setNearDxStarOnly(false);
    setShowUnplayed(false);
  };

  const handleSortFieldChange = (nextKey: SortKey) => {
    setSortBy(nextKey);
    setSortDir(nextKey === 'title' || nextKey === 'dxNextStar' ? 'asc' : 'desc');
  };

  const handleTableHeaderSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      handleSortFieldChange(key);
    }
  };

  const deferredQuery = useDeferredValue(searchQuery);

  // Precompute lowercase search haystacks (title, artist, metadata + offline kana->romaji & aliases)
  const indexedSongs = useMemo(
    () =>
      combinedSongs.map((s) => ({
        song: s,
        hay: `${s.title} ${s.artist || ''} ${buildSongAliasSearchText(s.title, s.artist, customAliases.aliases)} ${s.genre} ${s.version || ''} ${s.noteDesigner || ''} ${s.bpm || ''} ${s.level} ${s.chartType === 'UTAGE' ? `utage ${s.utageType || ''}` : s.difficulty}`.toLowerCase(),
      })),
    [combinedSongs, customAliases.aliases]
  );

  const genres = useMemo(() => {
    const set = new Set(combinedSongs.map((s) => s.genre).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [combinedSongs]);

  const versions = useMemo(() => {
    const set = new Set(
      combinedSongs
        .map((s) => (s.version || '').trim())
        .filter((v) => v.length > 0)
    );
    return ['all', ...Array.from(set)];
  }, [combinedSongs]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: SongScore[] = [];
    const rangeCriteria = {
      mode: levelMode,
      minLevel,
      maxLevel,
      minConstant: parsedMinConst,
      maxConstant: parsedMaxConst,
    };
    for (let i = 0; i < indexedSongs.length; i++) {
      const { song: s, hay } = indexedSongs[i];
      if (diffFilter !== 'All' && (s.chartType === 'UTAGE' || s.difficulty !== diffFilter)) continue;
      if (chartType !== 'ALL' && s.chartType !== chartType) continue;
      if (selectedFolderId !== 'all' && !songFolders.isInFolder(selectedFolderId, s)) continue;
      if (favoritesOnly && (!favoriteTitles || !favoriteTitles.has(s.title.trim().toLowerCase()))) continue;
      if (nearDxStarOnly && (s.isUnplayed || !isNearNextDxStar(s.dxScore, s.dxScoreMax))) continue;
      if (!matchesLevelRange(s, rangeCriteria)) continue;
      if (genreFilter !== 'all' && s.genre !== genreFilter) continue;
      if (versionFilter !== 'all' && (s.version || '').trim() !== versionFilter) continue;
      if (medalFilter === 'unplayed' && !s.isUnplayed) continue;
      if (medalFilter === 'sss+' && (s.isUnplayed || s.rank !== 'SSS+')) continue;
      if (medalFilter === 'under-sss+' && s.achievement >= 100.5) continue;
      if (medalFilter === 'near-sss+' && (s.isUnplayed || s.achievement < 99.5 || s.achievement >= 100.5)) continue;
      if (medalFilter === 'under-sss' && s.achievement >= 100.0) continue;
      if (medalFilter === 'ap' && (s.isUnplayed || (s.fc !== 'AP' && s.fc !== 'AP+'))) continue;
      if (medalFilter === 'no-ap' && (s.fc === 'AP' || s.fc === 'AP+')) continue;
      if (medalFilter === 'fc' && (s.isUnplayed || !s.fc)) continue;
      if (medalFilter === 'no-fc' && s.fc) continue;
      if (medalFilter === 'fdx' && (s.isUnplayed || (s.fs !== 'FDX' && s.fs !== 'FDX+'))) continue;
      if (medalFilter === 'fs' && (s.isUnplayed || !s.fs)) continue;
      if (q && !hay.includes(q)) continue;
      out.push(s);
    }
    const dir = sortDir === 'asc' ? 1 : -1;
    return out.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'achievement':
          cmp = a.achievement - b.achievement;
          break;
        case 'level':
          cmp = a.levelValue - b.levelValue || a.achievement - b.achievement;
          break;
        case 'dxPct': {
          const pctA = a.dxScoreMax ? a.dxScore / a.dxScoreMax : 0;
          const pctB = b.dxScoreMax ? b.dxScore / b.dxScoreMax : 0;
          cmp = pctA - pctB;
          break;
        }
        case 'dxNextStar': {
          const infoA = a.isUnplayed ? null : getNextDxStarInfo(a.dxScore, a.dxScoreMax);
          const infoB = b.isUnplayed ? null : getNextDxStarInfo(b.dxScore, b.dxScoreMax);
          if (!infoA && !infoB) return 0;
          if (!infoA) return 1; // Always sink unplayed and 5★ charts to the bottom
          if (!infoB) return -1;
          cmp = infoA.pointsNeeded - infoB.pointsNeeded || infoA.pctNeeded - infoB.pctNeeded;
          break;
        }
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'rating':
        default:
          cmp = a.rating - b.rating || a.achievement - b.achievement;
          break;
      }
      return cmp * dir;
    });
  }, [
    indexedSongs,
    deferredQuery,
    diffFilter,
    chartType,
    selectedFolderId,
    songFolders,
    favoritesOnly,
    favoriteTitles,
    nearDxStarOnly,
    levelMode,
    minLevel,
    maxLevel,
    parsedMinConst,
    parsedMaxConst,
    genreFilter,
    versionFilter,
    medalFilter,
    sortBy,
    sortDir,
  ]);

  const folderStats = useMemo(() => computeFolderStats(filtered), [filtered]);

  // Reset progressive render window whenever filters or sort change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    deferredQuery,
    diffFilter,
    chartType,
    selectedFolderId,
    favoritesOnly,
    nearDxStarOnly,
    levelMode,
    minLevel,
    maxLevel,
    parsedMinConst,
    parsedMaxConst,
    genreFilter,
    versionFilter,
    medalFilter,
    sortBy,
    sortDir,
    viewMode,
  ]);

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE));
  }, [filtered.length]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleCount >= filtered.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length, loadMore]);

  const visibleSongs = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const hasMore = visibleCount < filtered.length;

  const handleExport = async (format: ScoreExportFormat) => {
    setExportAnchor(null);
    await exportScoresFile(format, { songs });
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ maxWidth: '100%' }}>
        <Tabs
          value={subMode}
          onChange={(_, v) => setSubMode(v)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            display: 'inline-flex',
            maxWidth: '100%',
            bgcolor: theme.m3.surfaceContainerHigh,
            borderRadius: 999,
            p: 0.5,
            minHeight: 42,
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              borderRadius: 999,
              minHeight: 36,
              px: { xs: 1.8, sm: 2.5 },
              '&.Mui-selected': {
                bgcolor: theme.m3.secondaryContainer,
                color: theme.m3.onSecondaryContainer,
              },
            },
          }}
        >
          <Tab value="library" label="Score Library" />
          <Tab value="tier" label="Tier Grid" />
          <Tab value="skill" label="Skill Profile" />
          <Tab value="plates" label="Plate Tracker" />
          <Tab value="random" label="Random Picker" />
        </Tabs>
      </Box>

      {subMode === 'tier' ? (
        <LevelTierGridPanel
          songs={songs}
          activeServerId={activeServerId}
          profile={profile}
          onInspect={onInspect}
        />
      ) : subMode === 'skill' ? (
        <SkillProfilePanel songs={songs} />
      ) : subMode === 'plates' ? (
        <PlateTrackerPanel songs={songs} onInspect={onInspect} />
      ) : subMode === 'random' ? (
        <RandomSongPickerPanel songs={songs} onInspect={onInspect} />
      ) : (
        <>
          {/* Compact Controls + Filter Surface */}
          <Card>
        <CardContent sx={{ p: { xs: 1.5, sm: 2.25 } }}>
          {isMobile && (
            <TextField
              fullWidth
              size="small"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  searchInputRef.current?.blur();
                }
              }}
              placeholder="Search songs, romaji, aliases, artists, BPM…"
              inputRef={searchInputRef}
              sx={{
                mb: 1.4,
                '& .MuiOutlinedInput-root': {
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                  '& fieldset': {
                    borderColor: searchQuery.trim()
                      ? theme.palette.primary.main
                      : `${theme.m3.outlineVariant}88`,
                  },
                  '&:hover fieldset': { borderColor: theme.m3.outline },
                  '&.Mui-focused fieldset': { borderColor: theme.palette.primary.main },
                },
              }}
              slotProps={{
                htmlInput: {
                  id: 'songs-inline-search-input',
                  enterKeyHint: 'search',
                },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon
                        fontSize="small"
                        color={searchQuery.trim() ? 'primary' : 'action'}
                      />
                    </InputAdornment>
                  ),
                  endAdornment: searchQuery ? (
                    <InputAdornment position="end">
                      <Chip
                        size="small"
                        label={filtered.length.toLocaleString()}
                        className="mono-num"
                        sx={{
                          height: 22,
                          mr: 0.4,
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                        }}
                      />
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label="Clear search"
                        onClick={() => {
                          onClearSearch();
                          searchInputRef.current?.focus();
                        }}
                      >
                        <CloseRoundedIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                },
              }}
            />
          )}

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mb: 1.4 }}
          >
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {!isMobile && searchQuery && (
                <Chip
                  label={`Query: "${searchQuery}"`}
                  onDelete={onClearSearch}
                  deleteIcon={<ClearRoundedIcon />}
                  color="primary"
                  variant="outlined"
                />
              )}
              <FormControlLabel
                sx={{
                  m: 0,
                  px: 1.1,
                  py: 0.2,
                  minHeight: 34,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${showUnplayed ? theme.palette.primary.main : theme.m3.outlineVariant}`,
                }}
                control={
                  <Switch
                    size="small"
                    checked={showUnplayed}
                    onChange={(_, checked) => {
                      setShowUnplayed(checked);
                      if (!checked && medalFilter === 'unplayed') setMedalFilter('all');
                    }}
                    inputProps={{ 'aria-label': 'Include unplayed catalog charts' }}
                  />
                }
                label={
                  <Stack direction="row" spacing={0.6} alignItems="center">
                    <Typography variant="caption" fontWeight={700} sx={{ whiteSpace: 'nowrap' }}>
                      {showUnplayed && !loadingUnplayed
                        ? `Unplayed (+${unplayedCharts.length.toLocaleString()})`
                        : `Include Unplayed`}
                    </Typography>
                    {loadingUnplayed && <CircularProgress size={12} />}
                  </Stack>
                }
              />
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center">
              <Button
                variant="outlined"
                size="small"
                startIcon={<DownloadRoundedIcon />}
                disabled={songs.length === 0}
                onClick={(e) => setExportAnchor(e.currentTarget)}
              >
                Export
              </Button>
              <Menu
                anchorEl={exportAnchor}
                open={Boolean(exportAnchor)}
                onClose={() => setExportAnchor(null)}
              >
                <MenuItem onClick={() => void handleExport('library-csv')}>
                  All Scores (CSV Spreadsheet)
                </MenuItem>
                <MenuItem onClick={() => void handleExport('library-json')}>
                  Full Backup (JSON)
                </MenuItem>
                <MenuItem onClick={() => void handleExport('dxrating-json')}>
                  DXRating.net Format (JSON)
                </MenuItem>
              </Menu>
              {!isMobile && (
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={viewMode}
                  onChange={(_, v) => v && setViewMode(v)}
                  sx={{
                    bgcolor: theme.m3.surfaceContainerHigh,
                    borderRadius: 999,
                    '& .MuiToggleButton-root': { border: 'none', borderRadius: 999, px: 1.5 },
                  }}
                >
                  <ToggleButton value="table" aria-label="Table view">
                    <Tooltip title="Compact Table">
                      <ViewListRoundedIcon fontSize="small" />
                    </Tooltip>
                  </ToggleButton>
                  <ToggleButton value="grid" aria-label="Grid view">
                    <Tooltip title="Visual Cards">
                      <GridViewRoundedIcon fontSize="small" />
                    </Tooltip>
                  </ToggleButton>
                </ToggleButtonGroup>
              )}
            </Stack>
          </Stack>

          {/* Difficulty & Quick Filter Chips (single horizontal scroll row on mobile) */}
          <Stack
            direction="row"
            spacing={0.8}
            alignItems="center"
            sx={{
              mb: 1.5,
              flexWrap: { xs: 'nowrap', sm: 'wrap' },
              overflowX: { xs: 'auto', sm: 'visible' },
              pb: { xs: 0.4, sm: 0 },
              gap: { sm: 0.8 },
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
              '& > *': { flexShrink: 0 },
            }}
          >
            {DIFFS.map((d) => {
              const active = diffFilter === d;
              const diffColor = d === 'All' ? theme.palette.primary.main : DIFFICULTY_META[d].color;
              return (
                <Chip
                  key={d}
                  label={d}
                  onClick={() => {
                    setDiffFilter(d);
                    if (d !== 'All' && chartType === 'UTAGE') setChartType('ALL');
                  }}
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
                    bgcolor: active ? diffColor : theme.m3.surfaceContainerHigh,
                    color: active ? '#fff' : theme.m3.onSurfaceVariant,
                    '&:hover': {
                      bgcolor: active ? diffColor : theme.m3.surfaceContainerHighest,
                    },
                  }}
                />
              );
            })}
            <Chip
              icon={
                activeFolder ? (
                  <FolderRoundedIcon sx={{ fontSize: 16, color: '#fff !important' }} />
                ) : (
                  <FolderOutlinedIcon sx={{ fontSize: 16 }} />
                )
              }
              label={
                activeFolder
                  ? `${activeFolder.name} (${activeFolder.charts.length})`
                  : songFolders.folders.length > 1
                    ? `Folders (${songFolders.folders.length})`
                    : `Grind List (${grindQueue.count})`
              }
              onClick={(e) => setFolderMenuAnchor(e.currentTarget)}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: activeFolder ? '#D97706' : theme.m3.surfaceContainerHigh,
                color: activeFolder ? '#fff' : theme.m3.onSurfaceVariant,
                '&:hover': {
                  bgcolor: activeFolder ? '#B45309' : theme.m3.surfaceContainerHighest,
                },
              }}
            />
            <Chip
              icon={
                loadingFavorites ? (
                  <CircularProgress size={14} color="inherit" />
                ) : favoritesOnly ? (
                  <FavoriteRoundedIcon sx={{ fontSize: 16, color: '#fff !important' }} />
                ) : (
                  <FavoriteBorderRoundedIcon sx={{ fontSize: 16, color: '#ec4899' }} />
                )
              }
              label={
                favoritesLoaded && favoriteTitles
                  ? `Favorites (${favoriteTitles.size})`
                  : 'Favorites'
              }
              onClick={() => void handleToggleFavoritesFilter()}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: favoritesOnly ? '#EC4899' : theme.m3.surfaceContainerHigh,
                color: favoritesOnly ? '#fff' : theme.m3.onSurfaceVariant,
                '&:hover': {
                  bgcolor: favoritesOnly ? '#DB2777' : theme.m3.surfaceContainerHighest,
                },
              }}
            />
            <Chip
              icon={
                <StarRoundedIcon
                  sx={{ fontSize: 16, color: nearDxStarOnly ? '#fff !important' : '#f59e0b' }}
                />
              }
              label={`Near Next ★ (${nearDxStarCount})`}
              onClick={() => {
                const next = !nearDxStarOnly;
                setNearDxStarOnly(next);
                if (next) {
                  setSortBy('dxNextStar');
                  setSortDir('asc');
                }
              }}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: nearDxStarOnly ? '#F59E0B' : theme.m3.surfaceContainerHigh,
                color: nearDxStarOnly ? '#fff' : theme.m3.onSurfaceVariant,
                '&:hover': {
                  bgcolor: nearDxStarOnly ? '#D97706' : theme.m3.surfaceContainerHighest,
                },
              }}
            />
          </Stack>

          {/* Mobile Always-Visible Sort + Asc/Desc + Collapsible Filters Bar */}
          {isMobile && (
            <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: mobileFiltersOpen ? 1.5 : 0 }}>
              <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
                <InputLabel>Sort By</InputLabel>
                <Select
                  label="Sort By"
                  value={sortBy}
                  onChange={(e) => handleSortFieldChange(e.target.value as SortKey)}
                >
                  <MenuItem value="rating">DX Rating</MenuItem>
                  <MenuItem value="achievement">Achievement %</MenuItem>
                  <MenuItem value="level">Chart Constant</MenuItem>
                  <MenuItem value="dxPct">DX Score %</MenuItem>
                  <MenuItem value="dxNextStar">Pts to Next DX ★</MenuItem>
                  <MenuItem value="title">Song Title</MenuItem>
                </Select>
              </FormControl>

              <Tooltip title={sortDir === 'desc' ? 'Descending (High → Low)' : 'Ascending (Low → High)'}>
                <IconButton
                  size="small"
                  aria-label="Toggle sort direction"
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

              <Button
                size="small"
                variant={mobileFiltersOpen || activeExtraFilterCount > 0 ? 'contained' : 'outlined'}
                startIcon={<FilterListRoundedIcon fontSize="small" />}
                endIcon={
                  mobileFiltersOpen ? (
                    <ExpandLessRoundedIcon fontSize="small" />
                  ) : (
                    <ExpandMoreRoundedIcon fontSize="small" />
                  )
                }
                onClick={() => setMobileFiltersOpen((v) => !v)}
                sx={{ flexShrink: 0, height: 40, px: 1.5 }}
              >
                {activeExtraFilterCount > 0 ? `Filters (${activeExtraFilterCount})` : 'Filters'}
              </Button>
            </Stack>
          )}

          {/* Secondary Filter Controls (Collapsible on Mobile, Always Open on Tablet/Desktop) */}
          <Collapse in={!isMobile || mobileFiltersOpen} unmountOnExit={false}>
            <Grid container spacing={1.5} alignItems="center">
              <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Chart Type</InputLabel>
                  <Select
                    label="Chart Type"
                    value={chartType}
                    onChange={(e) => {
                      const next = e.target.value as 'ALL' | 'DX' | 'STD' | 'UTAGE';
                      setChartType(next);
                      if (next === 'UTAGE') setDiffFilter('All');
                    }}
                  >
                    <MenuItem value="ALL">All (DX + STD + UTAGE)</MenuItem>
                    <MenuItem value="DX">DX Charts</MenuItem>
                    <MenuItem value="STD">Standard Charts</MenuItem>
                    <MenuItem value="UTAGE">Utage Charts</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {/* Level vs Chart Constant Mode + Min/Max */}
              <Grid size={{ xs: 12, sm: 8, md: 4.5 }}>
                <Stack direction="row" spacing={0.8} alignItems="center">
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={levelMode}
                    onChange={(_, v: LevelFilterMode | null) => v && setLevelMode(v)}
                    aria-label="Level filter mode"
                    sx={{ flexShrink: 0 }}
                  >
                    <ToggleButton value="level" sx={{ textTransform: 'none', fontWeight: 700, px: 1.1, py: 0.85 }}>
                      Level
                    </ToggleButton>
                    <ToggleButton value="constant" sx={{ textTransform: 'none', fontWeight: 700, px: 1.1, py: 0.85 }}>
                      Constant
                    </ToggleButton>
                  </ToggleButtonGroup>

                  {levelMode === 'level' ? (
                    <>
                      <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
                        <InputLabel>Min Lv</InputLabel>
                        <Select
                          label="Min Lv"
                          value={minLevel}
                          onChange={(e) => setMinLevel(e.target.value)}
                        >
                          <MenuItem value="">Any</MenuItem>
                          {TRADITIONAL_LEVELS.map((lv) => (
                            <MenuItem key={lv} value={lv}>
                              {lv}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
                        <InputLabel>Max Lv</InputLabel>
                        <Select
                          label="Max Lv"
                          value={maxLevel}
                          onChange={(e) => setMaxLevel(e.target.value)}
                        >
                          <MenuItem value="">Any</MenuItem>
                          {TRADITIONAL_LEVELS.map((lv) => (
                            <MenuItem key={lv} value={lv}>
                              {lv}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </>
                  ) : (
                    <>
                      <TextField
                        size="small"
                        type="number"
                        label="Min CC"
                        placeholder="1.0"
                        value={minConstantStr}
                        onChange={(e) => setMinConstantStr(e.target.value)}
                        slotProps={{ htmlInput: { min: 1, max: 15.5, step: 0.1 } }}
                        sx={{ flex: 1, minWidth: 0 }}
                      />
                      <TextField
                        size="small"
                        type="number"
                        label="Max CC"
                        placeholder="15.0"
                        value={maxConstantStr}
                        onChange={(e) => setMaxConstantStr(e.target.value)}
                        slotProps={{ htmlInput: { min: 1, max: 15.5, step: 0.1 } }}
                        sx={{ flex: 1, minWidth: 0 }}
                      />
                    </>
                  )}
                </Stack>
              </Grid>

              <Grid size={{ xs: 6, sm: 4, md: 1.8 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Version</InputLabel>
                  <Select
                    label="Version"
                    value={versionFilter}
                    onChange={(e) => setVersionFilter(e.target.value)}
                  >
                    {versions.map((v) => (
                      <MenuItem key={v} value={v}>
                        {v === 'all' ? 'All Versions' : v}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 6, sm: 4, md: 1.7 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Genre</InputLabel>
                  <Select
                    label="Genre"
                    value={genreFilter}
                    onChange={(e) => setGenreFilter(e.target.value)}
                  >
                    {genres.map((g) => (
                      <MenuItem key={g} value={g}>
                        {g === 'all' ? 'All Genres' : g}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12, sm: 4, md: 2 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Medal / Target</InputLabel>
                  <Select
                    label="Medal / Target"
                    value={medalFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setMedalFilter(next);
                      if (next === 'unplayed') setShowUnplayed(true);
                    }}
                  >
                    <MenuItem value="all">All Scores</MenuItem>
                    <MenuItem value="unplayed">Unplayed Only (Catalog)</MenuItem>
                    <MenuItem value="sss+">SSS+ Only</MenuItem>
                    <MenuItem value="under-sss+">Under SSS+ (&lt;100.5%)</MenuItem>
                    <MenuItem value="near-sss+">Near SSS+ (99.5–100.49%)</MenuItem>
                    <MenuItem value="under-sss">Under SSS (&lt;100%)</MenuItem>
                    <MenuItem value="ap">AP / AP+ Clears</MenuItem>
                    <MenuItem value="no-ap">Not Yet AP</MenuItem>
                    <MenuItem value="fc">Full Combo+</MenuItem>
                    <MenuItem value="no-fc">Not Yet FC</MenuItem>
                    <MenuItem value="fdx">FDX / FDX+</MenuItem>
                    <MenuItem value="fs">Any Sync (FS / FDX)</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {!isMobile && (
                <Grid size={{ xs: 12, md: 12 }}>
                  <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                    <Stack direction="row" spacing={0.8} alignItems="center">
                      <FormControl size="small" sx={{ minWidth: 190 }}>
                        <InputLabel>Sort By</InputLabel>
                        <Select
                          label="Sort By"
                          value={sortBy}
                          onChange={(e) => handleSortFieldChange(e.target.value as SortKey)}
                        >
                          <MenuItem value="rating">DX Rating</MenuItem>
                          <MenuItem value="achievement">Achievement %</MenuItem>
                          <MenuItem value="level">Chart Constant</MenuItem>
                          <MenuItem value="dxPct">DX Score %</MenuItem>
                          <MenuItem value="title">Song Title</MenuItem>
                        </Select>
                      </FormControl>
                      <Tooltip title={sortDir === 'desc' ? 'Descending (High → Low)' : 'Ascending (Low → High)'}>
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                          startIcon={
                            sortDir === 'desc' ? (
                              <ArrowDownwardRoundedIcon fontSize="small" />
                            ) : (
                              <ArrowUpwardRoundedIcon fontSize="small" />
                            )
                          }
                          sx={{ height: 40, fontWeight: 700, textTransform: 'none', px: 1.5 }}
                        >
                          {sortDir === 'desc' ? 'Desc' : 'Asc'}
                        </Button>
                      </Tooltip>
                    </Stack>

                    {activeExtraFilterCount > 0 && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<ClearRoundedIcon fontSize="small" />}
                        onClick={handleResetExtraFilters}
                      >
                        Reset Filters ({activeExtraFilterCount})
                      </Button>
                    )}
                  </Stack>
                </Grid>
              )}

              {isMobile && activeExtraFilterCount > 0 && (
                <Grid size={{ xs: 12 }}>
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<ClearRoundedIcon fontSize="small" />}
                    onClick={handleResetExtraFilters}
                  >
                    Reset Filters ({activeExtraFilterCount})
                  </Button>
                </Grid>
              )}
            </Grid>
          </Collapse>
        </CardContent>
      </Card>

      {/* Filtered Folder Stats Bar */}
      {filtered.length > 0 && (
        <Card sx={{ bgcolor: theme.m3.surfaceContainerLow }}>
          <CardContent sx={{ py: 1.25, px: 2, '&:last-child': { pb: 1.25 } }}>
            <Stack
              direction="row"
              spacing={1.2}
              alignItems="center"
              flexWrap="wrap"
              useFlexGap
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Chip
                  size="small"
                  label={
                    folderStats.unplayedCount > 0
                      ? `${folderStats.playedCount.toLocaleString()} Played • ${folderStats.unplayedCount.toLocaleString()} Unplayed`
                      : `${folderStats.count.toLocaleString()} Charts`
                  }
                  className="mono-num"
                  sx={{ fontWeight: 800, bgcolor: theme.m3.primaryContainer, color: theme.m3.onPrimaryContainer }}
                />
                {folderStats.playedCount > 0 && (
                  <>
                    <Chip
                      size="small"
                      label={`Avg ${folderStats.avgAchievement.toFixed(4)}%`}
                      className="mono-num"
                      sx={{ fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                    <Chip
                      size="small"
                      label={`SSS ${folderStats.sssCount} • SSS+ ${folderStats.sssPlusCount}`}
                      className="mono-num"
                      sx={{ fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                    <Chip
                      size="small"
                      label={`FC ${folderStats.fcCount} • AP ${folderStats.apCount}`}
                      className="mono-num"
                      sx={{ fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                    />
                  </>
                )}
                {folderStats.avgRating > 0 && (
                  <Chip
                    size="small"
                    label={`Avg ${folderStats.avgRating} RT`}
                    className="mono-num"
                    sx={{ fontWeight: 700, bgcolor: theme.m3.secondaryContainer, color: theme.m3.onSecondaryContainer }}
                  />
                )}
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Results */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent sx={{ py: 6, textAlign: 'center' }}>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              No charts match those filters
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Try relaxing your difficulty, level, or search criteria.
            </Typography>
            {searchQuery.trim() && (
              <Stack
                direction="row"
                spacing={1}
                justifyContent="center"
                flexWrap="wrap"
                useFlexGap
                sx={{ mt: 2 }}
              >
                {!showUnplayed && (
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => setShowUnplayed(true)}
                  >
                    Include Unplayed Catalog
                  </Button>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  onClick={onClearSearch}
                >
                  Clear Search
                </Button>
              </Stack>
            )}
          </CardContent>
        </Card>
      ) : isMobile ? (
        <Card sx={{ overflow: 'hidden' }}>
          {visibleSongs.map((song, idx) => (
            <SongMobileListRow
              key={song.id}
              song={song}
              pinned={grindQueue.isPinned(song)}
              note={chartNotes.getNote(song)}
              playCountLabel={getPlayCountLabel(song)}
              showNextStarDelta={sortBy === 'dxNextStar' || nearDxStarOnly}
              onTogglePin={grindQueue.toggle}
              onInspect={onInspect}
              primaryContainer={theme.m3.primaryContainer}
              onPrimaryContainer={theme.m3.onPrimaryContainer}
              outlineVariant={theme.m3.outlineVariant}
              hoverBg={theme.m3.surfaceContainerHigh}
              isLast={idx === visibleSongs.length - 1}
            />
          ))}
        </Card>
      ) : viewMode === 'table' ? (
        <Card sx={{ overflow: 'hidden' }}>
          <TableContainer sx={{ overflowX: 'hidden' }}>
            <Table size="small" sx={{ width: '100%', tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '32%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '8%' }} />
              </colgroup>
              <TableHead>
                <TableRow sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
                  <TableCell sx={{ fontWeight: 800, py: 1.4, px: 1.5 }}>
                    <TableSortLabel
                      active={sortBy === 'title'}
                      direction={sortBy === 'title' ? sortDir : 'asc'}
                      onClick={() => handleTableHeaderSort('title')}
                    >
                      Song
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, px: 1 }}>
                    <TableSortLabel
                      active={sortBy === 'level'}
                      direction={sortBy === 'level' ? sortDir : 'desc'}
                      onClick={() => handleTableHeaderSort('level')}
                    >
                      Chart
                    </TableSortLabel>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1 }}>
                    <TableSortLabel
                      active={sortBy === 'achievement'}
                      direction={sortBy === 'achievement' ? sortDir : 'desc'}
                      onClick={() => handleTableHeaderSort('achievement')}
                    >
                      Achievement
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, px: 1 }}>Medals</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1 }}>
                    <TableSortLabel
                      active={sortBy === 'dxPct'}
                      direction={sortBy === 'dxPct' ? sortDir : 'desc'}
                      onClick={() => handleTableHeaderSort('dxPct')}
                    >
                      DX Score
                    </TableSortLabel>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1.5 }}>
                    <TableSortLabel
                      active={sortBy === 'rating'}
                      direction={sortBy === 'rating' ? sortDir : 'desc'}
                      onClick={() => handleTableHeaderSort('rating')}
                    >
                      Rating
                    </TableSortLabel>
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleSongs.map((song) => (
                  <SongTableRow
                    key={song.id}
                    song={song}
                    pinned={grindQueue.isPinned(song)}
                    note={chartNotes.getNote(song)}
                    playCountLabel={getPlayCountLabel(song)}
                    showNextStarDelta={sortBy === 'dxNextStar' || nearDxStarOnly}
                    onTogglePin={grindQueue.toggle}
                    onInspect={onInspect}
                    primaryContainer={theme.m3.primaryContainer}
                    onPrimaryContainer={theme.m3.onPrimaryContainer}
                  />
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {visibleSongs.map((song) => (
            <SongGridCard
              key={song.id}
              song={song}
              pinned={grindQueue.isPinned(song)}
              note={chartNotes.getNote(song)}
              playCountLabel={getPlayCountLabel(song)}
              onTogglePin={grindQueue.toggle}
              onInspect={onInspect}
              primaryMain={theme.palette.primary.main}
              primaryContainer={theme.m3.primaryContainer}
              onPrimaryContainer={theme.m3.onPrimaryContainer}
              outlineVariant={theme.m3.outlineVariant}
            />
          ))}
        </Grid>
      )}

      {filtered.length > 0 && (
        <Box
          ref={loadMoreRef}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
            py: 1.5,
          }}
        >
          <Typography variant="caption" className="mono-num" color="text.secondary">
            Showing {visibleSongs.length.toLocaleString()} of {filtered.length.toLocaleString()} charts
          </Typography>
          {hasMore && (
            <Button size="small" variant="outlined" onClick={loadMore}>
              Load More (+{Math.min(PAGE_SIZE, filtered.length - visibleSongs.length)})
            </Button>
          )}
        </Box>
      )}
        </>
      )}

      {/* Compact Folder Filter Dropdown Menu */}
      <Menu
        anchorEl={folderMenuAnchor}
        open={Boolean(folderMenuAnchor)}
        onClose={() => setFolderMenuAnchor(null)}
      >
        <MenuItem
          selected={selectedFolderId === 'all'}
          onClick={() => {
            setSelectedFolderId('all');
            setFolderMenuAnchor(null);
          }}
        >
          <ListItemIcon>
            {selectedFolderId === 'all' ? <CheckRoundedIcon fontSize="small" /> : null}
          </ListItemIcon>
          <ListItemText>All Charts</ListItemText>
        </MenuItem>
        {songFolders.folders.map((folder) => {
          const isSelected = selectedFolderId === folder.id;
          return (
            <MenuItem
              key={folder.id}
              selected={isSelected}
              onClick={() => {
                setSelectedFolderId(isSelected ? 'all' : folder.id);
                setFolderMenuAnchor(null);
              }}
            >
              <ListItemIcon>
                {isSelected ? (
                  <CheckRoundedIcon fontSize="small" />
                ) : folder.id === DEFAULT_GRIND_FOLDER_ID ? (
                  <BookmarkBorderRoundedIcon fontSize="small" />
                ) : (
                  <FolderOutlinedIcon fontSize="small" />
                )}
              </ListItemIcon>
              <ListItemText>{`${folder.name} (${folder.charts.length})`}</ListItemText>
            </MenuItem>
          );
        })}
        <Divider />
        <MenuItem
          onClick={() => {
            setFolderMenuAnchor(null);
            setFolderManagerOpen(true);
          }}
        >
          <ListItemIcon>
            <AddRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Manage Folders…</ListItemText>
        </MenuItem>
      </Menu>

      {/* Compact Custom Folder Manager Dialog */}
      <Dialog
        open={folderManagerOpen}
        onClose={() => setFolderManagerOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ pb: 1, pr: 1.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={0.8} alignItems="center">
              <FolderRoundedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle1" fontWeight={800}>
                Song Folders
              </Typography>
            </Stack>
            <IconButton
              size="small"
              aria-label="Close song folders"
              onClick={() => setFolderManagerOpen(false)}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: '4px !important', pb: 2.5 }}>
          <Stack spacing={1.5}>
            <Stack
              component="form"
              direction="row"
              spacing={1}
              onSubmit={(e) => {
                e.preventDefault();
                const created = songFolders.createFolder(newFolderName);
                if (created) {
                  setNewFolderName('');
                }
              }}
            >
              <TextField
                size="small"
                fullWidth
                placeholder="New folder (e.g. Warmup, 13+ Grind)..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value.slice(0, 32))}
                slotProps={{ htmlInput: { maxLength: 32, 'aria-label': 'New folder name' } }}
              />
              <Button
                type="submit"
                size="small"
                variant="contained"
                disabled={!newFolderName.trim()}
                sx={{ flexShrink: 0, px: 2 }}
              >
                Add
              </Button>
            </Stack>

            <Stack spacing={0.75}>
              {songFolders.folders.map((folder) => (
                <Stack
                  key={folder.id}
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  spacing={1}
                  sx={{
                    px: 1.4,
                    py: 0.9,
                    borderRadius: 3,
                    bgcolor: theme.m3.surfaceContainerLow,
                    border: `1px solid ${theme.m3.outlineVariant}55`,
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    sx={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                    onClick={() => {
                      setSelectedFolderId(folder.id);
                      setFolderManagerOpen(false);
                    }}
                  >
                    {folder.id === DEFAULT_GRIND_FOLDER_ID ? (
                      <BookmarkRoundedIcon fontSize="small" sx={{ color: '#D97706' }} />
                    ) : (
                      <FolderRoundedIcon fontSize="small" color="primary" />
                    )}
                    <Typography variant="body2" fontWeight={700} noWrap>
                      {folder.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" className="mono-num">
                      ({folder.charts.length})
                    </Typography>
                  </Stack>

                  {folder.id !== DEFAULT_GRIND_FOLDER_ID && (
                    <IconButton
                      size="small"
                      color="error"
                      aria-label={`Delete folder ${folder.name}`}
                      onClick={() => songFolders.deleteFolder(folder.id)}
                    >
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  )}
                </Stack>
              ))}
            </Stack>
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  );
}
