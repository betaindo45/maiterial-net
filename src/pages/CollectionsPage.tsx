import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { CollectionItem } from '../types/maimai';
import { getTitleRarityColors } from '../utils/rating';

interface CollectionsPageProps {
  collections: CollectionItem[];
  onEquip: (item: CollectionItem) => Promise<void>;
}

const CATEGORIES: Array<'All' | CollectionItem['category']> = [
  'All',
  'Title',
  'Icon',
  'Nameplate',
  'Frame',
  'Partner',
  'Tour Member',
];

export function CollectionsPage({ collections, onEquip }: CollectionsPageProps) {
  const theme = useTheme();
  const [category, setCategory] = useState<'All' | CollectionItem['category']>('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered =
    category === 'All'
      ? collections
      : collections.filter((item) => item.category === category);

  const handleEquip = async (item: CollectionItem) => {
    setBusyId(item.id);
    try {
      await onEquip(item);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Collections & Equip
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Browse and equip unlocked Titles, Icons, Nameplates, Frames, and Partners synced with <code>/maimai-mobile/collection/</code>
              </Typography>
            </Box>
            <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
              {CATEGORIES.map((cat) => (
                <Chip
                  key={cat}
                  label={cat}
                  onClick={() => setCategory(cat)}
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
                    bgcolor:
                      category === cat
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainerHigh,
                    color:
                      category === cat
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurfaceVariant,
                  }}
                />
              ))}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        {filtered.map((item) => {
          const rarityStyle = getTitleRarityColors(item.rarity);
          return (
            <Grid key={item.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card
                sx={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  border: item.equipped
                    ? `2px solid ${theme.palette.primary.main}`
                    : `1px solid ${theme.m3.outlineVariant}55`,
                }}
              >
                <CardContent sx={{ p: 2.3, flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                    <Chip
                      size="small"
                      label={item.category}
                      sx={{
                        bgcolor: theme.m3.surfaceContainerHigh,
                        fontWeight: 700,
                      }}
                    />
                    <Stack direction="row" spacing={0.8} alignItems="center">
                      <Box
                        sx={{
                          px: 1.1,
                          py: 0.2,
                          borderRadius: 999,
                          background: rarityStyle.bg,
                          border: `1px solid ${rarityStyle.border}`,
                          fontSize: '0.7rem',
                          fontWeight: 800,
                        }}
                      >
                        {item.rarity}
                      </Box>
                      {item.equipped && (
                        <Chip
                          size="small"
                          icon={<CheckCircleRoundedIcon fontSize="small" />}
                          label="Equipped"
                          color="primary"
                          sx={{ height: 22, fontWeight: 700 }}
                        />
                      )}
                    </Stack>
                  </Stack>

                  {item.imageUrl && (
                    <Box
                      sx={{
                        width: '100%',
                        minHeight: item.category === 'Frame' ? 120 : item.category === 'Nameplate' ? 68 : 92,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 3,
                        mb: 1.2,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        p: 1,
                        overflow: 'hidden',
                      }}
                    >
                      <Box
                        component="img"
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        sx={{
                          width: item.category === 'Frame' || item.category === 'Nameplate' ? '100%' : 'auto',
                          maxWidth: '100%',
                          height: 'auto',
                          maxHeight: item.category === 'Frame' ? 168 : item.category === 'Nameplate' ? 96 : 104,
                          objectFit: 'contain',
                          borderRadius: 1.5,
                          display: 'block',
                        }}
                      />
                    </Box>
                  )}

                  <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 0.6 }}>
                    {item.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2, flex: 1 }}>
                    {item.description}
                  </Typography>

                  <Box sx={{ pt: 1.2, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}>
                    <Button
                      size="small"
                      variant={item.equipped ? 'outlined' : 'contained'}
                      disabled={item.equipped || !item.unlocked || busyId === item.id}
                      onClick={() => handleEquip(item)}
                      fullWidth
                    >
                      {item.equipped
                        ? 'Currently Equipped'
                        : !item.unlocked
                          ? 'Locked'
                          : busyId === item.id
                            ? 'Equipping…'
                            : `Equip ${item.category}`}
                    </Button>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      {/* Official NET Portal Direct Links */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: 2.5 }}>
          <Typography variant="subtitle1" fontWeight={800} gutterBottom>
            Quick Official NET Portal Pages
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Jump directly to official SEGA settings or legal pages on maimaidx-eng.com when needed.
          </Typography>
          <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap>
            {[
              { label: 'Official NET Home', href: 'https://maimaidx-eng.com/maimai-mobile/home/' },
              { label: 'Game Options', href: 'https://maimaidx-eng.com/maimai-mobile/home/userOption/' },
              { label: 'Aime Service Portal', href: 'https://my-aime.net/en/' },
              { label: 'Terms of Service', href: 'https://maimaidx-eng.com/maimai-mobile/termsOfService/' },
              { label: 'Site Policy', href: 'https://maimaidx-eng.com/maimai-mobile/sitePolicy/' },
            ].map((link) => (
              <Button
                key={link.label}
                variant="outlined"
                size="small"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.label}
              </Button>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
