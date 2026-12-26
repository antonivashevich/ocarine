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
        color: '#fff',
      },
    },
    RaPaginationActions: {
      currentPageButton: {
        backgroundColor: 'rgba(255, 255, 255, 0.16)',
      },
    },
    NDLogin: {
      systemNameLink: {
        color: '#0085ff',
      },
      icon: {},
      welcome: {
        color: '#eee',
      },
      card: {
        minWidth: 300,
        backgroundColor: '#424242ed',
      },
      avatar: {},
      button: {
        boxShadow: '3px 3px 5px #000000a3',
      },
    },
    NDMobileArtistDetails: {
      bgContainer: {
        background:
          'linear-gradient(to bottom, rgba(52 52 52 / 72%), rgb(48 48 48))!important',
      },
    },
  },
  player: {
    theme: 'dark',
    stylesheet,
  },
}
