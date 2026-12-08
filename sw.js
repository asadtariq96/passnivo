"use strict"

/*
 * Passnivo service worker.
 *
 * Bump CACHE_VERSION whenever the app shell changes. The page registers this
 * file with `updateViaCache: 'none'`, so a new worker is always fetched from
 * the network instead of a stale HTTP cache.
 */

const CACHE_VERSION = 'passnivo-v7'
const CACHE_NAME = CACHE_VERSION

const APP_SHELL = [
	'./',
	'./index.html',
	'./manifest.webmanifest',
	'./css/style.css',
	'./js/frontend.js',
	'./js/scanner.js',
	'./js/scan-worker.js',
	'./js/qrcode-generator.js',
	'./js/vendor/qrcode-generator.js',
	'./js/qr.js',
	'./js/ui.js',
	'./js/pickers.js',
	'./js/data/codes.js',
	'./js/suggest.js',
	'./js/validate.js',
	'./js/tools.js',
	'./js/onboarding.js',
	'./js/theme.js',
	'./js/passes.js',
	'./js/wallet.js',
	'./js/passdetail.js',
	'./js/pwa.js',
	'./js/vendor/zxing-reader.js',
	'./js/vendor/zxing_reader.wasm',
	'./img/favicon.png',
	'./img/loading.gif',
	'./img/icons/icon-192.png',
	'./img/icons/icon-512.png',
	'./img/icons/icon-maskable-512.png',
	'./img/icons/apple-touch-icon.png'
]

self.addEventListener('install', (event) => {
	// No skipWaiting here: the page shows a "Reload" pill and asks for the
	// new worker via the SKIP_WAITING message below, so nothing swaps out
	// from under someone mid-edit.
	event.waitUntil(
		caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
	)
})

const KEEP_CACHES = [CACHE_NAME, 'passnivo-share', 'passnivo-logos'] // share handoff + airline logo cache

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys()
			.then((keys) => Promise.all(
				keys.filter((key) => !KEEP_CACHES.includes(key)).map((key) => caches.delete(key))
			))
			.then(() => self.clients.claim())
	)
})

// Web Share Target: a shared image is parked in a cache, then the page picks
// it up after the redirect to ?shared=1.
async function handleShare(request) {
	try {
		const form = await request.formData()
		const file = form.get('image')
		if (file && file.size) {
			const cache = await caches.open('passnivo-share')
			await cache.put('/share-image', new Response(file, {
				headers: { 'Content-Type': file.type || 'image/png' }
			}))
		}
	} catch (err) { /* fall through to the redirect */ }
	return Response.redirect('./?shared=1', 303)
}

self.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
	const request = event.request
	const url = new URL(request.url)

	// Airline logos come from public CDNs; cache them so saved passes keep
	// their icons offline.
	const isAirlineLogo = (url.hostname === 'www.gstatic.com' && url.pathname.indexOf('/flights/airline_logos/') === 0) ||
		url.hostname === 'pics.avs.io'
	if (isAirlineLogo) {
		event.respondWith(
			caches.open('passnivo-logos').then((cache) =>
				cache.match(request).then((hit) => {
					if (hit) return hit
					return fetch(request).then((response) => {
						if (response && (response.ok || response.type === 'opaque')) {
							cache.put(request, response.clone())
						}
						return response
					}).catch(() => hit)
				})
			)
		)
		return
	}

	if (url.origin !== self.location.origin) return

	if (request.method === 'POST' && url.pathname === '/share') {
		event.respondWith(handleShare(request))
		return
	}
	if (request.method !== 'GET') return
	// Wallet endpoints are always live or fail fast — never cache them.
	if (url.pathname.indexOf('/api/') === 0) return

	// Navigations: try the network first so updates show up, fall back to the
	// cached shell so the app opens offline.
	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request)
				.then((response) => {
					const copy = response.clone()
					caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy))
					return response
				})
				.catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
		)
		return
	}

	// Everything else: cache first, then network (and remember it).
	event.respondWith(
		caches.match(request).then((hit) => {
			if (hit) return hit
			return fetch(request).then((response) => {
				if (response.ok) {
					const copy = response.clone()
					caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
				}
				return response
			})
		})
	)
})
