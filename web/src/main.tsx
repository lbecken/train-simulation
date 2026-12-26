import '@fontsource-variable/inter/opsz.css'
import './style.css'
import { render } from 'preact'
import { App } from './ui/App'
import { language } from './i18n'

document.documentElement.lang = language.value
render(<App />, document.getElementById('app')!)
