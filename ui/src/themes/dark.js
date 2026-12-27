import stylesheet from './dark.css.js'
import { ocarineColors as colors } from './ocarine'

export default {
  themeName: 'Dark',
  palette: {
    primary: {
      main: colors.accent,
      light: colors.lavender,
      contrastText: colors.canvas,
    },
    secondary: { main: colors.lavender, contrastText: colors.canvas },
    background: { default: colors.canvas, paper: colors.card },
    text: { primary: colors.text, secondary: colors.muted },
    action: { selected: colors.selected },
    type: 'dark',
  },
  overrides: {
    MuiFormGroup: {
      root: {
        color: 'white',
      },
    },
    MuiButton: {
      textPrimary: {
        color: colors.lavender,
      },
    },
    MuiLink: {
      root: {
        color: colors.lavender,
      },
    },
    MuiTab: {
      textColorPrimary: {
        '&$selected': {
          color: colors.lavender,
        },
      },
    },
    RaPaginationActions: {
      currentPageButton: {
        backgroundColor: 'rgba(255, 255, 255, 0.16)',
      },
    },
  },
  player: {
    theme: 'dark',
    stylesheet,
  },
}
