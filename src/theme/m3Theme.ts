import { createTheme, type Theme } from '@mui/material/styles';

export type M3SeedId = 'sky' | 'master' | 'coral' | 'emerald' | 'amber';

export interface M3SurfaceTokens {
  surface: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
}

declare module '@mui/material/styles' {
  interface Theme {
    m3: M3SurfaceTokens;
  }
  interface ThemeOptions {
    m3?: M3SurfaceTokens;
  }
}

export interface SeedPaletteMeta {
  id: M3SeedId;
  label: string;
  subtitle: string;
  swatch: string;
  light: {
    primary: string;
    onPrimary: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondary: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    tertiary: string;
    tertiaryContainer: string;
    onTertiaryContainer: string;
    surfaceTint: string;
  };
  dark: {
    primary: string;
    onPrimary: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondary: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    tertiary: string;
    tertiaryContainer: string;
    onTertiaryContainer: string;
    surfaceTint: string;
  };
}

export const M3_SEEDS: Record<M3SeedId, SeedPaletteMeta> = {
  sky: {
    id: 'sky',
    label: 'Prism Sky',
    subtitle: 'Maiterial Net signature cyan-blue',
    swatch: '#00639B',
    light: {
      primary: '#00639B',
      onPrimary: '#FFFFFF',
      primaryContainer: '#CFE5FF',
      onPrimaryContainer: '#001D33',
      secondary: '#51606F',
      secondaryContainer: '#D5E4F7',
      onSecondaryContainer: '#0E1D2A',
      tertiary: '#68587A',
      tertiaryContainer: '#EFDBFF',
      onTertiaryContainer: '#231533',
      surfaceTint: '#F4F8FD',
    },
    dark: {
      primary: '#97CBFF',
      onPrimary: '#003353',
      primaryContainer: '#004A76',
      onPrimaryContainer: '#CFE5FF',
      secondary: '#B9C8DA',
      secondaryContainer: '#3A4857',
      onSecondaryContainer: '#D5E4F7',
      tertiary: '#D3BFE6',
      tertiaryContainer: '#504061',
      onTertiaryContainer: '#EFDBFF',
      surfaceTint: '#0F1419',
    },
  },
  master: {
    id: 'master',
    label: 'Master Violet',
    subtitle: 'Inspired by Master & Re:MASTER charts',
    swatch: '#6F43C0',
    light: {
      primary: '#6F43C0',
      onPrimary: '#FFFFFF',
      primaryContainer: '#EADDFF',
      onPrimaryContainer: '#25005A',
      secondary: '#625B71',
      secondaryContainer: '#E8DEF8',
      onSecondaryContainer: '#1E192B',
      tertiary: '#7E5260',
      tertiaryContainer: '#FFD9E3',
      onTertiaryContainer: '#31101D',
      surfaceTint: '#F9F6FF',
    },
    dark: {
      primary: '#D2BCFF',
      onPrimary: '#3E058F',
      primaryContainer: '#5629A6',
      onPrimaryContainer: '#EADDFF',
      secondary: '#CCC2DC',
      secondaryContainer: '#4A4458',
      onSecondaryContainer: '#E8DEF8',
      tertiary: '#EFB8C8',
      tertiaryContainer: '#633B48',
      onTertiaryContainer: '#FFD9E3',
      surfaceTint: '#14121A',
    },
  },
  coral: {
    id: 'coral',
    label: 'Expert Coral',
    subtitle: 'Warm arcade energy & crimson accents',
    swatch: '#B91D47',
    light: {
      primary: '#B91D47',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FFD9DF',
      onPrimaryContainer: '#3F0012',
      secondary: '#75565B',
      secondaryContainer: '#FFD9DF',
      onSecondaryContainer: '#2B1519',
      tertiary: '#7B5733',
      tertiaryContainer: '#FFDCC1',
      onTertiaryContainer: '#2C1600',
      surfaceTint: '#FFF7F8',
    },
    dark: {
      primary: '#FFB2BF',
      onPrimary: '#670021',
      primaryContainer: '#910032',
      onPrimaryContainer: '#FFD9DF',
      secondary: '#E4BDC3',
      secondaryContainer: '#5B3F44',
      onSecondaryContainer: '#FFD9DF',
      tertiary: '#ECBE91',
      tertiaryContainer: '#60401E',
      onTertiaryContainer: '#FFDCC1',
      surfaceTint: '#1A1113',
    },
  },
  emerald: {
    id: 'emerald',
    label: 'BUDDiES Mint',
    subtitle: 'Fresh teal-green Material You tones',
    swatch: '#006B58',
    light: {
      primary: '#006B58',
      onPrimary: '#FFFFFF',
      primaryContainer: '#7FF8D9',
      onPrimaryContainer: '#002019',
      secondary: '#4B635C',
      secondaryContainer: '#CDE8DF',
      onSecondaryContainer: '#07201A',
      tertiary: '#426278',
      tertiaryContainer: '#C6E7FF',
      onTertiaryContainer: '#001E2E',
      surfaceTint: '#F4FBF8',
    },
    dark: {
      primary: '#60DBBE',
      onPrimary: '#00382D',
      primaryContainer: '#005142',
      onPrimaryContainer: '#7FF8D9',
      secondary: '#B1CCC3',
      secondaryContainer: '#334B44',
      onSecondaryContainer: '#CDE8DF',
      tertiary: '#AACBE4',
      tertiaryContainer: '#2A4A5F',
      onTertiaryContainer: '#C6E7FF',
      surfaceTint: '#0E1513',
    },
  },
  amber: {
    id: 'amber',
    label: 'SSS+ Gold',
    subtitle: 'Warm sunlit gold & honey tonal surfaces',
    swatch: '#8B5000',
    light: {
      primary: '#8B5000',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FFDCBE',
      onPrimaryContainer: '#2C1600',
      secondary: '#725A42',
      secondaryContainer: '#FFDCBE',
      onSecondaryContainer: '#291806',
      tertiary: '#58633A',
      tertiaryContainer: '#DCE8B4',
      onTertiaryContainer: '#161F01',
      surfaceTint: '#FFF8F3',
    },
    dark: {
      primary: '#FFB870',
      onPrimary: '#4A2800',
      primaryContainer: '#6A3B00',
      onPrimaryContainer: '#FFDCBE',
      secondary: '#E1C1A4',
      secondaryContainer: '#59422C',
      onSecondaryContainer: '#FFDCBE',
      tertiary: '#C0CC9A',
      tertiaryContainer: '#404B24',
      onTertiaryContainer: '#DCE8B4',
      surfaceTint: '#18120D',
    },
  },
};

export function createM3Theme(mode: 'light' | 'dark', seedId: M3SeedId): Theme {
  const seed = M3_SEEDS[seedId][mode];

  const m3: M3SurfaceTokens =
    mode === 'light'
      ? {
          surface: seed.surfaceTint,
          surfaceDim: '#D8DDE4',
          surfaceContainerLowest: '#FFFFFF',
          surfaceContainerLow: '#F1F4F9',
          surfaceContainer: '#E9EEF6',
          surfaceContainerHigh: '#E2E8F0',
          surfaceContainerHighest: '#D9E1EC',
          onSurface: '#191C20',
          onSurfaceVariant: '#43474E',
          outline: '#73777F',
          outlineVariant: '#C3C6CF',
          primaryContainer: seed.primaryContainer,
          onPrimaryContainer: seed.onPrimaryContainer,
          secondaryContainer: seed.secondaryContainer,
          onSecondaryContainer: seed.onSecondaryContainer,
          tertiary: seed.tertiary,
          tertiaryContainer: seed.tertiaryContainer,
          onTertiaryContainer: seed.onTertiaryContainer,
        }
      : {
          surface: seed.surfaceTint,
          surfaceDim: '#0C1014',
          surfaceContainerLowest: '#0B0F14',
          surfaceContainerLow: '#161C22',
          surfaceContainer: '#1B222A',
          surfaceContainerHigh: '#242C36',
          surfaceContainerHighest: '#2E3743',
          onSurface: '#E2E6EC',
          onSurfaceVariant: '#C2C7CF',
          outline: '#8C9199',
          outlineVariant: '#42474E',
          primaryContainer: seed.primaryContainer,
          onPrimaryContainer: seed.onPrimaryContainer,
          secondaryContainer: seed.secondaryContainer,
          onSecondaryContainer: seed.onSecondaryContainer,
          tertiary: seed.tertiary,
          tertiaryContainer: seed.tertiaryContainer,
          onTertiaryContainer: seed.onTertiaryContainer,
        };

  return createTheme({
    m3,
    palette: {
      mode,
      primary: {
        main: seed.primary,
        contrastText: seed.onPrimary,
      },
      secondary: {
        main: seed.secondary,
      },
      background: {
        default: m3.surface,
        paper: m3.surfaceContainerLow,
      },
      text: {
        primary: m3.onSurface,
        secondary: m3.onSurfaceVariant,
      },
      divider: m3.outlineVariant,
    },
    shape: {
      borderRadius: 4,
    },
    typography: {
      fontFamily: '"Plus Jakarta Sans", "Roboto", -apple-system, BlinkMacSystemFont, sans-serif',
      h1: { fontWeight: 800, letterSpacing: '-0.025em' },
      h2: { fontWeight: 800, letterSpacing: '-0.02em' },
      h3: { fontWeight: 700, letterSpacing: '-0.015em' },
      h4: { fontWeight: 700, letterSpacing: '-0.015em' },
      h5: { fontWeight: 700, letterSpacing: '-0.01em' },
      h6: { fontWeight: 700 },
      subtitle1: { fontWeight: 600 },
      subtitle2: { fontWeight: 600 },
      button: {
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '0.01em',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: m3.surface,
            color: m3.onSurface,
            margin: 0,
            WebkitFontSmoothing: 'antialiased',
          },
          '.mono-num': {
            fontFamily: '"JetBrains Mono", monospace',
            fontVariantNumeric: 'tabular-nums',
          },
          '::-webkit-scrollbar': {
            width: 8,
            height: 8,
          },
          '::-webkit-scrollbar-track': {
            background: 'transparent',
          },
          '::-webkit-scrollbar-thumb': {
            background: m3.outlineVariant,
            borderRadius: 999,
          },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: m3.surfaceContainerLow,
            borderRadius: 24,
            border: `1px solid ${m3.outlineVariant}55`,
            backgroundImage: 'none',
          },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 999,
            paddingInline: 20,
            paddingBlock: 9,
          },
          containedPrimary: {
            backgroundColor: seed.primary,
            color: seed.onPrimary,
            '&:hover': {
              filter: 'brightness(1.06)',
              boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
            },
          },
          outlined: {
            borderColor: m3.outline,
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontWeight: 600,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          container: {
            paddingTop: 'env(safe-area-inset-top, 0px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          },
          paper: {
            borderRadius: 28,
            backgroundColor: m3.surfaceContainerHigh,
            border: `1px solid ${m3.outlineVariant}66`,
            '@media (max-width: 599.95px)': {
              margin: 12,
              width: 'calc(100% - 24px)',
              maxWidth: 'calc(100% - 24px)',
              maxHeight: 'calc(100% - 24px)',
              borderRadius: 24,
            },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 14,
            backgroundColor: m3.surfaceContainerLowest,
            '& fieldset': {
              borderColor: m3.outlineVariant,
            },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: {
            height: 3,
            borderRadius: '3px 3px 0 0',
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 600,
            minHeight: 44,
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            borderRadius: 10,
            fontSize: '0.78rem',
          },
        },
      },
    },
  });
}
