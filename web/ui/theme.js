import { createElement } from 'react';
import Button from '@mui/material/Button';
import NativeSelect from '@mui/material/NativeSelect';
import { createTheme, styled } from '@mui/material/styles';

const colors = {
  canvas: '#141815', sheet: '#232823', recess: '#101410', metal: '#62685c',
  ink: '#e5e3d5', muted: '#bcc1b3', signal: '#c65379', live: '#e77c9f'
};

export const variables = {
  ...Object.fromEntries(Object.entries(colors).map(([name,value]) => ['--' + name, value])),
  '--dim': '#a3aa9b', '--line': '#b3bfa745', '--control-line': '#8d9483aa',
  '--glass': '#202620dc', '--glass-hover': '#373e36ea', '--track': '#b3bfa759',
  '--radius': '12px', '--pill': '5px', '--blur': 'blur(10px) saturate(.8)',
  '--font': 'Inter, Arial, sans-serif', '--micro': '.72rem', '--tracking': '.095em',
  '--control-size': '44px', '--control-font': '.8125rem', '--control-icon': '18px',
  '--control-check': '16px', '--control-thumb': '11px',
  '--cut': 'polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px))',
  '--engraved': 'inset 0 1px #fffad419, inset 0 -2px 3px #0005, 0 2px 4px #090e0a4d',
  '--lit-face': 'radial-gradient(ellipse at 42% 0, #ed86a32d, transparent 90%), #38252bcc'
};

const glass = {
  backgroundColor: 'var(--glass)',
  border: '1px solid var(--line)',
  backdropFilter: 'var(--blur)'
};

const control = {
  ...glass,
  borderColor: 'var(--control-line)',
  boxShadow: 'var(--engraved)',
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
    mode: 'dark', primary: { main: colors.ink, contrastText: colors.canvas },
    background: { default: colors.canvas, paper: colors.sheet },
    text: { primary: colors.ink, secondary: colors.muted }
  },
  typography: { fontFamily: 'var(--font)', button: { fontWeight: 500 } },
  shape: { borderRadius: 5 },
  components: {
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true, size: 'small' },
      styleOverrides: {
        root: {
          ...control, fontWeight: 540, whiteSpace: 'nowrap',
          '&:active': { transform: 'translateY(1px)', boxShadow: 'inset 0 2px 6px #05080588' },
          minHeight: 'var(--control-size)', minWidth: 'var(--control-size)', padding: '6px 12px',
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
export const InstrumentButton = styled(Button)({
  '&&': {
    minHeight: 52, paddingInline: 22, gap: 12, fontWeight: 550, letterSpacing: '-.015em',
    clipPath: 'var(--cut)', borderRadius: 0, backgroundColor: '#191f1bbd',
    borderColor: '#dddcc787', color: 'var(--ink)', fontSize: '.95rem'
  },
  '&&.MuiButton-contained': {
    color: 'var(--recess)', backgroundColor: 'var(--ink)', borderColor: 'var(--ink)',
    '&:hover': { backgroundColor: '#fffdee' }
  },
  '& svg': { width: 21, height: 21, fill: 'none', stroke: 'currentColor', strokeWidth: 1.65 },
  '&&:focus-visible': { clipPath: 'none', ...focus }
});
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
  '&::-webkit-slider-thumb': { appearance: 'none', width: 'var(--control-thumb)', height: 'var(--control-thumb)', marginTop: 'calc((2px - var(--control-thumb)) / 2)', borderRadius: '1px', background: 'var(--ink)' },
  '&::-moz-range-thumb': { border: 0, width: 'var(--control-thumb)', height: 'var(--control-thumb)', borderRadius: '1px', background: 'var(--ink)' },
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
