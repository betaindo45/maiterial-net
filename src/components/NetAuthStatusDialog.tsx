import { useSyncExternalStore } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import type { AuthProgressPhase, AuthProgressState } from '../services/authProgress';
import { getBrandIconUrl, subscribeBrandIcon } from '../native/appUpdater';

const AUTH_STEPS: Array<{ id: AuthProgressPhase; label: string }> = [
  { id: 'checking', label: 'Checking Session' },
  { id: 'renewing', label: 'Renewing Cookie' },
  { id: 'relogging', label: 'Signing In' },
];

interface NetAuthStatusDialogProps {
  open: boolean;
  progress: AuthProgressState | null;
  onCancelToDemo: () => void;
}

export function NetAuthStatusDialog({
  open,
  progress,
  onCancelToDemo,
}: NetAuthStatusDialogProps) {
  const theme = useTheme();
  const brandIconUrl = useSyncExternalStore(subscribeBrandIcon, getBrandIconUrl);
  if (!progress) return null;

  const activeIdx = AUTH_STEPS.findIndex((s) => s.id === progress.phase);
  const title =
    progress.context === 'startup' ? 'Signing in to NET...' : 'Reconnecting to NET...';

  return (
    <Dialog
      open={open}
      maxWidth="xs"
      fullWidth
      disableEscapeKeyDown
      PaperProps={{
        sx: {
          borderRadius: 6,
          bgcolor: theme.m3.surfaceContainerLow,
          border: `1px solid ${theme.m3.outlineVariant}66`,
        },
      }}
    >
      <DialogContent sx={{ py: 3.2, px: 3 }}>
        <Stack spacing={2.2} alignItems="center" textAlign="center">
          <Box
            sx={{
              position: 'relative',
              width: 72,
              height: 72,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CircularProgress
              size={72}
              thickness={3.2}
              sx={{ position: 'absolute', color: theme.palette.primary.main }}
            />
            <Box
              component="img"
              src={brandIconUrl}
              alt="Maiterial Net"
              sx={{ width: 44, height: 44, objectFit: 'contain', borderRadius: '50%' }}
            />
          </Box>

          <Box>
            <Typography variant="h6" fontWeight={800}>
              {title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
              {progress.message}
            </Typography>
            {progress.serverName && (
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                Server: {progress.serverName}
              </Typography>
            )}
          </Box>

          <Stack direction="row" spacing={0.7} flexWrap="wrap" justifyContent="center" useFlexGap>
            {AUTH_STEPS.map((step, idx) => {
              const reached = idx <= activeIdx;
              return (
                <Chip
                  key={step.id}
                  size="small"
                  label={step.label}
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    bgcolor: reached ? theme.m3.primaryContainer : theme.m3.surfaceContainerHigh,
                    color: reached ? theme.m3.onPrimaryContainer : theme.palette.text.secondary,
                  }}
                />
              );
            })}
          </Stack>

          <Button
            variant="outlined"
            size="small"
            onClick={onCancelToDemo}
            sx={{ borderRadius: 999, px: 2.5, fontWeight: 700 }}
          >
            Cancel / Demo Mode
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
