import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { ShopData, ShopItem } from '../types/maimai';
import { getTitleRarityColors } from '../utils/rating';
import { getUpstreamUrl } from '../router/maimaiRoutes';

interface ShopPageProps {
  shop: ShopData;
  onExchange: (item: ShopItem) => Promise<void>;
}

const SHOP_CATEGORIES: Array<'All' | ShopItem['category']> = [
  'All',
  'Ticket',
  'Tour Member',
  'Nameplate',
  'Frame',
  'Present',
  'Partner',
  'Title',
];

export function ShopPage({ shop, onExchange }: ShopPageProps) {
  const theme = useTheme();
  const [category, setCategory] = useState<'All' | ShopItem['category']>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingItem, setPendingItem] = useState<ShopItem | null>(null);

  const visibleItems =
    category === 'All' ? shop.items : shop.items.filter((i) => i.category === category);

  const handleConfirmBuy = async () => {
    if (!pendingItem) return;
    const item = pendingItem;
    setPendingItem(null);
    setBusyId(item.id);
    try {
      await onExchange(item);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack spacing={3}>
      {/* Hero Wallet Card */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5, md: 3 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                maiMile Shop &amp; Exchange
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Redeem maiMile earned from weekly missions and arcade plays for Boost Tickets, Tour Members, Nameplates, and Frames
              </Typography>
            </Box>

            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <Box
                sx={{
                  px: 2.2,
                  py: 1,
                  borderRadius: 999,
                  bgcolor: theme.m3.primaryContainer,
                  color: theme.m3.onPrimaryContainer,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <StorefrontRoundedIcon fontSize="small" />
                <Typography variant="caption" fontWeight={800}>
                  BALANCE
                </Typography>
                <Typography variant="h6" className="mono-num" fontWeight={800}>
                  {shop.maiMiles.toLocaleString()}
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  maiMile
                </Typography>
              </Box>

              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRoundedIcon fontSize="small" />}
                href={getUpstreamUrl(shop.upstreamRoute)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {shop.upstreamRoute}
              </Button>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap sx={{ mt: 2.2 }}>
            {SHOP_CATEGORIES.map((cat) => (
              <Chip
                key={cat}
                label={cat}
                onClick={() => setCategory(cat)}
                sx={{
                  borderRadius: 999,
                  fontWeight: 700,
                  bgcolor:
                    category === cat
                      ? theme.m3.secondaryContainer
                      : theme.m3.surfaceContainerLow,
                  color:
                    category === cat
                      ? theme.m3.onSecondaryContainer
                      : theme.m3.onSurfaceVariant,
                }}
              />
            ))}
          </Stack>
        </CardContent>
      </Card>

      {/* Shop Grid — wide 2-column layout for Nameplates & Frames so full banner art renders cleanly */}
      <Grid container spacing={2}>
        {visibleItems.map((item) => {
          const rarityStyle = getTitleRarityColors(item.rarity);
          const canAfford = shop.maiMiles >= item.costMiles;
          const isWideBanner = item.category === 'Nameplate' || item.category === 'Frame';

          return (
            <Grid
              key={item.id}
              size={{
                xs: 12,
                sm: isWideBanner ? 12 : 6,
                lg: isWideBanner ? 6 : 4,
              }}
            >
              <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <CardContent sx={{ p: 2.5, flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.4 }}>
                    <Chip
                      size="small"
                      label={item.category}
                      sx={{ bgcolor: theme.m3.surfaceContainerHigh, fontWeight: 700 }}
                    />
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
                  </Stack>

                  {/* Artwork preview tailored to Nameplate (wide horizontal strip), Frame (wide banner), or Square Item */}
                  {item.imageUrl && (
                    <Box
                      sx={{
                        width: '100%',
                        borderRadius: 3.5,
                        mb: 1.6,
                        overflow: 'hidden',
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: `1px solid ${theme.m3.outlineVariant}55`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: item.category === 'Nameplate' ? 1.2 : item.category === 'Frame' ? 0.6 : 1.2,
                      }}
                    >
                      <Box
                        component="img"
                        src={item.imageUrl}
                        alt={item.name}
                        sx={{
                          width: isWideBanner ? '100%' : 'auto',
                          maxWidth: '100%',
                          height:
                            item.category === 'Nameplate'
                              ? 'auto'
                              : item.category === 'Frame'
                                ? 148
                                : 96,
                          maxHeight: item.category === 'Nameplate' ? 88 : 160,
                          objectFit: item.category === 'Frame' ? 'cover' : 'contain',
                          borderRadius: 2,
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

                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ pt: 1.5, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}
                  >
                    <Box>
                      <Typography variant="subtitle1" className="mono-num" fontWeight={800} color="primary.main">
                        {item.costMiles > 0 ? `${item.costMiles.toLocaleString()} maiMile` : '—'}
                      </Typography>
                      {item.stockLabel && (
                        <Typography variant="caption" color="text.secondary">
                          {item.stockLabel}
                        </Typography>
                      )}
                    </Box>

                    {item.owned || item.canExchange === false ? (
                      <Chip
                        icon={<CheckCircleRoundedIcon fontSize="small" />}
                        label={item.owned ? 'Exchanged' : 'Unavailable'}
                        color={item.owned ? 'success' : 'default'}
                        sx={{ fontWeight: 800 }}
                      />
                    ) : (
                      <Button
                        size="small"
                        variant="contained"
                        disabled={!canAfford || busyId === item.id}
                        onClick={() => setPendingItem(item)}
                      >
                        {busyId === item.id ? 'Exchanging…' : canAfford ? 'Exchange' : 'Low Miles'}
                      </Button>
                    )}
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Dialog
        open={Boolean(pendingItem)}
        onClose={() => setPendingItem(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>Confirm maiMile Exchange</DialogTitle>
        <DialogContent>
          {pendingItem && (
            <Stack spacing={1.8}>
              <Alert severity="warning" sx={{ borderRadius: 3 }}>
                maiMile exchanges on the official NET portal are permanent and cannot be refunded.
              </Alert>
              <Box
                sx={{
                  p: 1.8,
                  borderRadius: 3,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${theme.m3.outlineVariant}66`,
                }}
              >
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {pendingItem.category} • {pendingItem.rarity}
                </Typography>
                <Typography variant="subtitle1" fontWeight={800}>
                  {pendingItem.name}
                </Typography>
                <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.2 }}>
                  <Typography variant="body2" color="text.secondary">
                    Cost
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={800} color="primary.main">
                    {pendingItem.costMiles.toLocaleString()} maiMile
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.4 }}>
                  <Typography variant="body2" color="text.secondary">
                    Balance After
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={700}>
                    {Math.max(0, shop.maiMiles - pendingItem.costMiles).toLocaleString()} maiMile
                  </Typography>
                </Stack>
              </Box>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.2 }}>
          <Button onClick={() => setPendingItem(null)} color="inherit">
            Cancel
          </Button>
          <Button variant="contained" onClick={handleConfirmBuy}>
            Confirm Exchange
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
