"use strict"

/*
 * Light / dark / auto theme. The stored choice wins; "auto" follows the OS
 * preference live. The document attribute is set early by an inline script in
 * <head> so there is no flash of the wrong theme.
 */
var PassnivoTheme = (function () {
	var KEY = 'passnivo:theme'
	var current = 'auto'

	function systemTheme() {
		return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
			? 'dark'
			: 'light'
	}

	function syncButtons(theme) {
		Array.prototype.forEach.call(document.querySelectorAll('.seg-btn[data-theme-value]'), function (button) {
			var active = button.dataset.themeValue === theme
			button.classList.toggle('is-active', active)
			button.setAttribute('aria-pressed', active ? 'true' : 'false')
		})
	}

	function apply(theme) {
		current = theme
		var effective = theme === 'auto' ? systemTheme() : theme
		document.documentElement.setAttribute('data-theme', effective)

		var meta = document.querySelector('meta[name="theme-color"]')
		if (meta) meta.setAttribute('content', effective === 'dark' ? '#0f1218' : '#f4f1ea')

		syncButtons(theme)
	}

	function set(theme) {
		current = theme
		try {
			localStorage.setItem(KEY, theme)
		} catch (e) { /* private mode */ }
		apply(theme)
	}

	function init() {
		var stored = null
		try { stored = localStorage.getItem(KEY) || localStorage.getItem('passgen:theme') } catch (e) { stored = null }
		apply(stored === 'light' || stored === 'dark' ? stored : 'auto')

		if (window.matchMedia) {
			var media = window.matchMedia('(prefers-color-scheme: dark)')
			var onChange = function () { if (current === 'auto') apply('auto') }
			if (media.addEventListener) media.addEventListener('change', onChange)
			else if (media.addListener) media.addListener(onChange)
		}
	}

	return { init: init, set: set, current: function () { return current } }
})()

function setTheme(theme) {
	PassnivoTheme.set(theme)
}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', PassnivoTheme.init)
} else {
	PassnivoTheme.init()
}
