import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import AutoFixHighRoundedIcon from '@mui/icons-material/AutoFixHighRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import PhoneAndroidRoundedIcon from '@mui/icons-material/PhoneAndroidRounded';
import type { ServerHealthStatus, ServerId, ServerState } from '../types/maimai';
import {
  getBackendBaseUrl,
  isCleartextLanBackend,
  isNativeApp,
  isUsingOnDeviceBackend,
  setBackendBaseUrl,
  testBackendHealth,
} from '../services/api';

interface ServerSwitcherDialogProps {
  open: boolean;
  onClose: () => void;
  serverState: ServerState | null;
  onSelectServer: (serverId: ServerId, customOrigin?: string, autoSwitch?: boolean) => Promise<void>;
  onAutoSelect: (customOrigin?: string) => Promise<void>;
  onProbeAll: (customOrigin?: string) => Promise<void>;
  onBackendUrlChanged?: () => Promise<void>;
}

function getHealthBadge(health: ServerHealthStatus): { label: string; color: string; bg: string } {
  switch (health) {
    case 'online':
      return { label: 'ONLINE', color: '#16a34a', bg: 'rgba(22, 163, 74, 0.16)' };
    case 'maintenance':
      return { label: 'MAINTENANCE', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.18)' };
    case 'tls_issue':
      return { label: 'TLS CHAIN', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.18)' };
    case 'local':
      return { label: 'LOCAL', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.16)' };
    default:
      return { label: 'UNREACHABLE', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.16)' };
  }
}

export function ServerSwitcherDialog({
  open,
  onClose,
  serverState,
  onSelectServer,
  onAutoSelect,
  onProbeAll,
  onBackendUrlChanged,
}: ServerSwitcherDialogProps) {
  const theme = useTheme();
  const nativeAndroid = isNativeApp();
  const usingInternal = isUsingOnDeviceBackend();
  const [customUrl, setCustomUrl] = useState(serverState?.customOrigin || '');
  const [backendUrlInput, setBackendUrlInput] = useState(() => getBackendBaseUrl());
  const [backendStatus, setBackendStatus] = useState<{
    severity: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [confirmLanHttp, setConfirmLanHttp] = useState(false);
  const [busy, setBusy] = useState<'probe' | 'auto' | 'select' | 'backend' | null>(null);

  const inputIsCleartextLan = isCleartextLanBackend(backendUrlInput);

  useEffect(() => {
    if (serverState?.customOrigin !== undefined) {
      setCustomUrl(serverState.customOrigin);
    }
  }, [serverState?.customOrigin]);

  useEffect(() => {
    if (open) {
      const saved = getBackendBaseUrl();
      setBackendUrlInput(saved);
      setConfirmLanHttp(isCleartextLanBackend(saved));
      setBackendStatus(null);
    }
  }, [open]);

  const handleSaveBackendUrl = async () => {
    const trimmed = backendUrlInput.trim();
    if (!trimmed) {
      setBackendBaseUrl('');
      setConfirmLanHttp(false);
      setBackendStatus({
        severity: 'info',
        message: nativeAndroid
          ? 'Switched to Internal On-Device Server (works anywhere on Wi-Fi or 5G).'
          : 'Cleared remote backend URL (using same-origin).',
      });
      await onBackendUrlChanged?.();
      return;
    }
    if (isCleartextLanBackend(trimmed) && !confirmLanHttp) {
      setBackendStatus({
        severity: 'error',
        message: 'Confirm the private LAN HTTP warning below before connecting over unencrypted http://.',
      });
      return;
    }
    setBusy('backend');
    setBackendStatus(null);
    try {
      const check = await testBackendHealth(trimmed);
      if (!check.ok) {
        setBackendStatus({
          severity: 'error',
          message: check.error || 'Could not reach Maiterial Net server.',
        });
        return;
      }
      const saved = setBackendBaseUrl(trimmed);
      setBackendUrlInput(saved);
      setBackendStatus({
        severity: 'success',
        message: `Connected to ${saved} (${check.service || 'Maiterial Net BFF'})!`,
      });
      await onBackendUrlChanged?.();
    } finally {
      setBusy(null);
    }
  };

  const handleClearBackendUrl = async () => {
    setBackendBaseUrl('');
    setBackendUrlInput('');
    setBackendStatus({
      severity: 'success',
      message: nativeAndroid
        ? 'Switched back to Internal On-Device Server (no PC/VPS needed).'
        : 'Reset to local same-origin backend.',
    });
    await onBackendUrlChanged?.();
  };

  const handleToggleAuto = async (checked: boolean) => {
    if (!serverState) return;
    setBusy('select');
    try {
      await onSelectServer(serverState.activeServerId, customUrl, checked);
    } finally {
      setBusy(null);
    }
  };

  const handleManualPick = async (id: ServerId) => {
    if (!serverState) return;
    if (id === 'custom') {
      const trimmedCustom = customUrl.trim();
      if (!/^https:\/\/[^/\s]+/i.test(trimmedCustom)) {
        setBackendStatus({
          severity: 'error',
          message: 'Custom mirror URLs must use https:// (port 443).',
        });
        return;
      }
    }
    setBusy('select');
    try {
      await onSelectServer(id, id === 'custom' ? customUrl.trim() : undefined, serverState.autoSwitch);
    } finally {
      setBusy(null);
    }
  };

  const handleAutoSwitchNow = async () => {
    setBusy('auto');
    try {
      await onAutoSelect(customUrl || undefined);
    } finally {
      setBusy(null);
    }
  };

  const handlePing = async () => {
    setBusy('probe');
    try {
      await onProbeAll(customUrl || undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1.2} alignItems="center">
          <DnsRoundedIcon color="primary" />
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Server Switcher (Auto & Manual)
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Switch between International, Japan, Custom Mirror, or Local Demo Sandbox
            </Typography>
          </Box>
        </Stack>
        <IconButton onClick={onClose} aria-label="Close server switcher">
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ pt: 1.5 }}>
        <Stack spacing={2}>
          {/* Android On-Device Engine / Optional Remote Backend URL */}
          <Box
            sx={{
              p: 2,
              borderRadius: 4,
              bgcolor: theme.m3.surfaceContainerHigh,
              border: nativeAndroid
                ? `2px solid ${theme.palette.primary.main}`
                : `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              useFlexGap
              sx={{ mb: 0.8 }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <PhoneAndroidRoundedIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" fontWeight={800}>
                  {nativeAndroid
                    ? 'Backend Engine (On-Device / Optional Remote)'
                    : 'Maiterial Net Backend URL (Mobile / Remote)'}
                </Typography>
              </Stack>
              {nativeAndroid && (
                <Chip
                  size="small"
                  icon={usingInternal ? <CheckCircleRoundedIcon fontSize="small" /> : undefined}
                  label={usingInternal ? 'Internal (On-Device)' : 'Remote Server'}
                  color={usingInternal ? 'success' : 'primary'}
                  sx={{ fontWeight: 800, height: 22 }}
                />
              )}
            </Stack>

            {nativeAndroid && usingInternal && (
              <Alert severity="success" sx={{ mb: 1.4, borderRadius: 3 }}>
                <strong>Internal On-Device Server Active</strong> — Running directly inside your phone with no PC or external server required. Works anywhere on Wi-Fi or mobile data.
              </Alert>
            )}

            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.4 }}>
              {nativeAndroid
                ? 'Leave empty to run 100% on-device anywhere. Optionally enter a PC/LAN or self-hosted Maiterial Net URL below if you prefer a remote backend.'
                : 'Point a remote browser to your PC/LAN or self-hosted Maiterial Net server. On your PC, start with HOST=0.0.0.0 npm start on the same Wi-Fi network.'}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                size="small"
                fullWidth
                label={nativeAndroid ? 'Optional Remote Backend URL' : 'Backend Server URL'}
                placeholder="https://maiterial.example.com or http://192.168.1.50:3001"
                value={backendUrlInput}
                onChange={(e) => {
                  setBackendUrlInput(e.target.value);
                  setConfirmLanHttp(false);
                }}
              />
              <Button
                size="small"
                variant="contained"
                disabled={busy !== null || (inputIsCleartextLan && !confirmLanHttp)}
                onClick={handleSaveBackendUrl}
                sx={{ flexShrink: 0 }}
              >
                {busy === 'backend' ? 'Testing…' : 'Test & Save'}
              </Button>
              {getBackendBaseUrl() && (
                <Button
                  size="small"
                  variant="outlined"
                  disabled={busy !== null}
                  onClick={handleClearBackendUrl}
                  sx={{ flexShrink: 0 }}
                >
                  {nativeAndroid ? 'Use Internal (On-Device)' : 'Reset'}
                </Button>
              )}
            </Stack>
            {inputIsCleartextLan && (
              <Alert severity="warning" sx={{ mt: 1.2, borderRadius: 3 }}>
                <Typography variant="caption" display="block" sx={{ mb: 0.5 }}>
                  <strong>Unencrypted LAN HTTP detected:</strong> Traffic (including SEGA login credentials) is not encrypted in transit. Only connect to a PC on your own trusted private Wi-Fi network.
                </Typography>
                <FormControlLabel
                  sx={{ m: 0 }}
                  control={
                    <Checkbox
                      size="small"
                      checked={confirmLanHttp}
                      onChange={(e) => setConfirmLanHttp(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="caption" fontWeight={700}>
                      I trust this private LAN network and understand credentials are sent over HTTP
                    </Typography>
                  }
                />
              </Alert>
            )}
            {backendStatus && (
              <Alert severity={backendStatus.severity} sx={{ mt: 1.2, borderRadius: 3 }}>
                {backendStatus.message}
              </Alert>
            )}
          </Box>

          {serverState && (
          <>
          {/* Auto-Switch Control Box */}
          <Box
            sx={{
              p: 2,
              borderRadius: 4,
              bgcolor: theme.m3.primaryContainer,
              color: theme.m3.onPrimaryContainer,
            }}
          >
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
            >
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Switch
                    checked={serverState.autoSwitch}
                    onChange={(e) => handleToggleAuto(e.target.checked)}
                    disabled={busy !== null}
                  />
                }
                label={
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800}>
                      Automatic Server Failover & Region Detection
                    </Typography>
                    <Typography variant="caption" sx={{ opacity: 0.85 }} display="block">
                      Automatically switches if a server is in maintenance or your account/cookie belongs to another region
                    </Typography>
                  </Box>
                }
              />
            </Stack>

            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
              <Button
                size="small"
                variant="contained"
                startIcon={
                  busy === 'auto' ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <AutoFixHighRoundedIcon />
                  )
                }
                disabled={busy !== null}
                onClick={handleAutoSwitchNow}
              >
                Auto-Select Fastest Healthy Server
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={
                  busy === 'probe' ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <SpeedRoundedIcon />
                  )
                }
                disabled={busy !== null}
                onClick={handlePing}
                sx={{ borderColor: `${theme.m3.onPrimaryContainer}55`, color: theme.m3.onPrimaryContainer }}
              >
                Ping All Servers
              </Button>
            </Stack>
          </Box>

          {serverState.lastSwitchReason && (
            <Alert severity="info" sx={{ borderRadius: 3 }}>
              {serverState.lastSwitchReason}
            </Alert>
          )}

          {/* Server Cards */}
          <Stack spacing={1.2}>
            {serverState.servers.map((srv) => {
              const selected = srv.id === serverState.activeServerId;
              const badge = getHealthBadge(srv.health);
              const isCustom = srv.id === 'custom';

              return (
                <Box
                  key={srv.id}
                  sx={{
                    p: 2,
                    borderRadius: 4,
                    bgcolor: selected ? theme.m3.surfaceContainerHigh : theme.m3.surfaceContainerLow,
                    border: selected
                      ? `2px solid ${theme.palette.primary.main}`
                      : `1px solid ${theme.m3.outlineVariant}66`,
                    transition: 'border-color 150ms ease',
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="flex-start"
                    spacing={1.5}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Typography variant="subtitle2" fontWeight={800}>
                          {srv.name}
                        </Typography>
                        <Chip
                          size="small"
                          label={srv.region}
                          sx={{ height: 20, fontSize: '0.66rem', fontWeight: 700 }}
                        />
                        <Chip
                          size="small"
                          label={
                            srv.latencyMs !== undefined && srv.id !== 'demo'
                              ? `${badge.label} • ${srv.latencyMs}ms`
                              : badge.label
                          }
                          className="mono-num"
                          sx={{
                            height: 20,
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            bgcolor: badge.bg,
                            color: badge.color,
                          }}
                        />
                      </Stack>

                      {srv.origin && (
                        <Typography
                          variant="caption"
                          className="mono-num"
                          color="primary.main"
                          fontWeight={700}
                          display="block"
                          sx={{ mt: 0.4 }}
                        >
                          {srv.origin}
                        </Typography>
                      )}

                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                        {srv.statusNote || srv.description}
                      </Typography>
                    </Box>

                    {selected ? (
                      <Chip
                        size="small"
                        icon={<CheckCircleRoundedIcon fontSize="small" />}
                        label="Active"
                        color="primary"
                        sx={{ fontWeight: 800, flexShrink: 0 }}
                      />
                    ) : (
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={busy !== null || (isCustom && !customUrl.trim())}
                        onClick={() => handleManualPick(srv.id)}
                        sx={{ flexShrink: 0 }}
                      >
                        Switch
                      </Button>
                    )}
                  </Stack>

                  {isCustom && (
                    <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                      <TextField
                        size="small"
                        fullWidth
                        label="Custom Server Origin URL"
                        placeholder="https://my-maimai-proxy.example.com"
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                      />
                      <Button
                        size="small"
                        variant="contained"
                        disabled={busy !== null || !customUrl.trim()}
                        onClick={() => handleManualPick('custom')}
                        sx={{ flexShrink: 0 }}
                      >
                        Use URL
                      </Button>
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Stack>
          </>
          )}
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 1.8 }}>
        <Button onClick={onClose} variant="contained">
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}
