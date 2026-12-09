import { createElement } from 'react';
import Button from '@mui/material/Button';
import NativeSelect from '@mui/material/NativeSelect';
import { createTheme, styled } from '@mui/material/styles';

export const variables = {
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
  '--tracking': '.085em',
  '--control-size': '44px',
  '--control-font': '.8125rem',
  '--control-icon': '16px',
  '--control-check': '14px',
  '--control-thumb': '12px'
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
      defaultProps: { disableElevation: true, size: 'small' },
      styleOverrides: {
        root: {
          ...control, minHeight: 'var(--control-size)', minWidth: 'var(--control-size)', padding: '6px 12px',
          fontSize: 'var(--control-font)', letterSpacing: '.025em', textTransform: 'none',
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
            ...control, height: 'var(--control-size)', boxSizing: 'border-box', padding: '0 30px 0 12px',
            fontSize: 'var(--control-font)',
            '&:focus': { ...focus, borderRadius: 'var(--pill)', backgroundColor: 'var(--glass)' }
          },
          '&:disabled': { color: 'var(--dim)', opacity: 1 },
          '& option': { color: '#fff', backgroundColor: '#191919' }
        },
        icon: { right: 9, top: 'calc(50% - var(--control-icon) / 2)', fontSize: 'var(--control-icon)', color: 'var(--ink)' }
      }
    }
  }
});

export const GlassButton = Button;
export const GlassIconButton = styled(Button)({
  '&&': {
    minWidth: 'var(--control-size)', minHeight: 'var(--control-size)',
    width: 'var(--control-size)', height: 'var(--control-size)', padding: 0
  },
  '& svg': {
    width: 'var(--control-icon)', height: 'var(--control-icon)', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round'
  }
});
export const GlassSurface = styled('div')({ ...glass, borderRadius: 'var(--radius)' });
export const GlassInput = styled('input')({
  ...control, fontFamily: 'inherit', fontSize: 'var(--control-font)', minHeight: 'var(--control-size)', padding: '6px 12px'
});
export function GlassSelect({ id, label, children }) {
  return createElement(NativeSelect, { disableUnderline: true, inputProps: { id, 'aria-label': label } }, children);
}

export const RegionSlider = styled('input')({
  appearance: 'none', margin: 0, width: '100%', height: 'var(--control-size)', cursor: 'pointer', background: 'transparent',
  '&::-webkit-slider-runnable-track': { height: 2, borderRadius: 2, background: 'var(--track)' },
  '&::-moz-range-track': { height: 2, borderRadius: 2, background: 'var(--track)' },
  '&::-webkit-slider-thumb': { appearance: 'none', width: 'var(--control-thumb)', height: 'var(--control-thumb)', marginTop: 'calc((2px - var(--control-thumb)) / 2)', borderRadius: '50%', background: 'var(--ink)' },
  '&::-moz-range-thumb': { border: 0, width: 'var(--control-thumb)', height: 'var(--control-thumb)', borderRadius: '50%', background: 'var(--ink)' },
  '&:focus-visible': focus
});

export const PlaybackSlider = styled(RegionSlider)({
  '&::-webkit-slider-runnable-track': {
    background: 'linear-gradient(90deg, var(--ink) var(--played, 0%), var(--track) var(--played, 0%))'
  },
  '&::-moz-range-progress': { height: 2, borderRadius: 2, background: 'var(--ink)' },
  '&:disabled': { opacity: 0.55, cursor: 'default' }
});

export const PlaybackProgress = styled('progress')({
  appearance: 'none', width: '100%', height: 4, minWidth: 0, border: 0,
  borderRadius: 'var(--pill)', backgroundColor: 'var(--track)', overflow: 'hidden',
  '&::-webkit-progress-bar': { backgroundColor: 'var(--track)' },
  '&::-webkit-progress-value': { backgroundColor: 'var(--ink)' },
  '&::-moz-progress-bar': { backgroundColor: 'var(--ink)' }
});
