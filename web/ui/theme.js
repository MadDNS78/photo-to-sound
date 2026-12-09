import { createElement } from 'react';
import Button from '@mui/material/Button';
import NativeSelect from '@mui/material/NativeSelect';
import { createTheme, styled } from '@mui/material/styles';

export const variables = {
  '--editorial-paper': '#fafafa',
  '--editorial-ink': '#191919',
  '--editorial-muted': '#575757',
  '--editorial-line': '#e5e5e5',
  '--canvas': '#101010',
  '--ink': '#fff',
  '--muted': '#c3c3c3',
  '--dim': '#a7a7a7',
  '--glass': 'rgba(255,255,255,.09)',
  '--glass-hover': 'rgba(255,255,255,.17)',
  '--line': 'rgba(255,255,255,.18)',
  '--control-line': 'rgba(255,255,255,.46)',
  '--track': '#747474',
  '--radius': '24px',
  '--pill': '999px',
  '--blur': 'blur(24px)',
  '--font': 'Inter, Arial, sans-serif',
  '--micro': '.72rem',
  '--tracking': '.085em'
};

const glass = {
  backgroundColor: 'var(--glass)',
  border: '1px solid var(--line)',
  backdropFilter: 'var(--blur)'
};

const control = {
  ...glass,
  borderColor: 'var(--control-line)',
  borderRadius: 'var(--pill)',
  color: 'var(--ink)'
};

const focus = {
  outline: '2px solid #fff',
  outlineOffset: 3,
  boxShadow: '0 0 0 2px #101010'
};

export const theme = createTheme({
  palette: {
    mode: 'dark', primary: { main: '#fff', contrastText: '#101010' },
    background: { default: '#101010', paper: '#191919' },
    text: { primary: '#fff', secondary: '#c3c3c3' }
  },
  typography: { fontFamily: 'var(--font)', button: { fontWeight: 500 } },
  shape: { borderRadius: 12 },
  components: {
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          ...control, minHeight: 44, padding: '10px 19px',
          fontSize: '.8rem', letterSpacing: '.025em', textTransform: 'none',
          '&:hover': { backgroundColor: 'var(--glass-hover)' },
          '&:focus-visible': focus,
          '&:disabled': { color: 'var(--dim)', borderColor: 'var(--line)', backgroundColor: 'var(--glass)' }
        },
        contained: {
          color: '#101010', backgroundColor: '#fff', borderColor: '#fff',
          '&:hover': { color: '#101010', backgroundColor: '#e1e1e1' }
        }
      }
    },
    MuiNativeSelect: {
      styleOverrides: {
        select: {
          '&&': {
            ...control, height: 44, boxSizing: 'border-box', padding: '0 40px 0 16px',
            '&:focus': { ...focus, borderRadius: 'var(--pill)', backgroundColor: 'var(--glass)' }
          },
          '&:disabled': { color: 'var(--dim)', opacity: 1 },
          '& option': { color: '#fff', backgroundColor: '#191919' }
        },
        icon: { right: 12, color: 'var(--ink)' }
      }
    }
  }
});

export const GlassButton = Button;
export const GlassIconButton = styled(Button)({
  '&&': { minWidth: 44, minHeight: 44, width: 44, height: 44, padding: 0 },
  '& svg': { width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round' }
});
export const GlassSurface = styled('div')({ ...glass, borderRadius: 'var(--radius)' });
export const GlassInput = styled('input')({ ...control, font: 'inherit', minHeight: 44, padding: '8px 14px' });
export function GlassSelect({ id, label, children }) {
  return createElement(NativeSelect, { disableUnderline: true, inputProps: { id, 'aria-label': label } }, children);
}

export const RegionSlider = styled('input')({
  appearance: 'none', margin: 0, width: '100%', height: 44, cursor: 'pointer', background: 'transparent',
  '&::-webkit-slider-runnable-track': { height: 3, borderRadius: 3, background: 'var(--track)' },
  '&::-moz-range-track': { height: 3, borderRadius: 3, background: 'var(--track)' },
  '&::-webkit-slider-thumb': { appearance: 'none', width: 14, height: 14, marginTop: -5.5, borderRadius: '50%', background: 'var(--ink)' },
  '&::-moz-range-thumb': { border: 0, width: 14, height: 14, borderRadius: '50%', background: 'var(--ink)' },
  '&:focus-visible': focus
});

export const PlaybackSlider = styled(RegionSlider)({
  '&::-webkit-slider-runnable-track': {
    background: 'linear-gradient(90deg, var(--ink) var(--played, 0%), var(--track) var(--played, 0%))'
  },
  '&::-moz-range-progress': { height: 3, borderRadius: 3, background: 'var(--ink)' },
  '&:disabled': { opacity: 0.55, cursor: 'default' }
});

export const PlaybackProgress = styled('progress')({
  appearance: 'none', width: '100%', height: 4, minWidth: 0, border: 0,
  borderRadius: 'var(--pill)', backgroundColor: 'var(--track)', overflow: 'hidden',
  '&::-webkit-progress-bar': { backgroundColor: 'var(--track)' },
  '&::-webkit-progress-value': { backgroundColor: 'var(--ink)' },
  '&::-moz-progress-bar': { backgroundColor: 'var(--ink)' }
});
