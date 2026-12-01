import { createApp, watch } from 'vue'
import './style.css'
import './work.css'
import App from './App.vue'
import router from './router'
import { FONT_OPTIONS, settings } from './config/settings'

watch(() => settings.fontFamily, (value) => {
	const font = FONT_OPTIONS.find((option) => option.value === value) || FONT_OPTIONS[0]
	document.documentElement.style.setProperty('--dashboard-font', font.family)
	document.documentElement.dataset.font = font.value
}, { immediate: true })

const app = createApp(App)
app.use(router).mount('#app')
