import {
  Box,
  Drawer,
  IconButton,
  Stack,
  Switch,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import MotionPhotosAutoRoundedIcon from '@mui/icons-material/MotionPhotosAutoRounded';
import { M3_SEEDS, type M3SeedId } from '../theme/m3Theme';

interface ThemeDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: 'light' | 'dark';
  onToggleMode: () => void;
  seedId: M3SeedId;
  onChangeSeed: (seed: M3SeedId) => void;
  startupAnimationEnabled: boolean;
  onToggleStartupAnimation: (enabled: boolean) => void;
}

export function ThemeDrawer({
  open,
  onClose,
  mode,
  onToggleMode,
  seedId,
  onChangeSeed,
  startupAnimationEnabled,
  onToggleStartupAnimation,
}: ThemeDrawerProps) {
  const theme = useTheme();

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 340 },
          bgcolor: theme.m3.surfaceContainerLow,
          borderTopLeftRadius: { xs: 0, sm: '28px' },
          borderBottomLeftRadius: { xs: 0, sm: '28px' },
          px: { xs: 2, sm: 3 },
          pt: { xs: 'calc(env(safe-area-inset-top, 0px) + 16px)', sm: 3 },
          pb: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 20px)', sm: 3 },
        },
      }}
    >
      <Stack spacing={3}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Material You Theme
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Dynamic M3 tonal palettes & surface elevation
            </Typography>
          </Box>
          <IconButton onClick={onClose} aria-label="Close theme customizer">
            <CloseRoundedIcon />
          </IconButton>
        </Stack>

        {/* Light / Dark */}
        <Box
          sx={{
            p: 2,
            borderRadius: 4,
            bgcolor: theme.m3.surfaceContainerHigh,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            {mode === 'dark' ? <DarkModeRoundedIcon /> : <LightModeRoundedIcon />}
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                {mode === 'dark' ? 'Dark Surface' : 'Light Surface'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Adaptive high-contrast M3 tokens
              </Typography>
            </Box>
          </Stack>
          <Switch checked={mode === 'dark'} onChange={onToggleMode} />
        </Box>

        {/* Startup Animation Toggle */}
        <Box
          sx={{
            p: 2,
            borderRadius: 4,
            bgcolor: theme.m3.surfaceContainerHigh,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            <MotionPhotosAutoRoundedIcon />
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                Startup Animation
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Arcade ring intro on app launch
              </Typography>
            </Box>
          </Stack>
          <Switch
            checked={startupAnimationEnabled}
            onChange={(_, checked) => onToggleStartupAnimation(checked)}
            inputProps={{ 'aria-label': 'Toggle startup animation' }}
          />
        </Box>

        {/* Color Seeds */}
        <Box>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.2 }}>
            Dynamic Color Seed
          </Typography>
          <Stack spacing={1.2}>
            {(Object.keys(M3_SEEDS) as M3SeedId[]).map((id) => {
              const seed = M3_SEEDS[id];
              const selected = id === seedId;
              return (
                <Box
                  key={id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onChangeSeed(id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onChangeSeed(id);
                  }}
                  sx={{
                    p: 1.5,
                    borderRadius: 4,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    bgcolor: selected ? theme.m3.primaryContainer : theme.m3.surfaceContainer,
                    color: selected ? theme.m3.onPrimaryContainer : theme.m3.onSurface,
                    border: selected
                      ? `2px solid ${theme.palette.primary.main}`
                      : `1px solid ${theme.m3.outlineVariant}55`,
                    transition: 'all 150ms ease',
                  }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Box
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        bgcolor: seed.swatch,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.25)',
                      }}
                    >
                      {selected && <CheckRoundedIcon fontSize="small" />}
                    </Box>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.2 }}>
                        {seed.label}
                      </Typography>
                      <Typography variant="caption" sx={{ opacity: 0.8 }}>
                        {seed.subtitle}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Box>
      </Stack>
    </Drawer>
  );
}
