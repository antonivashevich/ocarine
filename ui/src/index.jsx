window.global = window // fix "global is not defined" error in react-image-lightbox

import ReactDOM from 'react-dom'
import './index.css'
import App from './App'
import { ocarineColors } from './themes/ocarine'
import { registerSW } from 'virtual:pwa-register'

for (const [name, value] of Object.entries(ocarineColors)) {
  document.documentElement.style.setProperty(`--oc-${name}`, value)
}

registerSW({ immediate: true })

ReactDOM.render(<App />, document.getElementById('root'))
