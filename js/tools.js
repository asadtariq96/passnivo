"use strict"

/*
 * Small power features: raw payload inspector, full-screen gate mode,
 * print sheet, share and keyboard shortcuts.
 */

/* -------------------------------------------------------------------------
   Shared helpers
   ------------------------------------------------------------------------- */

function showDialog(id) {
	var dialog = document.getElementById(id)
	if (!dialog) return
	if (typeof dialog.showModal === 'function') dialog.showModal()
	else dialog.setAttribute('open', '')
}

function hideDialog(id) {
	var dialog = document.getElementById(id)
	if (!dialog) return
	closeDialogAnimated(dialog)
}

function passMeta() {
	return {
		name: String(fields.name || '').trim().replace('/', ' / '),
		route: [String(fields.from || '').trim().toUpperCase(), String(fields.to || '').trim().toUpperCase()],
		flight: [String(fields.fOp || '').trim().toUpperCase(), String(fields.fNum || '').trim().toUpperCase()].filter(Boolean).join(' '),
		seat: String(fields.seat || '').trim().toUpperCase(),
		date: formatDateLabel((document.getElementById('dateEd') || {}).value),
		cabin: { Y: 'Economy', C: 'Business', F: 'First' }[String(fields.cls || '').toUpperCase()] || '—',
		departure: clockText(fields.depTime),
		arrival: clockText(fields.arrTime)
	}
}

/* -------------------------------------------------------------------------
   Raw payload inspector
   ------------------------------------------------------------------------- */

function parsePayload(text) {
	text = String(text || '')
	if (!/^M[1-9]/.test(text) || text.length < 58) return null
	function chunk(start, end) { return text.substring(start, end).trim() }
	return {
		'Mandatory version': text.substring(0, 2),
		'Passenger': chunk(2, 22),
		'Electronic ticket flag': text[22] || '',
		'Booking reference': chunk(23, 30),
		'From': chunk(30, 33),
		'To': chunk(33, 36),
		'Airline': chunk(36, 39),
		'Flight number': chunk(39, 44),
		'Day of year': chunk(44, 47),
		'Class': chunk(47, 48),
		'Seat': chunk(48, 52),
		'Sequence number': chunk(52, 56),
		'Trailing data': text.substring(56)
	}
}

function openInspector() {
	var body = document.getElementById('inspector-body')
	var dialog = document.getElementById('inspector-dialog')
	if (!body || !dialog) return
	body.replaceChildren()

	var parsed = parsePayload(textIn)
	if (!parsed) {
		var empty = document.createElement('p')
		empty.className = 'inspector-empty'
		empty.textContent = 'No barcode payload yet — fill in the pass first.'
		body.appendChild(empty)
	} else {
		var table = document.createElement('table')
		table.className = 'inspector-table'
		Object.keys(parsed).forEach(function (label) {
			var row = document.createElement('tr')
			var head = document.createElement('th')
			head.scope = 'row'
			head.textContent = label
			var cell = document.createElement('td')
			cell.textContent = parsed[label] || '—'
			row.appendChild(head)
			row.appendChild(cell)
			table.appendChild(row)
		})
		body.appendChild(table)

		var pre = document.createElement('pre')
		pre.className = 'inspector-raw'
		pre.textContent = textIn
		body.appendChild(pre)

		var actions = document.createElement('div')
		actions.className = 'dialog-actions'
		var copy = document.createElement('button')
		copy.type = 'button'
		copy.className = 'btn btn-secondary'
		copy.textContent = 'Copy payload'
		copy.addEventListener('click', function () {
			copyText(textIn, 'Raw payload copied')
		})
		actions.appendChild(copy)
		body.appendChild(actions)
	}

	showDialog('inspector-dialog')
}

function closeInspector() {
	hideDialog('inspector-dialog')
}

/* -------------------------------------------------------------------------
   Gate mode — full-screen, wake-locked barcode
   ------------------------------------------------------------------------- */

var gateWakeLock = null

function openGateMode(override) {
	var view
	if (override && override.svg) {
		view = override
	} else {
		if (!textIn) {
			toast('Fill in the pass details first')
			return
		}
		var meta = passMeta()
		view = {
			svg: document.getElementById('theimg2').src,
			from: meta.route[0],
			to: meta.route[1],
			name: meta.name,
			flight: meta.flight,
			seat: meta.seat,
			date: meta.date
		}
	}

	document.getElementById('gate-from').textContent = view.from || '—'
	document.getElementById('gate-to').textContent = view.to || '—'
	document.getElementById('gate-qr').src = view.svg
	document.getElementById('gate-meta').textContent = [
		view.name,
		view.flight,
		view.seat ? 'Seat ' + view.seat : '',
		view.date
	].filter(Boolean).join(' · ')

	showDialog('gate-dialog')
	requestWakeLock()
	document.body.classList.add('gate-open')
}

function closeGateMode() {
	hideDialog('gate-dialog')
	document.body.classList.remove('gate-open')
	releaseWakeLock()
}

function requestWakeLock() {
	if (!('wakeLock' in navigator) || gateWakeLock) return
	navigator.wakeLock.request('screen').then(function (lock) {
		gateWakeLock = lock
		lock.addEventListener('release', function () { gateWakeLock = null })
	}).catch(function () { /* not supported / denied */ })
}

function releaseWakeLock() {
	if (gateWakeLock) {
		gateWakeLock.release().catch(function () {})
		gateWakeLock = null
	}
}

document.addEventListener('visibilitychange', function () {
	var gate = document.getElementById('gate-dialog')
	if (document.visibilityState === 'visible' && gate && gate.open) requestWakeLock()
})

/* -------------------------------------------------------------------------
   Print sheet
   ------------------------------------------------------------------------- */

function printPass() {
	if (!textIn) {
		toast('Fill in the pass details first')
		return
	}
	var sheet = document.getElementById('print-sheet')
	if (!sheet) return
	var meta = passMeta()

	sheet.replaceChildren()
	var card = document.createElement('article')
	card.className = 'print-card'

	var top = document.createElement('div')
	top.className = 'print-top'
	var route = document.createElement('p')
	route.className = 'print-route'
	route.textContent = (meta.route[0] || '—') + ' → ' + (meta.route[1] || '—')
	top.appendChild(route)
	var brand = document.createElement('p')
	brand.className = 'print-brand'
	brand.textContent = 'Passnivo'
	top.appendChild(brand)
	card.appendChild(top)

	var who = document.createElement('p')
	who.className = 'print-name'
	who.textContent = meta.name || '—'
	card.appendChild(who)

	var grid = document.createElement('dl')
	grid.className = 'print-meta'
	var metaRows = [['Flight', meta.flight], ['Seat', meta.seat], ['Date', meta.date], ['Class', meta.cabin]]
	if (meta.departure) metaRows.push(['Departure', meta.departure])
	if (meta.arrival) metaRows.push(['Arrival', meta.arrival])
	metaRows.forEach(function (pair) {
		var dt = document.createElement('dt')
		dt.textContent = pair[0]
		var dd = document.createElement('dd')
		dd.textContent = pair[1] || '—'
		grid.appendChild(dt)
		grid.appendChild(dd)
	})
	card.appendChild(grid)

	var qrwrap = document.createElement('div')
	qrwrap.className = 'print-qr'
	var img = document.createElement('img')
	img.src = document.getElementById('theimg2').src
	img.alt = 'Boarding pass barcode'
	qrwrap.appendChild(img)
	card.appendChild(qrwrap)

	var raw = document.createElement('p')
	raw.className = 'print-raw'
	raw.textContent = textIn
	card.appendChild(raw)

	sheet.appendChild(card)

	document.body.classList.add('printing')
	window.print()
}

window.addEventListener('afterprint', function () {
	document.body.classList.remove('printing')
})

/* -------------------------------------------------------------------------
   Share
   ------------------------------------------------------------------------- */

function copyText(text, message) {
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(text).then(function () {
			toast(message || 'Copied')
		}).catch(function () {
			toast('Copy blocked by the browser')
		})
		return
	}
	toast('Clipboard unavailable')
}

function sharePass() {
	if (!textIn) {
		toast('Fill in the pass details first')
		return
	}
	var meta = passMeta()
	var link = document.getElementById('bookmark')
	var url = link ? new URL(link.getAttribute('href') || '', location.href).href : location.href
	var title = 'Boarding pass ' + (meta.route[0] || '') + ' → ' + (meta.route[1] || '')
	var canvas = document.getElementById('theimg3')

	function shareUrl() {
		navigator.share({ title: title, text: meta.flight + ' · ' + meta.date, url: url })
			.then(function () {})
			.catch(function (err) {
				if (err && err.name === 'AbortError') return
				copyText(url, 'Permalink copied')
			})
	}

	if (!navigator.share) {
		copyText(url, 'Permalink copied')
		return
	}

	if (canvas && canvas.toBlob && navigator.canShare) {
		canvas.toBlob(function (blob) {
			var file = null
			try {
				file = new File([blob], 'boarding-pass.png', { type: 'image/png' })
			} catch (e) { file = null }
			if (file && navigator.canShare({ files: [file] })) {
				navigator.share({ files: [file], title: title, text: title })
					.then(function () {})
					.catch(function (err) {
						if (err && err.name === 'AbortError') return
						shareUrl()
					})
			} else {
				shareUrl()
			}
		}, 'image/png')
		return
	}

	shareUrl()
}

/* -------------------------------------------------------------------------
   Keyboard shortcuts
   ------------------------------------------------------------------------- */

function openShortcutsDialog() {
	openHelpDialog()
}

function closeShortcutsDialog() {
	closeHelpDialog()
}

function isTypingTarget(target) {
	if (!target) return false
	var tag = target.tagName
	return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

document.addEventListener('keydown', function (event) {
	var mod = event.metaKey || event.ctrlKey
	var key = String(event.key || '').toLowerCase()

	if (mod && event.shiftKey && key === 's') {
		event.preventDefault()
		if (typeof openCameraScanner === 'function') openCameraScanner()
		return
	}
	if (mod && event.shiftKey && key === 'p') {
		event.preventDefault()
		printPass()
		return
	}
	if (mod && !event.shiftKey && key === 's') {
		event.preventDefault()
		saveQRAsImage()
		return
	}
	if (isTypingTarget(event.target)) return
	if (key === '?') {
		event.preventDefault()
		openShortcutsDialog()
	}
})
