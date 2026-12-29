import { createElement } from 'react';
import Button from '@mui/material/Button';
import NativeSelect from '@mui/material/NativeSelect';
import { createTheme, styled } from '@mui/material/styles';

export const variables = {
  '--canvas': '#101211',
  '--ink': '#eae8d8',
  '--muted': '#cacbbb',
  '--dim': '#a4ad9b',
  '--metal': '#4c554c',
  '--signal': '#c65379',
  '--live': '#ff408c',
  '--glass': '#222723c7',
  '--glass-hover': '#394038ef',
  '--line': '#dfd6ae47',
  '--control-line': '#dccfaf69',
  '--track': '#b3bba475',
  '--radius': '20px',
  '--pill': '12px',
  '--blur': 'blur(15px) saturate(.8)',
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
  boxShadow: 'inset 0 1px 0 #f6f1c91a, inset 0 -2px 3px #0003, 0 1px 2px #0002',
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
    mode: 'dark', primary: { main: '#eae8d8', contrastText: '#101211' },
    background: { default: '#101211', paper: '#222723' },
    text: { primary: '#eae8d8', secondary: '#cacbbb' }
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
          color: 'var(--canvas)', backgroundColor: 'var(--ink)', borderColor: 'var(--ink)',
          '&:hover': { color: 'var(--canvas)', backgroundColor: '#dadbc8' }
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
