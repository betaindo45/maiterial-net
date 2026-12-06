import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import PhotoLibraryRoundedIcon from '@mui/icons-material/PhotoLibraryRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import FolderZipRoundedIcon from '@mui/icons-material/FolderZipRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import SelectAllRoundedIcon from '@mui/icons-material/SelectAllRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import type { AlbumData, AlbumPhotoItem, Difficulty } from '../types/maimai';
import {
  fetchOnDeviceDataUrl,
  getBackendBaseUrl,
  getStoredSessionToken,
  isUsingOnDeviceBackend,
} from '../services/api';
import { saveBlobFile } from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';
import { getUpstreamUrl } from '../router/maimaiRoutes';
import { ChartTypeBadge, DifficultyPill } from '../components/RatingBadge';
import { createZipBlob, type ZipEntryInput } from '../utils/zipBuilder';

interface AlbumPageProps {
  album: AlbumData;
  onNotify?: (message: string, severity?: 'success' | 'info' | 'warning') => void;
}

const DIFF_FILTERS: Array<'All' | Difficulty | 'Utage'> = [
  'All',
  'Re:MASTER',
  'Master',
  'Expert',
  'Advanced',
  'Basic',
  'Utage',
];

function inferExtFromMime(mime: string, fallbackFilename: string): string {
  const lower = mime.toLowerCase();
  let ext = '.jpg';
  if (lower.includes('png')) ext = '.png';
  else if (lower.includes('webp')) ext = '.webp';
  else if (lower.includes('gif')) ext = '.gif';

  if (/\.(jpe?g|png|webp|gif)$/i.test(fallbackFilename)) {
    return fallbackFilename.replace(/\.(jpe?g|png|webp|gif)$/i, ext);
  }
  return `${fallbackFilename}${ext}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const mimeMatch = /data:([^;]+);base64/i.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function fetchPhotoBlob(photo: AlbumPhotoItem): Promise<{ blob: Blob; filename: string }> {
  if (photo.imageUrl.startsWith('data:')) {
    const blob = dataUrlToBlob(photo.imageUrl);
    const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
    return { blob, filename };
  }

  if (isUsingOnDeviceBackend() && photo.imageUrl.startsWith('https://')) {
    const dataUrl = await fetchOnDeviceDataUrl(photo.imageUrl);
    if (!dataUrl) {
      throw new Error('Unable to download cabinet photo on device.');
    }
    const blob = dataUrlToBlob(dataUrl);
    const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
    return { blob, filename };
  }

  const sid = getBackendBaseUrl() ? getStoredSessionToken() : '';
  const res = await fetch(photo.imageUrl, {
    credentials: 'include',
    headers: sid ? { 'X-Maiterial-Session': sid } : undefined,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch photo (${res.status})`);
  }
  const blob = await res.blob();
  const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
  return { blob, filename };
}

export function AlbumPage({ album, onNotify }: AlbumPageProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty | 'Utage'>('All');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useBackHandler(lightboxIdx !== null, () => setLightboxIdx(null));
  useBackHandler(selectMode && lightboxIdx === null, () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  });

  const visiblePhotos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return album.photos.filter((p) => {
      if (diffFilter !== 'All' && p.difficulty !== diffFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.playedAt} ${p.difficulty} ${p.trackLabel || ''} ${p.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [album.photos, query, diffFilter]);

  // Keep lightbox index within bounds when filters change
  useEffect(() => {
    if (lightboxIdx !== null && lightboxIdx >= visiblePhotos.length) {
      setLightboxIdx(null);
    }
  }, [lightboxIdx, visiblePhotos.length]);

  const activeLightboxPhoto = lightboxIdx !== null ? visiblePhotos[lightboxIdx] || null : null;

  const handleKeyNav = useCallback(
    (e: KeyboardEvent) => {
      if (lightboxIdx === null || visiblePhotos.length === 0) return;
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) => (prev === null ? null : (prev - 1 + visiblePhotos.length) % visiblePhotos.length));
      } else if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % visiblePhotos.length));
      }
    },
    [lightboxIdx, visiblePhotos.length]
  );

  useEffect(() => {
    if (lightboxIdx === null) return;
    window.addEventListener('keydown', handleKeyNav);
    return () => window.removeEventListener('keydown', handleKeyNav);
  }, [lightboxIdx, handleKeyNav]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedIds.size === visiblePhotos.length && visiblePhotos.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visiblePhotos.map((p) => p.id)));
    }
  };

  const handleDownloadSingle = async (photo: AlbumPhotoItem) => {
    setDownloadingId(photo.id);
    try {
      const { blob, filename } = await fetchPhotoBlob(photo);
      const savedPath = await saveBlobFile(blob, filename);
      onNotify?.(`Saved ${savedPath}`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to download cabinet photo.',
        'warning'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyPhoto = async (photo: AlbumPhotoItem) => {
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy is not supported in this browser — use Download.');
      }
      const { blob } = await fetchPhotoBlob(photo);
      // Clipboard API requires image/png in Chromium/Safari; convert JPEG/WebP via canvas if needed
      let pngBlob = blob;
      if (blob.type !== 'image/png') {
        const bitmapUrl = URL.createObjectURL(blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Failed to decode photo for clipboard.'));
            el.src = bitmapUrl;
          });
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 430;
          canvas.height = img.naturalHeight || 430;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.drawImage(img, 0, 0);
          pngBlob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed.'))), 'image/png');
          });
        } finally {
          URL.revokeObjectURL(bitmapUrl);
        }
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      setCopiedId(photo.id);
      window.setTimeout(() => setCopiedId(null), 2200);
      onNotify?.('Copied photo to clipboard!', 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Could not copy photo — use Download instead.',
        'warning'
      );
    }
  };

  const handleDownloadZip = async () => {
    const targets =
      selectMode && selectedIds.size > 0
        ? visiblePhotos.filter((p) => selectedIds.has(p.id))
        : visiblePhotos;

    if (targets.length === 0) return;

    setZipProgress({ done: 0, total: targets.length });
    const entries: ZipEntryInput[] = [];
    let failed = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const photo = targets[i];
        try {
          const { blob, filename } = await fetchPhotoBlob(photo);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          entries.push({ filename, data: bytes });
        } catch {
          failed++;
        }
        setZipProgress({ done: i + 1, total: targets.length });
      }

      if (entries.length === 0) {
        onNotify?.('None of the selected photos could be downloaded.', 'warning');
        return;
      }

      const zipBlob = createZipBlob(entries);
      const stamp = new Date().toISOString().slice(0, 10);
      const zipName = `maiterial-album-${stamp}-${entries.length}photos.zip`;
      const savedPath = await saveBlobFile(zipBlob, zipName);
      onNotify?.(
        failed > 0
          ? `Saved ${entries.length} photos as ${savedPath} (${failed} skipped).`
          : `Saved ${entries.length} photos to ${savedPath}!`,
        'success'
      );
    } finally {
      setZipProgress(null);
    }
  };

  const zipPct =
    zipProgress && zipProgress.total > 0
      ? Math.round((zipProgress.done / zipProgress.total) * 100)
      : 0;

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
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                <PhotoLibraryRoundedIcon color="primary" />
                <Typography variant="h5" fontWeight={800}>
                  Cabinet Picture Album
                </Typography>
              </Stack>
            </Box>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {visiblePhotos.length > 0 && (
                <>
                  <Button
                    size="small"
                    variant={selectMode ? 'contained' : 'outlined'}
                    color={selectMode ? 'secondary' : 'primary'}
                    startIcon={<CheckBoxOutlinedIcon fontSize="small" />}
                    onClick={() => {
                      setSelectMode((v) => !v);
                      setSelectedIds(new Set());
                    }}
                  >
                    {selectMode ? `Selecting (${selectedIds.size})` : 'Select'}
                  </Button>

                  <Button
                    size="small"
                    variant="contained"
                    startIcon={
                      zipProgress ? (
                        <CircularProgress size={15} color="inherit" />
                      ) : (
                        <FolderZipRoundedIcon fontSize="small" />
                      )
                    }
                    disabled={
                      Boolean(zipProgress) || (selectMode && selectedIds.size === 0)
                    }
                    onClick={handleDownloadZip}
                  >
                    {zipProgress
                      ? `Packing ${zipProgress.done}/${zipProgress.total}…`
                      : selectMode && selectedIds.size > 0
                        ? `Download Selected (${selectedIds.size}) .zip`
                        : `Download All (${visiblePhotos.length}) .zip`}
                  </Button>
                </>
              )}

              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl(album.upstreamRoute)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Official Page
              </Button>
            </Stack>
          </Stack>

          {album.note && (
            <Alert severity="info" sx={{ mt: 2, borderRadius: 3 }}>
              {album.note}
            </Alert>
          )}

          {zipProgress && (
            <Box sx={{ mt: 2 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                <Typography variant="caption" fontWeight={700}>
                  Fetching cabinet photos and creating ZIP archive…
                </Typography>
                <Typography variant="caption" className="mono-num" fontWeight={700}>
                  {zipProgress.done}/{zipProgress.total} ({zipPct}%)
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={zipPct}
                sx={{ height: 7, borderRadius: 999 }}
              />
            </Box>
          )}

          {/* Filter Row */}
          {album.photos.length > 0 && (
            <Stack spacing={1.5} sx={{ mt: 2.2 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.2}
                alignItems={{ xs: 'stretch', sm: 'center' }}
              >
                <TextField
                  size="small"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter photos by song, date, or location…"
                  sx={{
                    flex: 1,
                    maxWidth: { sm: 380 },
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
                          <IconButton size="small" onClick={() => setQuery('')} aria-label="Clear filter">
                            <CloseRoundedIcon fontSize="small" />
                          </IconButton>
                        </InputAdornment>
                      ) : undefined,
                    },
                  }}
                />

                {selectMode && (
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<SelectAllRoundedIcon fontSize="small" />}
                    onClick={handleSelectAllVisible}
                  >
                    {selectedIds.size === visiblePhotos.length ? 'Clear Selection' : 'Select All Visible'}
                  </Button>
                )}
              </Stack>

              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {DIFF_FILTERS.map((d) => (
                  <Chip
                    key={d}
                    size="small"
                    label={d}
                    onClick={() => setDiffFilter(d)}
                    sx={{
                      borderRadius: 999,
                      fontWeight: 700,
                      bgcolor:
                        diffFilter === d
                          ? theme.m3.secondaryContainer
                          : theme.m3.surfaceContainerLow,
                      color:
                        diffFilter === d
                          ? theme.m3.onSecondaryContainer
                          : theme.m3.onSurfaceVariant,
                    }}
                  />
                ))}
              </Stack>
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* Photo Grid or Empty State */}
      {album.photos.length === 0 ? (
        <Card>
          <CardContent sx={{ p: { xs: 3, sm: 5 }, textAlign: 'center' }}>
            <PhotoLibraryRoundedIcon sx={{ fontSize: 48, opacity: 0.45, mb: 1.5 }} />
            <Typography variant="h6" fontWeight={800} gutterBottom>
              No Cabinet Photos Uploaded Yet
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 480, mx: 'auto', mb: 2 }}>
              After playing a track at an arcade cabinet, choose to upload your Memorial Photo on the result screen. Uploaded photos appear on{' '}
              <code>/maimai-mobile/playerData/photo/</code> and can be saved here individually or as a ZIP archive.
            </Typography>
            <Button
              variant="outlined"
              endIcon={<OpenInNewRoundedIcon fontSize="small" />}
              href={getUpstreamUrl(album.upstreamRoute)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Official Photo Album
            </Button>
          </CardContent>
        </Card>
      ) : visiblePhotos.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 4 }}>
          No photos match your current filter. Try clearing the search box or switching difficulty back to All.
        </Alert>
      ) : (
        <Grid container spacing={2}>
          {visiblePhotos.map((photo, idx) => {
            const isSelected = selectedIds.has(photo.id);
            const isBusy = downloadingId === photo.id;

            return (
              <Grid key={photo.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card
                  sx={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    border: isSelected
                      ? `2px solid ${theme.palette.primary.main}`
                      : `1px solid ${theme.m3.outlineVariant}55`,
                    transition: 'transform 140ms ease, border-color 140ms ease',
                    '&:hover': {
                      transform: 'translateY(-2px)',
                      borderColor: theme.palette.primary.main,
                    },
                  }}
                >
                  {/* Photo Thumbnail */}
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (selectMode) toggleSelect(photo.id);
                      else setLightboxIdx(idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (selectMode) toggleSelect(photo.id);
                        else setLightboxIdx(idx);
                      }
                    }}
                    sx={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: '16 / 10',
                      bgcolor: theme.m3.surfaceContainerLowest,
                      overflow: 'hidden',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Box
                      component="img"
                      src={photo.imageUrl}
                      alt={`${photo.title} (${photo.playedAt})`}
                      loading="lazy"
                      sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />

                    {selectMode ? (
                      <Checkbox
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelect(photo.id)}
                        sx={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          bgcolor: 'rgba(15, 23, 42, 0.72)',
                          color: '#fff',
                          borderRadius: 2,
                          p: 0.4,
                          '&.Mui-checked': { color: theme.palette.primary.light },
                        }}
                      />
                    ) : (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          bgcolor: 'rgba(15, 23, 42, 0.68)',
                          color: '#fff',
                          borderRadius: 999,
                          px: 0.9,
                          py: 0.35,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.4,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                        }}
                      >
                        <ZoomInRoundedIcon sx={{ fontSize: 14 }} />
                        View
                      </Box>
                    )}

                    {photo.trackLabel && (
                      <Chip
                        size="small"
                        label={photo.trackLabel}
                        className="mono-num"
                        sx={{
                          position: 'absolute',
                          bottom: 8,
                          left: 8,
                          height: 20,
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          bgcolor: 'rgba(15, 23, 42, 0.78)',
                          color: '#fff',
                        }}
                      />
                    )}
                  </Box>

                  {/* Card Footer */}
                  <CardContent sx={{ p: { xs: 1.75, sm: 2 }, flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <Typography variant="subtitle2" fontWeight={800} noWrap sx={{ mb: 0.7 }}>
                      {photo.title}
                    </Typography>

                    <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.4 }}>
                      {photo.difficulty === 'Utage' ? (
                        <Chip
                          size="small"
                          label="UTAGE"
                          sx={{
                            height: 20,
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            bgcolor: '#EC4899',
                            color: '#fff',
                          }}
                        />
                      ) : (
                        <DifficultyPill difficulty={photo.difficulty} />
                      )}
                      {photo.chartType && <ChartTypeBadge chartType={photo.chartType} />}
                      <Typography variant="caption" className="mono-num" color="text.secondary">
                        {photo.playedAt}
                      </Typography>
                    </Stack>

                    {photo.location && (
                      <Stack
                        direction="row"
                        spacing={0.45}
                        alignItems="center"
                        sx={{ mb: 1.2, minWidth: 0 }}
                      >
                        <LocationOnRoundedIcon
                          sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }}
                        />
                        <Typography variant="caption" color="text.secondary" fontWeight={600} noWrap>
                          {photo.location}
                        </Typography>
                      </Stack>
                    )}

                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      spacing={1}
                      sx={{ mt: 'auto', pt: 1.2, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}
                    >
                      <Tooltip title={photo.filename}>
                        <Typography
                          variant="caption"
                          className="mono-num"
                          color="text.secondary"
                          noWrap
                          sx={{ flex: 1, minWidth: 0 }}
                        >
                          {photo.filename}
                        </Typography>
                      </Tooltip>

                      <Button
                        size="small"
                        variant="contained"
                        disabled={isBusy}
                        startIcon={
                          isBusy ? (
                            <CircularProgress size={14} color="inherit" />
                          ) : (
                            <DownloadRoundedIcon fontSize="small" />
                          )
                        }
                        onClick={() => handleDownloadSingle(photo)}
                        sx={{ flexShrink: 0 }}
                      >
                        {isBusy ? 'Saving…' : 'Download'}
                      </Button>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Full-Resolution Photo Lightbox Dialog */}
      <Dialog
        open={Boolean(activeLightboxPhoto)}
        onClose={() => setLightboxIdx(null)}
        maxWidth="md"
        fullWidth
      >
        {activeLightboxPhoto && (
          <>
            <DialogTitle
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
                pb: 1,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6" fontWeight={800} noWrap>
                  {activeLightboxPhoto.title}
                </Typography>
                <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.4 }}>
                  {activeLightboxPhoto.difficulty === 'Utage' ? (
                    <Chip
                      size="small"
                      label="UTAGE"
                      sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800, bgcolor: '#EC4899', color: '#fff' }}
                    />
                  ) : (
                    <DifficultyPill difficulty={activeLightboxPhoto.difficulty} />
                  )}
                  {activeLightboxPhoto.chartType && (
                    <ChartTypeBadge chartType={activeLightboxPhoto.chartType} />
                  )}
                  <Typography variant="caption" className="mono-num" color="text.secondary">
                    {activeLightboxPhoto.playedAt}
                    {activeLightboxPhoto.trackLabel ? ` • ${activeLightboxPhoto.trackLabel}` : ''}
                  </Typography>
                </Stack>
                {activeLightboxPhoto.location && (
                  <Stack direction="row" spacing={0.45} alignItems="center" sx={{ mt: 0.45 }}>
                    <LocationOnRoundedIcon sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={600} noWrap>
                      {activeLightboxPhoto.location}
                    </Typography>
                  </Stack>
                )}
              </Box>
              <IconButton onClick={() => setLightboxIdx(null)} aria-label="Close photo viewer">
                <CloseRoundedIcon />
              </IconButton>
            </DialogTitle>

            <DialogContent dividers sx={{ p: { xs: 1.5, sm: 2.5 }, textAlign: 'center', position: 'relative' }}>
              <Box
                sx={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: theme.m3.surfaceContainerLowest,
                  borderRadius: 4,
                  overflow: 'hidden',
                  minHeight: 240,
                }}
              >
                {visiblePhotos.length > 1 && (
                  <IconButton
                    aria-label="Previous photo"
                    onClick={() =>
                      setLightboxIdx((prev) =>
                        prev === null ? null : (prev - 1 + visiblePhotos.length) % visiblePhotos.length
                      )
                    }
                    sx={{
                      position: 'absolute',
                      left: 8,
                      zIndex: 2,
                      bgcolor: 'rgba(15, 23, 42, 0.72)',
                      color: '#fff',
                      '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.9)' },
                    }}
                  >
                    <ChevronLeftRoundedIcon />
                  </IconButton>
                )}

                <Box
                  component="img"
                  src={activeLightboxPhoto.imageUrl}
                  alt={activeLightboxPhoto.title}
                  sx={{
                    maxWidth: '100%',
                    maxHeight: '64vh',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />

                {visiblePhotos.length > 1 && (
                  <IconButton
                    aria-label="Next photo"
                    onClick={() =>
                      setLightboxIdx((prev) =>
                        prev === null ? null : (prev + 1) % visiblePhotos.length
                      )
                    }
                    sx={{
                      position: 'absolute',
                      right: 8,
                      zIndex: 2,
                      bgcolor: 'rgba(15, 23, 42, 0.72)',
                      color: '#fff',
                      '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.9)' },
                    }}
                  >
                    <ChevronRightRoundedIcon />
                  </IconButton>
                )}
              </Box>

              <Typography variant="caption" className="mono-num" color="text.secondary" display="block" sx={{ mt: 1.2 }}>
                Filename: {activeLightboxPhoto.filename}
                {visiblePhotos.length > 1 && lightboxIdx !== null
                  ? `  •  ${lightboxIdx + 1} / ${visiblePhotos.length}`
                  : ''}
              </Typography>
            </DialogContent>

            <DialogActions sx={{ px: 3, py: 1.8, justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
              <Button onClick={() => setLightboxIdx(null)} color="inherit">
                Close
              </Button>
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  startIcon={
                    copiedId === activeLightboxPhoto.id ? (
                      <CheckRoundedIcon fontSize="small" />
                    ) : (
                      <ContentCopyRoundedIcon fontSize="small" />
                    )
                  }
                  onClick={() => handleCopyPhoto(activeLightboxPhoto)}
                >
                  {copiedId === activeLightboxPhoto.id ? 'Copied!' : 'Copy Image'}
                </Button>
                <Button
                  variant="contained"
                  disabled={downloadingId === activeLightboxPhoto.id}
                  startIcon={<DownloadRoundedIcon fontSize="small" />}
                  onClick={() => handleDownloadSingle(activeLightboxPhoto)}
                >
                  {downloadingId === activeLightboxPhoto.id ? 'Downloading…' : 'Download Photo'}
                </Button>
              </Stack>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Stack>
  );
}
