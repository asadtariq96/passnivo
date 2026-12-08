"use strict"

/*
 * Wallet passes (Apple Wallet .pkpass / Google Wallet save link).
 *
 * Signing needs private keys, so this talks to the small Passnivo wallet
 * service (see server/wallet_server.py). If the service is not deployed the
 * dialog explains what is needed instead of pretending it works.
 */

var walletStatusCache = null
var walletStatusPromise = null
var walletContext = null

function walletApiBase() {
	return './api/wallet/'
}

function fetchWalletStatus(force) {
	if (walletStatusPromise && !force) return walletStatusPromise

	walletStatusPromise = fetch(walletApiBase() + 'status', { headers: { Accept: 'application/json' } })
		.then(function (response) {
			if (!response.ok) throw new Error('HTTP ' + response.status)
			return response.json()
		})
		.then(function (status) {
			walletStatusCache = {
				available: true,
				apple: !!status.apple,
				google: !!status.google
			}
			return walletStatusCache
		})
		.catch(function () {
			walletStatusCache = { available: false, apple: false, google: false }
			return walletStatusCache
		})

	return walletStatusPromise
}

function walletPlatform() {
	var ua = navigator.userAgent || ''
	var iOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
	if (iOS) return 'ios'
	if (/android/i.test(ua)) return 'android'
	return 'desktop'
}

function walletPrimaryLabel(status) {
	var platform = walletPlatform()
	if (status && status.apple && platform === 'ios') return 'Add to Apple Wallet'
	if (status && status.google && platform === 'android') return 'Add to Google Wallet'
	return 'Add to Wallet'
}

function refreshWalletLabels(status) {
	var label = walletPrimaryLabel(status)
	var passButton = document.getElementById('pd-primary')
	if (passButton) passButton.textContent = label
	var editorLabel = document.getElementById('add-wallet-label')
	if (editorLabel) editorLabel.textContent = label
}

/* Tap "Add to Wallet": on a phone go straight to that phone's wallet; only ask
 * on a desktop, where there is no wallet to add to. */
function openWalletDialog(context) {
	walletContext = context || null
	fetchWalletStatus(true).then(function (status) {
		refreshWalletLabels(status)
		var platform = walletPlatform()
		if (platform === 'ios' && status.apple) { addToAppleWallet(); return }
		if (platform === 'android' && status.google) { addToGoogleWallet(); return }
		renderWalletDialog(status, false)
		showModal('wallet-dialog')
	})
}

function closeWalletDialog() {
	hideModal('wallet-dialog')
	walletContext = null
}

/* -------------------------------------------------------------------------
   Dialog rendering
   ------------------------------------------------------------------------- */

function renderWalletDialog(status, loading) {
	var host = document.getElementById('wallet-body')
	if (!host) return
	host.replaceChildren()

	if (loading) {
		host.appendChild(passEl('p', 'wallet-loading', 'Checking wallet support…'))
		return
	}

	if (walletPlatform() === 'desktop' && (status.apple || status.google)) {
		host.appendChild(passEl('p', 'wallet-note',
			'This device has no wallet app — open Passnivo on your phone, or use a wallet below.'))
	}

	if (!status.available) {
		var note = passEl('p', 'wallet-note')
		note.textContent = 'Wallet passes are signed by the Passnivo wallet service, which is not reachable from this deployment. See “Wallet passes” in the README to run it.'
		host.appendChild(note)
	}

	host.appendChild(walletCard({
		kind: 'apple',
		title: 'Apple Wallet',
		description: 'Adds the boarding pass to Wallet on iPhone.',
		ready: status.apple,
		action: addToAppleWallet,
		steps: [
			'Create a Pass Type ID in the Apple Developer portal and download its certificate.',
			'Convert the certificate + private key to PEM and place them in /etc/passnivo/certs/.',
			'Add passTypeIdentifier, teamIdentifier and the certificate paths to /etc/passnivo/wallet.json.',
			'Restart the service: systemctl restart passnivo-wallet'
		]
	}))

	host.appendChild(walletCard({
		kind: 'google',
		title: 'Google Wallet',
		description: 'Opens the Google Wallet save link on Android.',
		ready: status.google,
		action: addToGoogleWallet,
		steps: [
			'Create a Google Cloud project and enable the Google Wallet API.',
			'Create a service account and download its JSON key.',
			'Copy the issuer ID from the Google Wallet Business Console.',
			'Set issuerId and serviceAccountPath in /etc/passnivo/wallet.json, then restart passnivo-wallet.'
		]
	}))
}


var WALLET_MARKS = {
	apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>',
	google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.27 14.29A7.19 7.19 0 0 1 5.27 9.7V6.61H1.29a11.99 11.99 0 0 0 0 10.77l3.98-3.09Z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z"/></svg>'
}

function walletMark(kind) {
	var mark = passEl('span', 'wallet-mark wallet-mark-' + kind)
	mark.innerHTML = WALLET_MARKS[kind]
	return mark
}

function walletCard(options) {
	var card = passEl('article', 'wallet-card')

	var head = passEl('div', 'wallet-card-head')
	head.appendChild(walletMark(options.kind))
	var titles = passEl('div', 'wallet-card-titles')
	titles.appendChild(passEl('h3', null, options.title))
	titles.appendChild(passEl('p', null, options.description))
	head.appendChild(titles)
	head.appendChild(passEl('span', 'pill ' + (options.ready ? 'pill-ready' : 'pill-muted'),
		options.ready ? 'Ready' : 'Needs setup'))
	card.appendChild(head)

	var button = passEl('button', 'btn btn-primary btn-block', options.ready
		? 'Add to ' + options.title
		: 'Not configured')
	button.type = 'button'
	button.disabled = !options.ready
	button.addEventListener('click', function () { options.action(button) })
	card.appendChild(button)

	if (!options.ready) {
		var details = passEl('details', 'wallet-setup')
		details.appendChild(passEl('summary', null, 'How to set it up'))
		var list = passEl('ol', 'wallet-steps')
		options.steps.forEach(function (step) { list.appendChild(passEl('li', null, step)) })
		details.appendChild(list)
		card.appendChild(details)
	}

	return card
}

/* -------------------------------------------------------------------------
   Actions
   ------------------------------------------------------------------------- */

function walletPassUrl(kind) {
	var payload = textIn || ''
	var formatValue = document.getElementById('codeTypeSel') ? document.getElementById('codeTypeSel').value : '0'
	if (walletContext) {
		payload = walletContext.payload || ''
		formatValue = String(walletContext.format != null ? walletContext.format : 0)
	}
	var kindFormat = formatValue === '1' ? 'pdf417' : (formatValue === '2' ? 'qr' : 'aztec')
	var source = walletContext || (typeof activePass !== 'undefined' ? activePass : null)
	var dep = clockText(source && source.depTime ? source.depTime : (typeof fields !== 'undefined' ? fields.depTime : ''))
	var arr = clockText(source && source.arrTime ? source.arrTime : (typeof fields !== 'undefined' ? fields.arrTime : ''))
	return walletApiBase() + kind +
		'?p=' + encodeURIComponent(payload || '') +
		'&t=' + kindFormat +
		'&dep=' + encodeURIComponent(dep) +
		'&arr=' + encodeURIComponent(arr)
}

function walletPassReady() {
	var payload = walletContext ? (walletContext.payload || '') : (textIn || '')
	if (!payload || payload.length < 20) {
		toast('Fill in the pass before adding it to a wallet')
		return false
	}
	return true
}

function addToAppleWallet(button) {
	if (!walletPassReady()) return
	// A real navigation is required: iOS Safari hands .pkpass responses to Wallet.
	if (button) {
		button.disabled = true
		button.textContent = 'Opening Wallet…'
	}
	window.location.href = walletPassUrl('apple')
	if (button) {
		setTimeout(function () {
			button.disabled = false
			button.textContent = 'Add to Apple Wallet'
		}, 2500)
	}
}

function addToGoogleWallet(button) {
	if (!walletPassReady()) return
	if (button) {
		button.disabled = true
		button.textContent = 'Preparing…'
	}

	fetch(walletPassUrl('google'), { headers: { Accept: 'application/json' } })
		.then(function (response) {
			return response.json().then(function (body) {
				if (!response.ok || !body.url) throw new Error(body.error || 'Wallet service error')
				return body.url
			})
		})
		.then(function (url) {
			window.location.href = url
		})
		.catch(function (err) {
			toast(err && err.message ? err.message : 'Could not create the Google Wallet pass')
		})
		.finally(function () {
			if (button) {
				button.disabled = false
				button.textContent = 'Add to Google Wallet'
			}
		})
}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', function () {
		fetchWalletStatus().then(refreshWalletLabels)
	})
} else {
	fetchWalletStatus().then(refreshWalletLabels)
}
