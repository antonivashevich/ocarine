window.global = window // fix "global is not defined" error in react-image-lightbox

import ReactDOM from 'react-dom'
import './index.css'
import App from './App'
import { ocarineColors } from './themes/ocarine'
import { startPwa } from './pwa'

for (const [name, value] of Object.entries(ocarineColors)) {
  document.documentElement.style.setProperty(`--oc-${name}`, value)
}

// A blocked service worker must not prevent playback in a regular tab.
startPwa().catch(() => {})

ReactDOM.render(<App />, document.getElementById('root'))
