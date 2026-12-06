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
import { maimaiApi } from '../services/api';
import type { ServerId, ServerState } from '../types/maimai';

interface ConnectDialogProps {
  open: boolean;
  onClose: () => void;
  isLive: boolean;
  serverState: ServerState | null;
  onConnected: (message?: string) => Promise<void>;
  onDisconnected: () => Promise<void>;
}

export function ConnectDialog({
  open,
  onClose,
  isLive,
  serverState,
  onConnected,
  onDisconnected,
}: ConnectDialogProps) {
  const theme = useTheme();
  const [tab, setTab] = useState(0);
  const [sid, setSid] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [retention, setRetention] = useState(true);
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
        autoSwitch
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
      const res = await maimaiApi.connectWithCookies(cookieString, selectedServer, autoSwitch);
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
      <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h6" fontWeight={800}>
            Connect to Maiterial Net
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Direct local proxy — credentials are never stored on disk, with automatic `clal` session renewal
          </Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Close connect dialog">
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <Box sx={{ px: 3 }}>
        {/* Target Server Picker */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
          <FormControl size="small" fullWidth>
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
            label={autoSwitch ? 'Auto-Switch: ON' : 'Auto-Switch: OFF'}
            onClick={() => setAutoSwitch((v) => !v)}
            color={autoSwitch ? 'primary' : 'default'}
            sx={{ fontWeight: 700, borderRadius: 999, flexShrink: 0 }}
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
            p: 0.5,
            minHeight: 42,
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              borderRadius: 999,
              minHeight: 36,
              zIndex: 1,
              '&.Mui-selected': {
                bgcolor: theme.m3.primaryContainer,
                color: theme.m3.onPrimaryContainer,
              },
            },
          }}
        >
          <Tab icon={<LockRoundedIcon fontSize="small" />} iconPosition="start" label="SEGA ID Login" />
          <Tab
            icon={<CookieRoundedIcon fontSize="small" />}
            iconPosition="start"
            label="Session Cookie (SNS / DevTools)"
          />
        </Tabs>
      </Box>

      <DialogContent sx={{ pt: 2.5 }}>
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
                Disconnect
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
                  p: 2,
                  borderRadius: 4,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${theme.m3.outlineVariant}88`,
                }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2">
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
                  sx={{ mt: 0.5 }}
                  control={
                    <Switch
                      checked={retention}
                      onChange={(e) => setRetention(e.target.checked)}
                      size="small"
                    />
                  }
                  label={
                    <Typography variant="caption" color="text.secondary">
                      Keep auto-login enabled (`clal` token auto-renews expired sessions)
                    </Typography>
                  }
                />
              </Box>

              <Stack direction="row" justifyContent="space-between" alignItems="center">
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
                  Uses X/Facebook/LINE? Switch to Cookie tab →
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
            </Stack>
          </Box>
        )}
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between' }}>
        <Button onClick={onClose} color="inherit">
          Continue in Demo Mode
        </Button>
        {tab === 0 ? (
          <Button
            type="submit"
            form="sega-login-form"
            variant="contained"
            disabled={loading || !agreedTerms || !sid.trim() || !password}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : undefined}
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
          >
            {loading ? 'Verifying…' : 'Sync with Session Cookie'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
