"use strict"

/*
 * PWA glue: service-worker registration, install flow, update prompt and
 * online/offline feedback. All optional — the app works exactly the same if
 * any of it is unsupported.
 */

var deferredInstallPrompt = null
var updateRegistration = null
var reloadingForUpdate = false
var INSTALL_DISMISSED_KEY = 'passnivo:install-dismissed'
var LEGACY_INSTALL_KEY = 'passgen:install-dismissed'

function pwaInit() {
	registerServiceWorker()
	bindInstallPrompt()
	bindConnectionFeedback()
	bindFileHandlers()
	handleSharedImage()
	handleActionParam()
}

// Share-target handoff (Android): the service worker stores the shared image,
// then redirects here with ?shared=1.
function handleSharedImage() {
	var params = new URLSearchParams(location.search)
	if (params.get('shared') !== '1') return

	params.delete('shared')
	var rest = params.toString()
	try {
		history.replaceState({}, '', location.pathname + (rest ? '?' + rest : '') + location.hash)
	} catch (e) { /* sandboxed */ }

	if (!('caches' in window)) return
	caches.open('passnivo-share').then(function (cache) {
		return cache.match('/share-image').then(function (response) {
			if (!response) return
			return response.blob().then(function (blob) {
				cache.delete('/share-image')
				if (typeof scanImage === 'function') scanImage(blob)
			})
		})
	}).catch(function () { /* ignore */ })
}

// OS "open with" / file handlers (Chrome desktop and Android).
function bindFileHandlers() {
	if (!('launchQueue' in window) || !window.launchQueue.setConsumer) return
	window.launchQueue.setConsumer(function (launchParams) {
		if (!launchParams || !launchParams.files || !launchParams.files.length) return
		launchParams.files[0].getFile().then(function (file) {
			if (typeof scanImage === 'function') scanImage(file)
		}).catch(function () { /* ignore */ })
	})
}

/* -------------------------------------------------------------------------
   Service worker + updates
   ------------------------------------------------------------------------- */

function registerServiceWorker() {
	if (!('serviceWorker' in navigator)) return

	navigator.serviceWorker.addEventListener('controllerchange', function () {
		if (reloadingForUpdate) location.reload()
	})

	window.addEventListener('load', function () {
		navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
			if (reg.waiting && navigator.serviceWorker.controller) showUpdatePill(reg)

			reg.addEventListener('updatefound', function () {
				var fresh = reg.installing
				if (!fresh) return
				fresh.addEventListener('statechange', function () {
					if (fresh.state === 'installed' && navigator.serviceWorker.controller) {
						showUpdatePill(reg)
					}
				})
			})
		}).catch(function (err) {
			console.warn('Service worker registration failed', err)
		})
	})
}

function showUpdatePill(reg) {
	updateRegistration = reg
	var pill = document.getElementById('update-pill')
	if (pill) pill.classList.remove('hide')
}

function applyUpdate() {
	var pill = document.getElementById('update-pill')
	if (pill) pill.classList.add('hide')
	if (updateRegistration && updateRegistration.waiting) {
		reloadingForUpdate = true
		updateRegistration.waiting.postMessage({ type: 'SKIP_WAITING' })
		return
	}
	location.reload()
}

/* -------------------------------------------------------------------------
   Install flow
   ------------------------------------------------------------------------- */

function isStandalone() {
	return window.matchMedia('(display-mode: standalone)').matches ||
		window.navigator.standalone === true
}

function isIos() {
	return /iphone|ipad|ipod/i.test(navigator.userAgent || '')
}

function bindInstallPrompt() {
	window.addEventListener('beforeinstallprompt', function (event) {
		event.preventDefault()
		deferredInstallPrompt = event
		showInstallBar()
	})

	window.addEventListener('appinstalled', function () {
		deferredInstallPrompt = null
		hideInstallBar()
		toast('Passnivo installed')
	})

	// iOS never fires beforeinstallprompt, so offer the Add to Home Screen steps.
	if (isIos() && !isStandalone()) showInstallBar()

	var standaloneQuery = window.matchMedia('(display-mode: standalone)')
	var onChange = function (e) { if (e.matches) hideInstallBar() }
	if (standaloneQuery.addEventListener) standaloneQuery.addEventListener('change', onChange)
	else if (standaloneQuery.addListener) standaloneQuery.addListener(onChange)
}

function installDismissed() {
	try {
		return localStorage.getItem(INSTALL_DISMISSED_KEY) === '1' ||
			localStorage.getItem(LEGACY_INSTALL_KEY) === '1'
	} catch (e) {
		return false
	}
}

function showInstallBar() {
	if (isStandalone() || installDismissed()) return
	var bar = document.getElementById('install-bar')
	if (!bar) return
	bar.classList.remove('hide')
	document.body.classList.add('has-install-bar')
}

function hideInstallBar() {
	var bar = document.getElementById('install-bar')
	if (bar) bar.classList.add('hide')
	document.body.classList.remove('has-install-bar')
}

function dismissInstallBar() {
	hideInstallBar()
	try {
		localStorage.setItem(INSTALL_DISMISSED_KEY, '1')
	} catch (e) { /* private mode */ }
}

function installApp() {
	if (deferredInstallPrompt) {
		var promptEvent = deferredInstallPrompt
		deferredInstallPrompt = null
		hideInstallBar()
		promptEvent.prompt()
		if (promptEvent.userChoice && promptEvent.userChoice.then) {
			promptEvent.userChoice.then(function (choice) {
				if (choice && choice.outcome === 'accepted') toast('Installing Passnivo…')
			})
		}
		return
	}
	openInstallHelp()
}

function openInstallHelp() {
	var dialog = document.getElementById('install-help')
	if (!dialog) return
	var steps = document.getElementById('install-help-steps')
	if (steps) {
		steps.innerHTML = isIos()
			? 'Tap <strong>Share</strong> in Safari, then <strong>Add to Home Screen</strong>.'
			: 'Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.'
	}
	if (typeof dialog.showModal === 'function') dialog.showModal()
	else dialog.setAttribute('open', '')
}

function closeInstallHelp() {
	var dialog = document.getElementById('install-help')
	if (!dialog) return
	closeDialogAnimated(dialog)
}

/* -------------------------------------------------------------------------
   Connectivity + launch shortcuts
   ------------------------------------------------------------------------- */

function bindConnectionFeedback() {
	window.addEventListener('offline', function () {
		toast('Offline — Passnivo keeps working')
	})
	window.addEventListener('online', function () {
		toast('Back online')
	})
}

// Installed app shortcuts: ./?action=scan opens the camera scanner,
// ./?action=passes opens the saved passes.
function handleActionParam() {
	var params = new URLSearchParams(location.search)
	var action = params.get('action')
	if (action !== 'scan' && action !== 'passes') return

	params.delete('action')
	var rest = params.toString()
	try {
		history.replaceState({}, '', location.pathname + (rest ? '?' + rest : '') + location.hash)
	} catch (e) { /* sandboxed contexts */ }

	setTimeout(function () {
		if (action === 'scan' && typeof openCameraScanner === 'function') openCameraScanner()
		if (action === 'passes' && typeof openPassesDialog === 'function') openPassesDialog()
	}, 150)
}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', pwaInit)
} else {
	pwaInit()
}
