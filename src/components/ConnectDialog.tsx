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
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import CookieRoundedIcon from '@mui/icons-material/CookieRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import {
  getBackendBaseUrl,
  isCleartextLanBackend,
  isUsingOnDeviceBackend,
  maimaiApi,
} from '../services/api';
import type { ServerId, ServerState } from '../types/maimai';

interface ConnectDialogProps {
  open: boolean;
  onClose: () => void;
  isLive: boolean;
  serverState: ServerState | null;
  sessionExpiredNotice?: string | null;
  onConnected: (message?: string) => Promise<void>;
  onDisconnected: () => Promise<void>;
}

export function ConnectDialog({
  open,
  onClose,
  isLive,
  serverState,
  sessionExpiredNotice,
  onConnected,
  onDisconnected,
}: ConnectDialogProps) {
  const theme = useTheme();
  const onDeviceAndroid = isUsingOnDeviceBackend();
  const activeRemoteBackend = getBackendBaseUrl();
  const isRemoteCleartextLan = activeRemoteBackend ? isCleartextLanBackend(activeRemoteBackend) : false;
  const [tab, setTab] = useState(0);
  const [sid, setSid] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [retention, setRetention] = useState(true);
  const [autoRelogin, setAutoRelogin] = useState(false);
  const [cookieString, setCookieString] = useState('');
  const [selectedServer, setSelectedServer] = useState<ServerId>(
    serverState?.activeServerId && serverState.activeServerId !== 'demo'
      ? serverState.activeServerId
      : 'intl'
  );
  const [autoSwitch, setAutoSwitch] = useState<boolean>(serverState?.autoSwitch ?? true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSid('');
      setPassword('');
      setShowPassword(false);
      setCookieString('');
      setError(null);
    } else if (serverState) {
      setSelectedServer(
        serverState.activeServerId && serverState.activeServerId !== 'demo'
          ? serverState.activeServerId
          : 'intl'
      );
      setAutoSwitch(serverState.autoSwitch ?? true);
    }
  }, [open, serverState]);

  const handleSegaLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await maimaiApi.loginWithSegaId(
        sid,
        password,
        retention,
        selectedServer,
        autoSwitch,
        onDeviceAndroid && retention && autoRelogin
      );
      setSid('');
      setPassword('');
      setShowPassword(false);
      await onConnected(
        res.switchedServer
          ? `Connected live! Auto-switched to ${res.serverId?.toUpperCase()} server.`
          : undefined
      );
      onClose();
    } catch (err) {
      setPassword('');
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleCookieConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await maimaiApi.connectWithCookies(
        cookieString,
        selectedServer,
        autoSwitch,
        retention
      );
      setCookieString('');
      await onConnected(
        res.switchedServer
          ? `Connected live! Auto-detected ${res.serverId?.toUpperCase()} server from cookies.`
          : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify session cookies.');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setLoading(true);
    try {
      await maimaiApi.logout();
      setSid('');
      setPassword('');
      setShowPassword(false);
      setCookieString('');
      setError(null);
      await onDisconnected();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle
        sx={{
          px: { xs: 2, sm: 3 },
          pt: { xs: 2, sm: 2.5 },
          pb: 1.25,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="h6"
            fontWeight={800}
            sx={{ fontSize: { xs: '1.12rem', sm: '1.25rem' }, lineHeight: 1.25 }}
          >
            Connect to Maiterial Net
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            display="block"
            sx={{ mt: 0.4, lineHeight: 1.4 }}
          >
            {onDeviceAndroid
              ? 'With stay-signed-in enabled, only revocable session cookies are encrypted in Android Keystore — your raw password is never saved to disk.'
              : 'Credentials stay in memory only — never written to disk, with automatic clal session renewal.'}
          </Typography>
        </Box>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label="Close connect dialog"
          sx={{ mt: -0.25, mr: -0.5, flexShrink: 0 }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <Box sx={{ px: { xs: 2, sm: 3 }, pt: 1, pb: 0.5 }}>
        {/* Target Server Picker */}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
            <InputLabel>Target Server</InputLabel>
            <Select
              label="Target Server"
              value={selectedServer}
              onChange={(e) => setSelectedServer(e.target.value as ServerId)}
            >
              <MenuItem value="intl">International (maimaidx-eng.com)</MenuItem>
              <MenuItem value="jp">Japan (maimaidx.jp)</MenuItem>
              {serverState?.customOrigin && (
                <MenuItem value="custom">Custom ({serverState.customOrigin})</MenuItem>
              )}
            </Select>
          </FormControl>
          <Chip
            size="small"
            label={autoSwitch ? 'Auto: ON' : 'Auto: OFF'}
            onClick={() => setAutoSwitch((v) => !v)}
            color={autoSwitch ? 'primary' : 'default'}
            sx={{
              fontWeight: 700,
              borderRadius: 999,
              flexShrink: 0,
              height: 36,
              px: 0.5,
            }}
          />
        </Stack>

        <Tabs
          value={tab}
          onChange={(_, v) => {
            setTab(v);
            setError(null);
          }}
          variant="fullWidth"
          sx={{
            bgcolor: theme.m3.surfaceContainerLow,
            borderRadius: 999,
            p: 0.45,
            minHeight: 40,
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              borderRadius: 999,
              minHeight: 36,
              py: 0.6,
              px: { xs: 1, sm: 2 },
              fontSize: { xs: '0.8rem', sm: '0.875rem' },
              whiteSpace: 'nowrap',
              zIndex: 1,
              '&.Mui-selected': {
                bgcolor: theme.m3.primaryContainer,
                color: theme.m3.onPrimaryContainer,
              },
            },
          }}
        >
          <Tab icon={<LockRoundedIcon sx={{ fontSize: 17 }} />} iconPosition="start" label="SEGA ID" />
          <Tab
            icon={<CookieRoundedIcon sx={{ fontSize: 17 }} />}
            iconPosition="start"
            label="Session Cookie"
          />
        </Tabs>
      </Box>

      <DialogContent sx={{ px: { xs: 2, sm: 3 }, pt: 2, pb: 2 }}>
        {activeRemoteBackend && (
          <Alert
            severity={isRemoteCleartextLan ? 'warning' : 'info'}
            sx={{ mb: 2, borderRadius: 3 }}
          >
            {isRemoteCleartextLan ? (
              <>
                <strong>Unencrypted LAN Backend:</strong> Credentials will be sent over cleartext HTTP to{' '}
                <code>{activeRemoteBackend}</code>. Use only on a trusted private home Wi-Fi network.
              </>
            ) : (
              <>
                <strong>Remote Backend:</strong> Signing in via <code>{activeRemoteBackend}</code>.
              </>
            )}
          </Alert>
        )}

        {sessionExpiredNotice && !isLive && (
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 3 }}>
            {sessionExpiredNotice}
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 3 }}>
            {error}
          </Alert>
        )}

        {isLive && (
          <Alert
            severity="success"
            sx={{ mb: 2, borderRadius: 3 }}
            action={
              <Button color="inherit" size="small" onClick={handleDisconnect} disabled={loading}>
                {onDeviceAndroid ? 'Disconnect & Forget' : 'Disconnect'}
              </Button>
            }
          >
            Currently connected live to{' '}
            <strong>{serverState?.activeServerId.toUpperCase() || 'INTL'}</strong> server.
          </Alert>
        )}

        {tab === 0 ? (
          <Box component="form" id="sega-login-form" onSubmit={handleSegaLogin}>
            <Stack spacing={2}>
              <TextField
                label="SEGA ID"
                value={sid}
                onChange={(e) => setSid(e.target.value)}
                fullWidth
                autoComplete="username"
                required
                placeholder="Enter your SEGA ID"
              />
              <TextField
                label="Password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                fullWidth
                autoComplete="current-password"
                required
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          onClick={() => setShowPassword((prev) => !prev)}
                          edge="end"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <VisibilityOffRoundedIcon /> : <VisibilityRoundedIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />

              <Box
                sx={{
                  p: { xs: 1.5, sm: 2 },
                  borderRadius: 3.5,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${theme.m3.outlineVariant}88`,
                }}
              >
                <FormControlLabel
                  sx={{ alignItems: 'flex-start', mx: 0, gap: 0.5 }}
                  control={
                    <Checkbox
                      size="small"
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      sx={{ p: 0.5, mt: -0.2 }}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontSize: '0.84rem', lineHeight: 1.4 }}>
                      I agree to the{' '}
                      <Link
                        href="https://maimaidx-eng.com/maimai-mobile/termsOfService/"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Official NET Terms of Service
                      </Link>{' '}
                      and{' '}
                      <Link
                        href="https://my-aime.net/en/term"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Aime Terms of Use
                      </Link>
                      .
                    </Typography>
                  }
                />
                <FormControlLabel
                  sx={{ mt: 1, alignItems: 'center', mx: 0, gap: 0.75 }}
                  control={
                    <Switch
                      checked={retention}
                      onChange={(e) => {
                        setRetention(e.target.checked);
                        if (!e.target.checked) setAutoRelogin(false);
                      }}
                      size="small"
                    />
                  }
                  label={
                    <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.35, display: 'block' }}>
                      {onDeviceAndroid
                        ? 'Remember login & keep Live Mode active after restarting (encrypted in Android Keystore)'
                        : 'Keep auto-login enabled (clal token auto-renews expired sessions)'}
                    </Typography>
                  }
                />
                {onDeviceAndroid && retention && (
                  <FormControlLabel
                    sx={{ mt: 0.8, alignItems: 'center', mx: 0, gap: 0.75 }}
                    control={
                      <Switch
                        checked={autoRelogin}
                        onChange={(e) => setAutoRelogin(e.target.checked)}
                        size="small"
                      />
                    }
                    label={
                      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.35, display: 'block' }}>
                        <strong>Auto re-sign-in fallback (optional):</strong> Also store encrypted SEGA ID/password in Android Keystore to silently re-sign in if SEGA revokes the auto-login cookie. Cleared on Disconnect &amp; Forget.
                      </Typography>
                    }
                  />
                )}
              </Box>

              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={0.5}
              >
                <Link
                  href="https://gw.sega.jp/gw/login/remind.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="caption"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4 }}
                >
                  Forgot SEGA ID or password?
                  <OpenInNewRoundedIcon sx={{ fontSize: 13 }} />
                </Link>
                <Typography variant="caption" color="text.secondary">
                  Uses X/Facebook/LINE? Switch to Session Cookie →
                </Typography>
              </Stack>
            </Stack>
          </Box>
        ) : (
          <Box component="form" id="cookie-connect-form" onSubmit={handleCookieConnect}>
            <Stack spacing={2}>
              <Alert severity="info" sx={{ borderRadius: 3 }}>
                Recommended if you sign in via <strong>X / Twitter, Facebook, or LINE</strong>.
                Include <code>clal</code> along with <code>userId</code> and <code>_t</code> so
                sessions automatically renew without expiring!
              </Alert>

              <Box
                sx={{
                  p: 2,
                  borderRadius: 4,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${theme.m3.outlineVariant}66`,
                }}
              >
                <Typography variant="subtitle2" gutterBottom>
                  How to grab your session cookies in Chrome DevTools
                </Typography>
                <Typography variant="body2" color="text.secondary" component="ol" sx={{ pl: 2.2, m: 0 }}>
                  <li>
                    Sign in normally at{' '}
                    <Link
                      href="https://maimaidx-eng.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      maimaidx-eng.com
                    </Link>{' '}
                    (or <code>maimaidx.jp</code>) in Chrome.
                  </li>
                  <li>
                    Open <strong>Chrome DevTools (F12) → Network</strong>, reload{' '}
                    <code>/maimai-mobile/home/</code>, and copy the full <code>Cookie</code>{' '}
                    request header.
                  </li>
                  <li>Paste it below — Auto-Switch will also detect the matching server automatically.</li>
                </Typography>
              </Box>

              <TextField
                label="Cookie Header String"
                multiline
                minRows={3}
                value={cookieString}
                onChange={(e) => setCookieString(e.target.value)}
                placeholder="_t=abc123...; userId=987654...; clal=..."
                fullWidth
                required
                InputProps={{ sx: { fontFamily: '"JetBrains Mono", monospace', fontSize: '0.82rem' } }}
              />

              {onDeviceAndroid && (
                <FormControlLabel
                  sx={{ alignItems: 'center', mx: 0, gap: 0.75 }}
                  control={
                    <Switch
                      checked={retention}
                      onChange={(e) => setRetention(e.target.checked)}
                      size="small"
                    />
                  }
                  label={
                    <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.35, display: 'block' }}>
                      Remember session cookies across app restarts (encrypted in Android Keystore)
                    </Typography>
                  }
                />
              )}
            </Stack>
          </Box>
        )}
      </DialogContent>

      <Divider />
      <DialogActions
        sx={{
          px: { xs: 2, sm: 3 },
          py: { xs: 1.5, sm: 2 },
          flexDirection: { xs: 'column-reverse', sm: 'row' },
          justifyContent: { sm: 'space-between' },
          alignItems: { xs: 'stretch', sm: 'center' },
          gap: 1,
          '& > :not(style) ~ :not(style)': { ml: { xs: 0, sm: 1 } },
        }}
      >
        <Button onClick={onClose} color="inherit" sx={{ whiteSpace: 'nowrap' }}>
          Continue in Demo Mode
        </Button>
        {tab === 0 ? (
          <Button
            type="submit"
            form="sega-login-form"
            variant="contained"
            disabled={loading || !agreedTerms || !sid.trim() || !password}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ whiteSpace: 'nowrap' }}
          >
            {loading ? 'Signing in…' : 'Sign In to Live NET'}
          </Button>
        ) : (
          <Button
            type="submit"
            form="cookie-connect-form"
            variant="contained"
            disabled={loading || !cookieString.trim()}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ whiteSpace: 'nowrap' }}
          >
            {loading ? 'Verifying…' : 'Sync with Session Cookie'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
