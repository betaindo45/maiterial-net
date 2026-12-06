import { useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  Snackbar,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { FriendItem, PlayerProfile } from '../types/maimai';
import { RatingPlate } from '../components/RatingBadge';
import { getTitleRarityColors } from '../utils/rating';

interface FriendsPageProps {
  profile: PlayerProfile;
  friends: FriendItem[];
}

export function FriendsPage({ profile, friends }: FriendsPageProps) {
  const theme = useTheme();
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [copied, setCopied] = useState(false);

  const visibleFriends = onlyFavorites ? friends.filter((f) => f.isFavorite) : friends;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(profile.friendCode).catch(() => {});
    setCopied(true);
  };

  return (
    <Stack spacing={3}>
      {/* Friend Code Card */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: 2.8 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Friends & Rival Comparison
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Compare DX Rating deltas and head-to-head VS records across your maimai circle
              </Typography>
            </Box>

            <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
              <Box
                sx={{
                  px: 2,
                  py: 0.9,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                  border: `1px solid ${theme.m3.outlineVariant}`,
                }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ mr: 1 }}>
                  MY FRIEND CODE
                </Typography>
                <Typography component="span" className="mono-num" fontWeight={800}>
                  {profile.friendCode}
                </Typography>
              </Box>
              <Button
                variant="contained"
                size="small"
                startIcon={<ContentCopyRoundedIcon />}
                onClick={handleCopyCode}
              >
                Copy Code
              </Button>
              <Button
                variant="outlined"
                size="small"
                endIcon={<OpenInNewRoundedIcon />}
                href="https://maimaidx-eng.com/maimai-mobile/friend/search/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Add on NET
              </Button>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            <Chip
              label={`All Friends (${friends.length})`}
              onClick={() => setOnlyFavorites(false)}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: !onlyFavorites ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: !onlyFavorites ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
            <Chip
              icon={<StarRoundedIcon fontSize="small" sx={{ color: '#f59e0b !important' }} />}
              label={`Favorites (${friends.filter((f) => f.isFavorite).length})`}
              onClick={() => setOnlyFavorites(true)}
              sx={{
                borderRadius: 999,
                fontWeight: 700,
                bgcolor: onlyFavorites ? theme.m3.primaryContainer : theme.m3.surfaceContainerLowest,
                color: onlyFavorites ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              }}
            />
          </Stack>
        </CardContent>
      </Card>

      {/* Friends Grid */}
      <Grid container spacing={2}>
        {visibleFriends.map((friend) => {
          const delta = friend.rating - profile.rating;
          const titleStyle = getTitleRarityColors(friend.titleRarity);
          const totalVs = (friend.vsWins || 0) + (friend.vsLosses || 0);
          const winPct = totalVs > 0 ? ((friend.vsWins || 0) / totalVs) * 100 : 50;

          return (
            <Grid key={friend.id} size={{ xs: 12, md: 6 }}>
              <Card>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Avatar
                      src={friend.iconUrl}
                      alt={friend.name}
                      sx={{
                        width: 56,
                        height: 56,
                        borderRadius: 4,
                        bgcolor: theme.m3.secondaryContainer,
                        color: theme.m3.onSecondaryContainer,
                        fontWeight: 800,
                      }}
                    >
                      {friend.name.slice(0, 2)}
                    </Avatar>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <Typography variant="subtitle1" fontWeight={800} noWrap>
                          {friend.name}
                        </Typography>
                        {friend.isFavorite && (
                          <StarRoundedIcon sx={{ fontSize: 18, color: '#f59e0b' }} />
                        )}
                      </Stack>
                      <Box
                        sx={{
                          display: 'inline-flex',
                          px: 1,
                          py: 0.15,
                          mt: 0.4,
                          borderRadius: 999,
                          background: titleStyle.bg,
                          border: `1px solid ${titleStyle.border}`,
                        }}
                      >
                        <Typography variant="caption" fontWeight={700} noWrap>
                          {friend.title}
                        </Typography>
                      </Box>
                    </Box>

                    <Stack alignItems="flex-end" spacing={0.6}>
                      <RatingPlate rating={friend.rating} size="small" />
                      <Chip
                        size="small"
                        className="mono-num"
                        label={delta >= 0 ? `+${delta} vs you` : `${delta} vs you`}
                        sx={{
                          height: 20,
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          bgcolor:
                            delta >= 0
                              ? 'rgba(244, 63, 94, 0.14)'
                              : 'rgba(22, 163, 74, 0.14)',
                          color: delta >= 0 ? '#f43f5e' : 'success.main',
                        }}
                      />
                    </Stack>
                  </Stack>

                  {totalVs > 0 && (
                    <Box sx={{ mt: 2 }}>
                      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.4 }}>
                        <Typography variant="caption" fontWeight={700} color="success.main">
                          YOU WIN {friend.vsWins}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {friend.courseRank} • {friend.lastLogin}
                        </Typography>
                        <Typography variant="caption" fontWeight={700} sx={{ color: '#f43f5e' }}>
                          {friend.vsLosses} LOSS
                        </Typography>
                      </Stack>
                      <Box
                        sx={{
                          height: 6,
                          borderRadius: 999,
                          overflow: 'hidden',
                          display: 'flex',
                          bgcolor: theme.m3.surfaceContainerHighest,
                        }}
                      >
                        <Box sx={{ width: `${winPct}%`, bgcolor: '#16a34a' }} />
                        <Box sx={{ flex: 1, bgcolor: '#f43f5e' }} />
                      </Box>
                    </Box>
                  )}
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Snackbar
        open={copied}
        autoHideDuration={2400}
        onClose={() => setCopied(false)}
        message="Friend code copied to clipboard!"
      />
    </Stack>
  );
}
