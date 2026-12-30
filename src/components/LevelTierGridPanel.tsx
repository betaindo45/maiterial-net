import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Select,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import type { PlayerProfile, ServerId, SongScore } from '../types/maimai';
import type { InspectableItem } from './ScoreDetailSheet';
import { ResilientImage } from './ResilientImage';
import { DIFFICULTY_META, getFcStyle, getRankStyle } from '../utils/rating';
import {
  buildLevelTierGrid,
  pickDefaultTierLevel,
  TIER_GRID_LEVELS,
  type TierGridChartType,
  type TierGridData,
} from '../utils/tierGrid';
import type { B50ThemeId } from '../utils/b50ImageGenerator';
import {
  generateTierGridImage,
  type TierGridRenderResult,
} from '../utils/tierGridImageGenerator';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';

interface LevelTierGridPanelProps {
  songs: SongScore[];
  activeServerId?: ServerId;
  profile?: PlayerProfile | null;
  onInspect: (item: InspectableItem) => void;
}

const THEME_OPTIONS: Array<{ id: B50ThemeId; label: string }> = [
  { id: 'midnight', label: 'Midnight' },
  { id: 'daybreak', label: 'Daybreak' },
  { id: 'neon', label: 'Neon' },
];

const TierTile = memo(function TierTile({
  song,
  showTypeTag,
  onInspect,
}: {
  song: SongScore;
  showTypeTag: boolean;
  onInspect: (item: InspectableItem) => void;
}) {
  const theme = useTheme();
  const diffMeta = DIFFICULTY_META[song.difficulty];
  const rankStyle = !song.isUnplayed ? getRankStyle(song.rank) : null;
  const fcStyle = !song.isUnplayed ? getFcStyle(song.fc) : null;
  const diffTag =
    showTypeTag && song.chartType === 'STD' ? `${diffMeta.short} S` : diffMeta.short;
  const tooltipText = song.isUnplayed
    ? `${song.title} (${song.difficulty} ${song.chartType} ${song.levelValue.toFixed(1)}) - Unplayed`
    : `${song.title} (${song.difficulty} ${song.chartType} ${song.levelValue.toFixed(1)}) - ${song.achievement.toFixed(4)}% ${song.rank}${song.fc ? ` ${song.fc}` : ''}`;

  return (
    <Tooltip title={tooltipText} enterDelay={350} disableTouchListener>
      <ButtonBase
        onClick={() => onInspect({ kind: 'song', data: song })}
        aria-label={tooltipText}
        sx={{
          width: '100%',
          aspectRatio: '1 / 1',
          borderRadius: 2,
          overflow: 'hidden',
          position: 'relative',
          display: 'block',
          bgcolor: theme.m3.surfaceContainerHighest,
          border: `1px solid ${
            song.isUnplayed ? theme.m3.outlineVariant : 'rgba(255, 255, 255, 0.18)'
          }`,
          borderTop: `3px solid ${diffMeta.color}`,
          transition: 'transform 120ms ease, box-shadow 120ms ease',
          '&:hover': {
            transform: 'translateY(-1px)',
            boxShadow: `0 4px 12px rgba(0, 0, 0, 0.24)`,
          },
          '&:focus-visible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: 2,
          },
        }}
      >
        <ResilientImage
          src={song.jacketUrl}
          alt={song.title}
          loading="lazy"
          sx={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            opacity: song.isUnplayed ? 0.32 : 1,
            filter: song.isUnplayed ? 'grayscale(55%)' : 'none',
          }}
          fallback={
            <Box
              sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                px: 0.5,
                bgcolor: theme.m3.surfaceContainerHigh,
              }}
            >
              <Typography
                variant="caption"
                fontWeight={700}
                noWrap
                sx={{
                  fontSize: '0.6rem',
                  color: song.isUnplayed ? 'text.disabled' : 'text.secondary',
                }}
              >
                {song.title}
              </Typography>
            </Box>
          }
        />

        {/* Top-left difficulty pill */}
        <Box
          sx={{
            position: 'absolute',
            top: 3,
            left: 3,
            px: 0.45,
            py: '1px',
            borderRadius: 0.75,
            bgcolor: song.isUnplayed
              ? 'rgba(15, 23, 42, 0.78)'
              : song.difficulty === 'Re:MASTER'
                ? 'rgba(255, 255, 255, 0.94)'
                : diffMeta.color,
            color: !song.isUnplayed && song.difficulty === 'Re:MASTER' ? '#7E22CE' : '#fff',
            fontSize: '0.54rem',
            fontWeight: 800,
            lineHeight: 1.25,
            letterSpacing: '0.01em',
            pointerEvents: 'none',
          }}
          className="mono-num"
        >
          {diffTag}
        </Box>

        {/* Top-right FC / AP badge */}
        {fcStyle && song.fc && (
          <Box
            sx={{
              position: 'absolute',
              top: 3,
              right: 3,
              px: 0.45,
              py: '1px',
              borderRadius: 0.75,
              background: fcStyle.bg,
              color: fcStyle.color,
              fontSize: '0.54rem',
              fontWeight: 800,
              lineHeight: 1.25,
              pointerEvents: 'none',
            }}
            className="mono-num"
          >
            {song.fc}
          </Box>
        )}

        {/* Bottom rank or unplayed title strip */}
        <Box
          sx={{
            position: 'absolute',
            insetInline: 0,
            bottom: 0,
            pt: 1.2,
            pb: 0.4,
            px: 0.35,
            background:
              'linear-gradient(180deg, rgba(6, 10, 20, 0) 0%, rgba(6, 10, 20, 0.84) 45%, rgba(6, 10, 20, 0.96) 100%)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-end',
            pointerEvents: 'none',
          }}
        >
          {song.isUnplayed ? (
            <Typography
              variant="caption"
              noWrap
              sx={{
                fontSize: '0.56rem',
                fontWeight: 700,
                color: 'rgba(226, 232, 240, 0.82)',
                maxWidth: '100%',
                lineHeight: 1.2,
              }}
            >
              {song.title}
            </Typography>
          ) : (
            <Box
              sx={{
                px: 0.65,
                py: '1px',
                borderRadius: 0.85,
                background: rankStyle?.bg,
                color: rankStyle?.color,
                fontSize: '0.62rem',
                fontWeight: 900,
                lineHeight: 1.25,
                letterSpacing: '0.01em',
              }}
              className="mono-num"
            >
              {song.rank === 'None' ? '-' : song.rank}
            </Box>
          )}
        </Box>
      </ButtonBase>
    </Tooltip>
  );
});

function TierGridExportDialog({
  open,
  grid,
  profile,
  chartType,
  includeUnplayed,
  onClose,
}: {
  open: boolean;
  grid: TierGridData;
  profile?: PlayerProfile | null;
  chartType: TierGridChartType;
  includeUnplayed: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [cardTheme, setCardTheme] = useState<B50ThemeId>(() =>
    theme.palette.mode === 'dark' ? 'midnight' : 'daybreak'
  );
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<TierGridRenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  useBackHandler(open, onClose);

  const activeUrlRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  const revokePrevious = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      runIdRef.current += 1;
      revokePrevious();
      setResult(null);
      setError(null);
      setCopied(false);
      setSavedPath(null);
      return;
    }

    const runId = ++runIdRef.current;
    setRendering(true);
    setError(null);
    setCopied(false);
    setSavedPath(null);

    generateTierGridImage(grid, {
      profile,
      chartType,
      includeUnplayed,
      theme: cardTheme,
    })
      .then((rendered) => {
        if (runIdRef.current !== runId) {
          URL.revokeObjectURL(rendered.dataUrl);
          return;
        }
        revokePrevious();
        activeUrlRef.current = rendered.dataUrl;
        setResult(rendered);
      })
      .catch((err) => {
        if (runIdRef.current === runId) {
          setError(err instanceof Error ? err.message : 'Unable to generate Tier Grid PNG.');
        }
      })
      .finally(() => {
        if (runIdRef.current === runId) setRendering(false);
      });
  }, [open, grid, profile, chartType, includeUnplayed, cardTheme, revokePrevious]);

  useEffect(() => revokePrevious, [revokePrevious]);

  const safeLevel = grid.level.replace('+', 'plus').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `maiterial-tier-lv${safeLevel}.png`;

  const handleDownload = async () => {
    if (!result) return;
    setError(null);
    try {
      const saved = await saveBlobFile(result.blob, filename);
      setSavedPath(saved);
      window.setTimeout(() => setSavedPath(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save PNG file.');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    setError(null);
    try {
      await copyImageBlobToClipboard(result.blob, filename);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not copy PNG to clipboard. Use Download PNG.'
      );
    }
  };

  const handleShare = async () => {
    if (!result) return;
    setError(null);
    try {
      await shareImageBlob(result.blob, filename, `maimai DX Lv ${grid.level} Tier Grid`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open share sheet.');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <ImageRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight={800}>
            Lv {grid.level} Tier Grid PNG
          </Typography>
        </Stack>
        <IconButton
          aria-label="Close tier grid export dialog"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
            {THEME_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                size="small"
                label={opt.label}
                clickable
                onClick={() => setCardTheme(opt.id)}
                sx={{
                  fontWeight: 700,
                  borderRadius: 999,
                  px: 0.5,
                  bgcolor:
                    cardTheme === opt.id
                      ? theme.palette.primary.main
                      : theme.m3.surfaceContainerHigh,
                  color: cardTheme === opt.id ? '#fff' : theme.m3.onSurfaceVariant,
                  border: `1px solid ${
                    cardTheme === opt.id ? theme.palette.primary.main : theme.m3.outlineVariant
                  }`,
                }}
              />
            ))}
          </Stack>

          {error && <Alert severity="error">{error}</Alert>}
          {savedPath && <Alert severity="success">Saved PNG: {savedPath}</Alert>}

          {rendering ? (
            <Stack alignItems="center" spacing={1.5} sx={{ py: 6 }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary">
                Rendering Lv {grid.level} tier grid PNG...
              </Typography>
            </Stack>
          ) : result ? (
            <Box
              component="img"
              src={result.dataUrl}
              alt={`Lv ${grid.level} Tier Grid Preview`}
              sx={{
                width: '100%',
                height: 'auto',
                borderRadius: 2.5,
                border: `1px solid ${theme.m3.outlineVariant}`,
                display: 'block',
              }}
            />
          ) : null}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="outlined"
          startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
          disabled={!result || rendering}
          onClick={handleCopy}
        >
          {copied ? 'Copied PNG' : 'Copy PNG'}
        </Button>
        {canShareImages() && (
          <Button
            variant="outlined"
            startIcon={<ShareRoundedIcon />}
            disabled={!result || rendering}
            onClick={handleShare}
          >
            Share
          </Button>
        )}
        <Button
          variant="contained"
          startIcon={<DownloadRoundedIcon />}
          disabled={!result || rendering}
          onClick={handleDownload}
        >
          Download PNG
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function LevelTierGridPanel({
  songs,
  activeServerId = 'intl',
  profile,
  onInspect,
}: LevelTierGridPanelProps) {
  const theme = useTheme();
  const [selectedLevel, setSelectedLevel] = useState<string>(() => pickDefaultTierLevel(songs));
  const [chartType, setChartType] = useState<TierGridChartType>('ALL');
  const [showUnplayed, setShowUnplayed] = useState(false);
  const [unplayedCharts, setUnplayedCharts] = useState<SongScore[]>([]);
  const [loadingUnplayed, setLoadingUnplayed] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const catalogRegion: 'intl' | 'jp' = activeServerId === 'jp' ? 'jp' : 'intl';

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

  const grid = useMemo(
    () =>
      buildLevelTierGrid(combinedSongs, {
        level: selectedLevel,
        chartType,
        includeUnplayed: showUnplayed,
      }),
    [combinedSongs, selectedLevel, chartType, showUnplayed]
  );

  const showTypeTag = chartType === 'ALL';

  return (
    <Stack spacing={1.75}>
      {/* Single compact control bar + 1-line summary */}
      <Card>
        <CardContent sx={{ p: { xs: 1.25, sm: 2 }, '&:last-child': { pb: { xs: 1.25, sm: 2 } } }}>
          <Stack
            direction="row"
            spacing={{ xs: 0.7, sm: 1 }}
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
          >
            <Select
              size="small"
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              aria-label="Select tier level"
              sx={{
                minWidth: { xs: 76, sm: 92 },
                height: 32,
                borderRadius: 999,
                fontWeight: 800,
                fontSize: '0.8rem',
                '& .MuiSelect-select': { py: 0.5, pl: 1.35, pr: '26px !important' },
              }}
            >
              {TIER_GRID_LEVELS.map((lv) => (
                <MenuItem key={lv} value={lv} sx={{ fontWeight: 700 }}>
                  Lv {lv}
                </MenuItem>
              ))}
            </Select>

            <ToggleButtonGroup
              size="small"
              exclusive
              value={chartType}
              onChange={(_, val) => {
                if (val) setChartType(val);
              }}
              aria-label="Filter chart type"
              sx={{
                height: 32,
                '& .MuiToggleButton-root': {
                  px: { xs: 0.9, sm: 1.25 },
                  py: 0.35,
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  textTransform: 'none',
                },
              }}
            >
              <ToggleButton value="ALL">All</ToggleButton>
              <ToggleButton value="DX">DX</ToggleButton>
              <ToggleButton value="STD">STD</ToggleButton>
            </ToggleButtonGroup>

            <Chip
              clickable
              label="Unplayed"
              icon={
                loadingUnplayed ? (
                  <CircularProgress size={12} color="inherit" sx={{ ml: '6px !important' }} />
                ) : undefined
              }
              onClick={() => setShowUnplayed((v) => !v)}
              variant={showUnplayed ? 'filled' : 'outlined'}
              color={showUnplayed ? 'primary' : 'default'}
              sx={{
                height: 32,
                borderRadius: 999,
                fontWeight: 700,
                fontSize: '0.74rem',
                '& .MuiChip-label': { px: { xs: 1.0, sm: 1.3 } },
              }}
            />

            <Button
              size="small"
              variant="contained"
              startIcon={<ImageRoundedIcon sx={{ fontSize: '1rem !important' }} />}
              disabled={grid.summary.total === 0}
              onClick={() => setExportOpen(true)}
              aria-label="Export PNG"
              sx={{
                height: 32,
                minWidth: 0,
                borderRadius: 999,
                px: { xs: 1.15, sm: 1.6 },
                ml: 'auto',
                fontSize: '0.76rem',
                whiteSpace: 'nowrap',
              }}
            >
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                Export PNG
              </Box>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                PNG
              </Box>
            </Button>
          </Stack>

          {/* Compact inline summary strip */}
          <Stack
            direction="row"
            spacing={1.4}
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
            sx={{ mt: 1 }}
          >
            <Typography variant="caption" color="text.secondary" className="mono-num">
              {showUnplayed ? 'Played ' : 'Charts '}
              <Box component="span" sx={{ fontWeight: 800, color: 'text.primary' }}>
                {showUnplayed ? `${grid.summary.played}/${grid.summary.total}` : grid.summary.played}
              </Box>
            </Typography>
            <Typography variant="caption" color="text.secondary" className="mono-num">
              SSS+{' '}
              <Box component="span" sx={{ fontWeight: 800, color: 'text.primary' }}>
                {grid.summary.sssPlus}
              </Box>
            </Typography>
            <Typography variant="caption" color="text.secondary" className="mono-num">
              SSS{' '}
              <Box component="span" sx={{ fontWeight: 800, color: 'text.primary' }}>
                {grid.summary.sss}
              </Box>
            </Typography>
            <Typography variant="caption" color="text.secondary" className="mono-num">
              AP{' '}
              <Box component="span" sx={{ fontWeight: 800, color: 'text.primary' }}>
                {grid.summary.ap}
              </Box>
            </Typography>
            {grid.summary.played > 0 && (
              <Typography variant="caption" color="text.secondary" className="mono-num">
                Avg{' '}
                <Box component="span" sx={{ fontWeight: 800, color: 'text.primary' }}>
                  {grid.summary.avgAchievement.toFixed(2)}%
                </Box>
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Tier Rows */}
      {grid.rows.length === 0 ? (
        <Card>
          <CardContent sx={{ py: 4.5, textAlign: 'center' }}>
            <Typography variant="subtitle1" fontWeight={700} gutterBottom>
              {showUnplayed
                ? `No Level ${selectedLevel} charts match this filter.`
                : `No played Level ${selectedLevel} charts yet.`}
            </Typography>
            {!showUnplayed && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => setShowUnplayed(true)}
                sx={{ mt: 0.75, borderRadius: 999 }}
              >
                Show Unplayed Charts
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.25}>
          {grid.rows.map((row) => (
            <Box
              key={row.constantLabel}
              sx={{
                borderRadius: 3,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}`,
                p: { xs: 1.1, sm: 1.35 },
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={{ xs: 0.85, sm: 1.5 }}
                alignItems={{ xs: 'stretch', sm: 'flex-start' }}
              >
                {/* Constant header (row header on mobile, left rail on sm+) */}
                <Box
                  sx={{
                    width: { xs: '100%', sm: 68 },
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: { xs: 'row', sm: 'column' },
                    alignItems: { xs: 'baseline', sm: 'center' },
                    justifyContent: { xs: 'space-between', sm: 'center' },
                    bgcolor: { xs: 'transparent', sm: theme.m3.surfaceContainerHigh },
                    borderRadius: { xs: 0, sm: 2 },
                    py: { xs: 0, sm: 1.1 },
                    px: { xs: 0.25, sm: 0.75 },
                  }}
                >
                  <Typography
                    variant="subtitle1"
                    className="mono-num"
                    sx={{
                      fontWeight: 900,
                      color: theme.palette.primary.main,
                      lineHeight: 1.15,
                    }}
                  >
                    {row.constantLabel}
                  </Typography>
                  <Typography
                    variant="caption"
                    className="mono-num"
                    color="text.secondary"
                    sx={{ fontSize: '0.7rem', mt: { xs: 0, sm: 0.3 } }}
                  >
                    {showUnplayed
                      ? `${row.playedCount}/${row.charts.length}`
                      : `${row.charts.length}`}
                  </Typography>
                </Box>

                {/* Responsive jacket tile grid */}
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: 'repeat(auto-fill, minmax(60px, 1fr))',
                      sm: 'repeat(auto-fill, minmax(76px, 1fr))',
                    },
                    gap: { xs: 0.75, sm: 0.9 },
                  }}
                >
                  {row.charts.map((song) => (
                    <TierTile
                      key={song.id}
                      song={song}
                      showTypeTag={showTypeTag}
                      onInspect={onInspect}
                    />
                  ))}
                </Box>
              </Stack>
            </Box>
          ))}
        </Stack>
      )}

      {exportOpen && (
        <TierGridExportDialog
          open={exportOpen}
          grid={grid}
          profile={profile}
          chartType={chartType}
          includeUnplayed={showUnplayed}
          onClose={() => setExportOpen(false)}
        />
      )}
    </Stack>
  );
}
