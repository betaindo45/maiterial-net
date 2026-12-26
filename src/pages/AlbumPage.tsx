import { useCallback, useEffect, useRef, useState } from 'react';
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
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import PhotoLibraryRoundedIcon from '@mui/icons-material/PhotoLibraryRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import FolderZipRoundedIcon from '@mui/icons-material/FolderZipRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import SelectAllRoundedIcon from '@mui/icons-material/SelectAllRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import { MarqueeText } from '../components/MarqueeText';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import type { AlbumData, AlbumPhotoItem } from '../types/maimai';
import {
  fetchOnDeviceDataUrl,
  getBackendBaseUrl,
  getStoredSessionToken,
  isUsingOnDeviceBackend,
} from '../services/api';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';
import { getUpstreamUrl } from '../router/maimaiRoutes';
import { ChartTypeBadge, DifficultyPill } from '../components/RatingBadge';
import { ResilientImage } from '../components/ResilientImage';
import { sanitizeDownloadFilename } from '../utils/safeUrl';
import { createZipBlob, type ZipEntryInput } from '../utils/zipBuilder';

interface AlbumPageProps {
  album: AlbumData;
  onNotify?: (message: string, severity?: 'success' | 'info' | 'warning') => void;
}

const ALLOWED_PHOTO_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function inferExtFromMime(mime: string, fallbackFilename: string): string {
  const safeBase = sanitizeDownloadFilename(fallbackFilename, 'maiterial-photo.jpg');
  const lower = mime.toLowerCase();
  let ext = '.jpg';
  if (lower.includes('png')) ext = '.png';
  else if (lower.includes('webp')) ext = '.webp';
  else if (lower.includes('gif')) ext = '.gif';

  if (/\.(jpe?g|png|webp|gif)$/i.test(safeBase)) {
    return safeBase.replace(/\.(jpe?g|png|webp|gif)$/i, ext);
  }
  return `${safeBase}${ext}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const mimeMatch = /^data:([^;]+);base64$/i.exec(header.trim());
  const rawMime = mimeMatch ? mimeMatch[1].toLowerCase().trim() : '';
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_PHOTO_MIME.has(mime)) {
    throw new Error('Unsupported photo image format.');
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

const PHOTO_RETRY_DELAYS_MS = [600, 1500];

interface CachedPhotoBlob {
  blob: Blob;
  filename: string;
}

async function fetchPhotoBlob(
  photo: AlbumPhotoItem,
  cache?: Map<string, CachedPhotoBlob>
): Promise<CachedPhotoBlob> {
  const cacheKey = `${photo.id}:${photo.imageUrl}`;
  const existing = cache?.get(cacheKey);
  if (existing) {
    return existing;
  }

  if (photo.imageUrl.startsWith('data:')) {
    const blob = dataUrlToBlob(photo.imageUrl);
    const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
    const result = { blob, filename };
    cache?.set(cacheKey, result);
    return result;
  }

  if (isUsingOnDeviceBackend() && photo.imageUrl.startsWith('https://')) {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= PHOTO_RETRY_DELAYS_MS.length; attempt++) {
      try {
        const dataUrl = await fetchOnDeviceDataUrl(photo.imageUrl);
        if (dataUrl) {
          const blob = dataUrlToBlob(dataUrl);
          const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
          const result = { blob, filename };
          cache?.set(cacheKey, result);
          return result;
        }
        lastErr = new Error('Unable to download cabinet photo on device.');
      } catch (err) {
        lastErr = err;
      }
      if (attempt < PHOTO_RETRY_DELAYS_MS.length) {
        await new Promise((r) => window.setTimeout(r, PHOTO_RETRY_DELAYS_MS[attempt]));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Unable to download cabinet photo on device.');
  }

  // Strictly scope session cookies & X-Maiterial-Session header ONLY to our active backend /api/ origin
  const target = new URL(photo.imageUrl, window.location.origin);
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    throw new Error('Blocked unsupported photo URL.');
  }
  const activeBackendOrigin = getBackendBaseUrl() || window.location.origin;
  const isBackendApiRequest =
    target.origin === activeBackendOrigin && target.pathname.startsWith('/api/');

  const sid = isBackendApiRequest && getBackendBaseUrl() ? getStoredSessionToken() : '';

  for (let attempt = 0; attempt <= PHOTO_RETRY_DELAYS_MS.length; attempt++) {
    try {
      const res = await fetch(target.toString(), {
        credentials: isBackendApiRequest ? 'include' : 'omit',
        headers: sid ? { 'X-Maiterial-Session': sid } : undefined,
      });
      if (res.ok) {
        const blob = await res.blob();
        const filename = inferExtFromMime(blob.type || 'image/jpeg', photo.filename);
        const result = { blob, filename };
        cache?.set(cacheKey, result);
        return result;
      }
      const isRetryable = res.status === 429 || res.status >= 500;
      if (isRetryable && attempt < PHOTO_RETRY_DELAYS_MS.length) {
        const retryAfterSec = Number.parseInt(res.headers.get('retry-after') || '', 10);
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 3000)
            : PHOTO_RETRY_DELAYS_MS[attempt];
        await new Promise((r) => window.setTimeout(r, delayMs));
        continue;
      }
      throw new Error(`Failed to fetch photo (${res.status})`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Failed to fetch photo (')) {
        throw err;
      }
      if (attempt < PHOTO_RETRY_DELAYS_MS.length) {
        await new Promise((r) => window.setTimeout(r, PHOTO_RETRY_DELAYS_MS[attempt]));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to fetch photo.');
}

export function AlbumPage({ album, onNotify }: AlbumPageProps) {
  const theme = useTheme();
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Reuse fetched photo blobs for this tab session so Download, Copy, Share, and ZIP do not re-fetch
  const blobCacheRef = useRef<Map<string, CachedPhotoBlob>>(new Map());

  useEffect(() => {
    const cache = blobCacheRef.current;
    cache.clear();
    return () => {
      cache.clear();
    };
  }, [album.photos]);

  useBackHandler(lightboxIdx !== null, () => setLightboxIdx(null));
  useBackHandler(selectMode && lightboxIdx === null, () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  });

  const visiblePhotos = album.photos;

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
      const { blob, filename } = await fetchPhotoBlob(photo, blobCacheRef.current);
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
      const { blob, filename } = await fetchPhotoBlob(photo, blobCacheRef.current);
      await copyImageBlobToClipboard(blob, filename);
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

  const handleSharePhoto = async (photo: AlbumPhotoItem) => {
    try {
      const { blob, filename } = await fetchPhotoBlob(photo, blobCacheRef.current);
      await shareImageBlob(blob, filename, photo.title || 'Cabinet Photo');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify?.(
        err instanceof Error ? err.message : 'Could not share photo — use Download instead.',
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
          const { blob, filename } = await fetchPhotoBlob(photo, blobCacheRef.current);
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

                  {selectMode && (
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<SelectAllRoundedIcon fontSize="small" />}
                      onClick={handleSelectAllVisible}
                    >
                      {selectedIds.size === visiblePhotos.length ? 'Clear' : 'Select All'}
                    </Button>
                  )}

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
              After playing a track at an arcade cabinet, choose to upload your Memorial Photo on the result screen. Uploaded photos appear here (up to 10 recent photos) and can be saved individually or as a ZIP archive.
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
                    <ResilientImage
                      src={photo.imageUrl}
                      alt={`${photo.title} (${photo.playedAt})`}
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
                    <MarqueeText variant="subtitle2" fontWeight={800} sx={{ mb: 0.7 }}>
                      {photo.title}
                    </MarqueeText>

                    <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.4 }}>
                      {photo.difficulty === 'Utage' || photo.chartType === 'UTAGE' ? (
                        <ChartTypeBadge chartType="UTAGE" utageType={photo.utageType} />
                      ) : (
                        <>
                          <DifficultyPill difficulty={photo.difficulty} />
                          {photo.chartType && <ChartTypeBadge chartType={photo.chartType} />}
                        </>
                      )}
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

                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
                        <Tooltip title={copiedId === photo.id ? 'Copied!' : 'Copy image to clipboard'}>
                          <IconButton
                            size="small"
                            aria-label="Copy photo to clipboard"
                            onClick={() => handleCopyPhoto(photo)}
                          >
                            {copiedId === photo.id ? (
                              <CheckRoundedIcon fontSize="small" color="success" />
                            ) : (
                              <ContentCopyRoundedIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        {canShareImages() && (
                          <Tooltip title="Share photo">
                            <IconButton
                              size="small"
                              aria-label="Share photo"
                              onClick={() => handleSharePhoto(photo)}
                            >
                              <ShareRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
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
                  {activeLightboxPhoto.difficulty === 'Utage' || activeLightboxPhoto.chartType === 'UTAGE' ? (
                    <ChartTypeBadge chartType="UTAGE" utageType={activeLightboxPhoto.utageType} />
                  ) : (
                    <>
                      <DifficultyPill difficulty={activeLightboxPhoto.difficulty} />
                      {activeLightboxPhoto.chartType && (
                        <ChartTypeBadge chartType={activeLightboxPhoto.chartType} />
                      )}
                    </>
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

                <ResilientImage
                  src={activeLightboxPhoto.imageUrl}
                  alt={activeLightboxPhoto.title}
                  loading="eager"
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
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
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
                {canShareImages() && (
                  <Button
                    variant="outlined"
                    startIcon={<ShareRoundedIcon fontSize="small" />}
                    onClick={() => handleSharePhoto(activeLightboxPhoto)}
                  >
                    Share
                  </Button>
                )}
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
