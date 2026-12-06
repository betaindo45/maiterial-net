import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';

export const CAUTION_STORAGE_KEY = 'mdxm_hide_caution';

interface CautionDialogProps {
  open: boolean;
  onAcknowledge: (dontShowAgain: boolean) => void;
}

export function CautionDialog({ open, onAcknowledge }: CautionDialogProps) {
  const theme = useTheme();
  const [dontShowAgain, setDontShowAgain] = useState(false);

  return (
    <Dialog
      open={open}
      onClose={() => onAcknowledge(dontShowAgain)}
      maxWidth="sm"
      fullWidth
      aria-labelledby="caution-dialog-title"
    >
      <DialogTitle id="caution-dialog-title" sx={{ pb: 1 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 3,
              bgcolor: 'rgba(245, 158, 11, 0.16)',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <WarningAmberRoundedIcon />
          </Box>
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Unofficial Project Notice & Caution
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Not affiliated with or endorsed by SEGA / SEGA FAVE CORPORATION
            </Typography>
          </Box>
        </Stack>
      </DialogTitle>

      <DialogContent sx={{ pt: 1.5 }}>
        <Stack spacing={2}>
          <Alert severity="warning" sx={{ borderRadius: 3 }}>
            <strong>Account Risk Notice:</strong> Maiterial Net is an unofficial Material Design UI
            wrapper for <code>maimaidx-eng.com</code>. Accessing the official NET portal through
            unofficial third-party wrappers may violate SEGA&apos;s Terms of Service and carries a
            potential risk of account restriction or suspension. Use live mode at your own discretion.
          </Alert>

          <Box
            sx={{
              p: 2,
              borderRadius: 4,
              bgcolor: theme.m3.surfaceContainerLow,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
              <ShieldRoundedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle2" fontWeight={800}>
                Safe Browser-Wrapper Protections Enabled
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" component="ul" sx={{ pl: 2.2, m: 0 }}>
              <li>Requests are serialized and human-paced (no burst or background scraping).</li>
              <li>Pages load strictly on demand as you open tabs and are cached locally for 5 minutes.</li>
              <li>Credentials are kept only in local runtime memory and are never written to disk.</li>
              <li>You can explore everything safely in Demo Sandbox mode without signing in.</li>
            </Typography>
          </Box>

          <FormControlLabel
            control={
              <Checkbox
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2">
                Don&apos;t show this caution again on startup (you can re-enable it anytime in Options)
              </Typography>
            }
          />
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 1.8 }}>
        <Button
          variant="contained"
          onClick={() => onAcknowledge(dontShowAgain)}
          fullWidth
          sx={{ py: 1.1 }}
        >
          I Understand — Continue to Maiterial Net
        </Button>
      </DialogActions>
    </Dialog>
  );
}
