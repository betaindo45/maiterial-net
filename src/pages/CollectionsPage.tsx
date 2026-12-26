import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import type {
  CollectionItem,
  TitleRarity,
  TourMemberFormationData,
  TourMemberPreset,
} from '../types/maimai';
import { getTitleRarityColors } from '../utils/rating';
import { getUpstreamUrl } from '../router/maimaiRoutes';
import { ResilientAvatar, ResilientImage } from '../components/ResilientImage';

const PAGE_BATCH_SIZE = 48;

interface CollectionsPageProps {
  collections: CollectionItem[];
  tourMembers?: TourMemberFormationData;
  onEquip: (item: CollectionItem) => Promise<void>;
  onActivateTourPreset?: (preset: TourMemberPreset) => Promise<void>;
}

const CATEGORIES: Array<CollectionItem['category']> = [
  'Title',
  'Icon',
  'Nameplate',
  'Frame',
  'Partner',
  'Tour Member',
];

const TITLE_RARITIES: Array<'All' | TitleRarity> = [
  'All',
  'Rainbow',
  'Gold',
  'Silver',
  'Bronze',
  'Normal',
];

export function CollectionsPage({
  collections,
  tourMembers,
  onEquip,
  onActivateTourPreset,
}: CollectionsPageProps) {
  const theme = useTheme();
  const [category, setCategory] = useState<CollectionItem['category']>('Title');
  const [titleRarity, setTitleRarity] = useState<'All' | TitleRarity>('All');
  const [tourAreaFilter, setTourAreaFilter] = useState<'All' | 'Area' | 'Event Area'>('All');
  const [query, setQuery] = useState('');
  const [selectedPresetNum, setSelectedPresetNum] = useState<number>(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_BATCH_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const countByCategory = useMemo(() => {
    const map: Record<CollectionItem['category'], number> = {
      Title: 0,
      Icon: 0,
      Nameplate: 0,
      Frame: 0,
      Partner: 0,
      'Tour Member': 0,
    };
    for (const c of collections) {
      map[c.category] = (map[c.category] || 0) + 1;
    }
    return map;
  }, [collections]);

  const titleRarityCounts = useMemo(() => {
    const counts: Record<'All' | TitleRarity, number> = {
      All: 0,
      Rainbow: 0,
      Gold: 0,
      Silver: 0,
      Bronze: 0,
      Normal: 0,
    };
    for (const item of collections) {
      if (item.category !== 'Title') continue;
      counts.All += 1;
      counts[item.rarity] = (counts[item.rarity] || 0) + 1;
    }
    return counts;
  }, [collections]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return collections.filter((item) => {
      if (item.category !== category) return false;
      if (category === 'Title' && titleRarity !== 'All' && item.rarity !== titleRarity) {
        return false;
      }
      if (category === 'Tour Member' && tourAreaFilter !== 'All') {
        const group = item.areaGroup || 'Area';
        if (group !== tourAreaFilter) return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description} ${item.rarity} ${item.areaGroup || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [collections, category, titleRarity, tourAreaFilter, query]);

  const displayed = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const hasMore = visibleCount < filtered.length;

  useEffect(() => {
    setVisibleCount(PAGE_BATCH_SIZE);
  }, [category, titleRarity, tourAreaFilter, query]);

  useEffect(() => {
    if (!hasMore) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_BATCH_SIZE));
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, filtered.length, displayed.length]);

  const handleEquip = async (item: CollectionItem) => {
    setBusyId(item.id);
    try {
      await onEquip(item);
    } finally {
      setBusyId(null);
    }
  };

  const handleActivatePreset = async (preset: TourMemberPreset) => {
    if (!onActivateTourPreset) return;
    setBusyId(preset.id);
    try {
      await onActivateTourPreset(preset);
    } finally {
      setBusyId(null);
    }
  };

  const obtainedTourMembers = useMemo(
    () => collections.filter((c) => c.category === 'Tour Member'),
    [collections]
  );

  const currentFormation = useMemo(() => {
    if (tourMembers?.currentFormation && tourMembers.currentFormation.length > 0) {
      return tourMembers.currentFormation;
    }
    return obtainedTourMembers.filter((m) => m.equipped).slice(0, 5);
  }, [tourMembers, obtainedTourMembers]);

  const presets: TourMemberPreset[] = useMemo(() => {
    if (tourMembers?.presets && tourMembers.presets.length > 0) {
      return tourMembers.presets;
    }
    return [1, 2, 3].map((n) => ({
      id: `preset-${n}`,
      presetNumber: n,
      label: `Preset ${n}`,
      active: false,
      members: [],
    }));
  }, [tourMembers]);

  const previewPreset =
    presets.find((p) => p.presetNumber === selectedPresetNum) || presets[0] || null;

  return (
    <Stack spacing={3}>
      {/* Header + Subtabs Card */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5, md: 3 } }}>
          <Typography variant="h5" fontWeight={800}>
            Collections
          </Typography>

          {/* Category Subtabs (No 'All' tab) */}
          <Box sx={{ mt: 1.8, maxWidth: '100%' }}>
            <Tabs
              value={category}
              onChange={(_, v) => {
                setCategory(v as CollectionItem['category']);
                setQuery('');
              }}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{
                display: 'inline-flex',
                maxWidth: '100%',
                bgcolor: theme.m3.surfaceContainerLow,
                borderRadius: 999,
                p: 0.5,
                minHeight: 42,
                '& .MuiTabs-indicator': { display: 'none' },
                '& .MuiTab-root': {
                  borderRadius: 999,
                  minHeight: 36,
                  px: { xs: 1.4, sm: 2 },
                  '&.Mui-selected': {
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                  },
                },
              }}
            >
              {CATEGORIES.map((cat) => (
                <Tab
                  key={cat}
                  value={cat}
                  label={`${cat}${countByCategory[cat] > 0 ? ` (${countByCategory[cat]})` : ''}`}
                />
              ))}
            </Tabs>
          </Box>

          {/* Search + Title Rarity Filter */}
          <Stack spacing={1.4} sx={{ mt: 2 }}>
            <TextField
              size="small"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${category.toLowerCase()}s by name or description…`}
              sx={{
                maxWidth: { sm: 400 },
                '& .MuiOutlinedInput-root': {
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                },
              }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                  endAdornment: query ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setQuery('')} aria-label="Clear search">
                        <CloseRoundedIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                },
              }}
            />

            {category === 'Title' && (
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {TITLE_RARITIES.map((rar) => {
                  const active = titleRarity === rar;
                  const rarStyle = rar !== 'All' ? getTitleRarityColors(rar) : null;
                  return (
                    <Chip
                      key={rar}
                      size="small"
                      label={`${rar === 'All' ? 'All Rarities' : rar} (${titleRarityCounts[rar]})`}
                      onClick={() => setTitleRarity(rar)}
                      sx={{
                        borderRadius: 999,
                        fontWeight: 800,
                        border: active
                          ? `1.5px solid ${rarStyle ? rarStyle.border : theme.palette.primary.main}`
                          : `1px solid ${theme.m3.outlineVariant}66`,
                        background: active
                          ? rarStyle
                            ? rarStyle.bg
                            : theme.m3.primaryContainer
                          : theme.m3.surfaceContainerLowest,
                        color: active
                          ? rarStyle
                            ? theme.m3.onSurface
                            : theme.m3.onPrimaryContainer
                          : theme.m3.onSurfaceVariant,
                      }}
                    />
                  );
                })}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Dedicated Tour Members View: Current Formation -> 3 Presets -> All Obtained */}
      {category === 'Tour Member' ? (
        <Stack spacing={3}>
          {/* 1. Current Active Formation (5 slots) */}
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 2.6 } }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.8 }}>
                <GroupsRoundedIcon color="primary" />
                <Box>
                  <Typography variant="h6" fontWeight={800}>
                    Current Formation
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Your active 5-member party used in Chiho &amp; Event areas
                  </Typography>
                </Box>
              </Stack>

              <Grid container spacing={1.5}>
                {Array.from({ length: 5 }).map((_, slotIdx) => {
                  const member = currentFormation[slotIdx];
                  return (
                    <Grid key={`cur-slot-${slotIdx}`} size={{ xs: 6, sm: 4, md: 2.4 }}>
                      <Box
                        sx={{
                          p: 1.5,
                          height: '100%',
                          borderRadius: 4,
                          bgcolor: theme.m3.surfaceContainerLowest,
                          border: member
                            ? `1.5px solid ${theme.palette.primary.main}66`
                            : `1px dashed ${theme.m3.outlineVariant}`,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          textAlign: 'center',
                          gap: 0.8,
                        }}
                      >
                        <Chip
                          size="small"
                          label={slotIdx === 0 ? 'LEADER' : `SLOT ${slotIdx + 1}`}
                          sx={{
                            height: 18,
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            bgcolor:
                              slotIdx === 0
                                ? theme.m3.primaryContainer
                                : theme.m3.surfaceContainerHigh,
                            color:
                              slotIdx === 0
                                ? theme.m3.onPrimaryContainer
                                : theme.m3.onSurfaceVariant,
                          }}
                        />
                        {member ? (
                          <>
                            <ResilientAvatar
                              src={member.imageUrl}
                              alt={member.name}
                              fallbackText={member.name.slice(0, 2)}
                              sx={{
                                width: 64,
                                height: 64,
                                borderRadius: 3.5,
                                bgcolor: theme.m3.secondaryContainer,
                                color: theme.m3.onSecondaryContainer,
                                fontWeight: 800,
                              }}
                            />
                            <Typography variant="caption" fontWeight={800} noWrap sx={{ width: '100%' }}>
                              {member.name}
                            </Typography>
                            <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="center">
                              {member.level !== undefined && (
                                <Typography variant="caption" className="mono-num" fontWeight={700} color="primary.main">
                                  Lv.{member.level}
                                </Typography>
                              )}
                              {member.awakening ? (
                                <Stack direction="row" spacing={0.2} alignItems="center">
                                  <StarRoundedIcon sx={{ fontSize: 13, color: '#f59e0b' }} />
                                  <Typography variant="caption" className="mono-num" fontWeight={700}>
                                    {member.awakening}
                                  </Typography>
                                </Stack>
                              ) : null}
                            </Stack>
                          </>
                        ) : (
                          <Typography variant="caption" color="text.secondary" sx={{ my: 'auto', py: 2 }}>
                            Empty Slot
                          </Typography>
                        )}
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            </CardContent>
          </Card>

          {/* 2. 3 Formation Presets */}
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 2.6 } }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
                sx={{ mb: 2 }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <AutoAwesomeRoundedIcon color="primary" />
                  <Box>
                    <Typography variant="h6" fontWeight={800}>
                      Formation Presets (1 – 3)
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Select a preset to inspect its members or activate it as your active formation
                    </Typography>
                  </Box>
                </Stack>

                <Stack direction="row" spacing={0.8}>
                  {presets.map((p) => {
                    const selected = previewPreset?.presetNumber === p.presetNumber;
                    return (
                      <Chip
                        key={p.id}
                        label={p.active ? `${p.label} • Active` : p.label}
                        onClick={() => setSelectedPresetNum(p.presetNumber)}
                        sx={{
                          borderRadius: 999,
                          fontWeight: 800,
                          bgcolor: selected
                            ? theme.m3.primaryContainer
                            : theme.m3.surfaceContainerHigh,
                          color: selected
                            ? theme.m3.onPrimaryContainer
                            : theme.m3.onSurfaceVariant,
                        }}
                      />
                    );
                  })}
                </Stack>
              </Stack>

              {previewPreset && (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 4,
                    bgcolor: theme.m3.surfaceContainerLowest,
                    border: `1px solid ${theme.m3.outlineVariant}55`,
                  }}
                >
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={1.2}
                    sx={{ mb: 1.5 }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="subtitle2" fontWeight={800}>
                        {previewPreset.label}
                      </Typography>
                      {previewPreset.active && (
                        <Chip
                          size="small"
                          icon={<CheckCircleRoundedIcon fontSize="small" />}
                          label="Active"
                          color="primary"
                          sx={{ height: 22, fontWeight: 800 }}
                        />
                      )}
                    </Stack>

                    {onActivateTourPreset && (
                      <Button
                        size="small"
                        variant={previewPreset.active ? 'outlined' : 'contained'}
                        disabled={previewPreset.active || busyId === previewPreset.id}
                        onClick={() => handleActivatePreset(previewPreset)}
                      >
                        {previewPreset.active
                          ? 'Active Formation'
                          : busyId === previewPreset.id
                            ? 'Switching…'
                            : `Use ${previewPreset.label}`}
                      </Button>
                    )}
                  </Stack>

                  {previewPreset.members.length === 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      No members saved in {previewPreset.label} yet — configure formations on the official NET Tour Member page or equip members below.
                    </Typography>
                  ) : (
                    <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap>
                      {previewPreset.members.slice(0, 5).map((m, idx) => (
                        <Box
                          key={`${previewPreset.id}-${m.id}-${idx}`}
                          sx={{
                            px: 1.2,
                            py: 0.9,
                            borderRadius: 3,
                            bgcolor: theme.m3.surfaceContainerLow,
                            border: `1px solid ${theme.m3.outlineVariant}55`,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            minWidth: 140,
                          }}
                        >
                          <ResilientAvatar
                            src={m.imageUrl}
                            alt={m.name}
                            fallbackText={m.name.slice(0, 2)}
                            sx={{
                              width: 34,
                              height: 34,
                              borderRadius: 2,
                              bgcolor: theme.m3.secondaryContainer,
                              color: theme.m3.onSecondaryContainer,
                              fontSize: '0.78rem',
                              fontWeight: 800,
                            }}
                          />
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="caption" fontWeight={800} display="block" noWrap sx={{ maxWidth: 120 }}>
                              {m.name}
                            </Typography>
                            <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                              {m.level !== undefined ? `Lv.${m.level}` : `Slot ${idx + 1}`}
                            </Typography>
                          </Box>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Box>
              )}
            </CardContent>
          </Card>

          {/* 3. All Obtained Tour Members */}
          <Box>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.2}
              sx={{ mb: 1.5 }}
            >
              <Typography variant="h6" fontWeight={800}>
                All Obtained Tour Members ({filtered.length})
              </Typography>
              <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
                {(['All', 'Area', 'Event Area'] as const).map((tab) => {
                  const count =
                    tab === 'All'
                      ? obtainedTourMembers.length
                      : obtainedTourMembers.filter((m) => (m.areaGroup || 'Area') === tab).length;
                  const selected = tourAreaFilter === tab;
                  return (
                    <Chip
                      key={tab}
                      size="small"
                      label={`${tab} (${count})`}
                      onClick={() => setTourAreaFilter(tab)}
                      sx={{
                        borderRadius: 999,
                        fontWeight: 700,
                        bgcolor: selected ? theme.m3.primaryContainer : theme.m3.surfaceContainerHigh,
                        color: selected ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
                      }}
                    />
                  );
                })}
              </Stack>
            </Stack>
            {filtered.length === 0 ? (
              <Alert severity="info" sx={{ borderRadius: 4 }}>
                No obtained Tour Members match your search.
              </Alert>
            ) : (
              <Grid container spacing={2}>
                {displayed.map((item) => {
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
                        <CardContent sx={{ p: 2.2, flex: 1, display: 'flex', flexDirection: 'column' }}>
                          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.4 }}>
                            <ResilientAvatar
                              src={item.imageUrl}
                              alt={item.name}
                              fallbackText={item.name.slice(0, 2)}
                              sx={{
                                width: 58,
                                height: 58,
                                borderRadius: 3.5,
                                bgcolor: theme.m3.secondaryContainer,
                                color: theme.m3.onSecondaryContainer,
                                fontWeight: 800,
                              }}
                            />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
                                {item.equipped && (
                                  <Chip
                                    size="small"
                                    icon={<CheckCircleRoundedIcon fontSize="small" />}
                                    label="In Formation"
                                    color="primary"
                                    sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }}
                                  />
                                )}
                                <Chip
                                  size="small"
                                  label={item.areaGroup || 'Area'}
                                  sx={{
                                    height: 20,
                                    fontSize: '0.66rem',
                                    fontWeight: 800,
                                    bgcolor:
                                      item.areaGroup === 'Event Area'
                                        ? 'rgba(236, 72, 153, 0.16)'
                                        : theme.m3.secondaryContainer,
                                    color:
                                      item.areaGroup === 'Event Area'
                                        ? '#ec4899'
                                        : theme.m3.onSecondaryContainer,
                                  }}
                                />
                              </Stack>
                              <Typography variant="subtitle1" fontWeight={800} noWrap sx={{ mt: 0.4 }}>
                                {item.name}
                              </Typography>
                              <Typography variant="caption" className="mono-num" color="text.secondary">
                                {item.level !== undefined
                                  ? `Lv.${item.level}${item.awakening ? ` • ★${item.awakening}` : ''}`
                                  : item.description}
                              </Typography>
                            </Box>
                          </Stack>

                          <Box sx={{ mt: 'auto', pt: 1.2, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}>
                            <Button
                              size="small"
                              variant={item.equipped ? 'outlined' : 'contained'}
                              disabled={item.equipped || !item.unlocked || busyId === item.id}
                              onClick={() => handleEquip(item)}
                              fullWidth
                            >
                              {item.equipped
                                ? 'In Current Formation'
                                : !item.unlocked
                                  ? 'Locked'
                                  : busyId === item.id
                                    ? 'Assigning…'
                                    : 'Set to Formation'}
                            </Button>
                          </Box>
                        </CardContent>
                      </Card>
                    </Grid>
                  );
                })}
              </Grid>
            )}
            {hasMore && (
              <Box ref={loadMoreRef} sx={{ display: 'flex', justifyContent: 'center', pt: 2.5 }}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() =>
                    setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_BATCH_SIZE))
                  }
                >
                  Load more ({filtered.length - displayed.length} remaining)
                </Button>
              </Box>
            )}
          </Box>
        </Stack>
      ) : filtered.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 4 }}>
          No {category.toLowerCase()} items match your current filter.
        </Alert>
      ) : (
        <>
          <Grid container spacing={2}>
            {displayed.map((item) => {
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
                        <ResilientImage
                          src={item.imageUrl}
                          alt={item.name}
                          sx={{
                            width: item.category === 'Frame' || item.category === 'Nameplate' ? '100%' : 'auto',
                            maxWidth: '100%',
                            height: 'auto',
                            maxHeight: item.category === 'Frame' ? 168 : item.category === 'Nameplate' ? 96 : 104,
                            objectFit: 'contain',
                            borderRadius: 1.5,
                            display: 'block',
                          }}
                          fallback={
                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                              {item.name.slice(0, 2)}
                            </Typography>
                          }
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
        {hasMore && (
          <Box ref={loadMoreRef} sx={{ display: 'flex', justifyContent: 'center', pt: 1 }}>
            <Button
              size="small"
              variant="outlined"
              onClick={() =>
                setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_BATCH_SIZE))
              }
            >
              Load more ({filtered.length - displayed.length} remaining)
            </Button>
          </Box>
        )}
        </>
      )}

      {/* Official NET Portal Direct Links */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: 2.5 }}>
          <Typography variant="subtitle1" fontWeight={800} gutterBottom>
            Quick Official NET Portal Pages
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Jump directly to official SEGA settings or legal pages when needed.
          </Typography>
          <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap>
            {[
              { label: 'Official NET Home', href: getUpstreamUrl('/maimai-mobile/home/') },
              { label: 'Game Options', href: getUpstreamUrl('/maimai-mobile/home/userOption/') },
              { label: 'Aime Service Portal', href: 'https://my-aime.net/en/' },
              { label: 'Terms of Service', href: getUpstreamUrl('/maimai-mobile/termsOfService/') },
              { label: 'Site Policy', href: getUpstreamUrl('/maimai-mobile/sitePolicy/') },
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
