"use strict"

/*
 * Pass view — the screen shown after scanning/importing a pass, and when
 * opening one from "My passes".
 *
 * Adding to a wallet is the primary action; saving to My passes, editing,
 * sharing, gate mode and deleting are secondary.
 */

var activePass = null
var activePassIsSaved = false
var saveChoicePassId = null

/* -------------------------------------------------------------------------
   Open / close
   ------------------------------------------------------------------------- */

function openPassDetail(id) {
	var record = getSavedPass(id)
	if (!record) return
	showPassView(record, true)
}

function openImportedPass(record) {
	if (!record) return
	showPassView(record, false)
}

function showPassView(record, isSaved) {
	activePass = record
	activePassIsSaved = !!isSaved
	renderPassDetail(record)
	updateDetailChrome()
	showDialog('pass-detail')
	closePdMenu()
	loadWalletNote()
}

function closePassDetail() {
	closePdMenu()
	hideDialog('pass-detail')
	activePass = null
	activePassIsSaved = false
}

function currentDetailPass() {
	return activePass
}

function newPassId() {
	return (window.crypto && crypto.randomUUID)
		? crypto.randomUUID()
		: 'p' + Date.now() + '-' + Math.random().toString(16).slice(2)
}

/* -------------------------------------------------------------------------
   Rendering
   ------------------------------------------------------------------------- */

function barcodeSvgFor(record) {
	if (record.barcodeSvg) return record.barcodeSvg

	var savedText = textIn
	var svg = ''
	try {
		textIn = record.payload
		var format = parseInt(record.format, 10) || 0
		if (format === 2 && window.PassnivoQR) {
			svg = PassnivoQR.svg(record.payload, 8)
		} else {
			run(format, record.payload, 0, format === 1 ? 6 : 11)
			svg = textOut
		}
	} catch (e) {
		svg = ''
	} finally {
		textIn = savedText
	}

	if (svg) {
		record.barcodeSvg = svg
		PassStore.put(record).catch(function () { /* best-effort backfill */ })
	}
	return svg
}

function barcodeDataUrl(record) {
	var svg = barcodeSvgFor(record)
	if (!svg) return ''
	return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function nameForDisplay(raw) {
	var parts = String(raw || '').split('/')
	if (parts.length === 2) return (parts[1] + ' ' + parts[0]).trim()
	return String(raw || '').trim()
}

function airportLookup(code) {
	code = String(code || '').toUpperCase()
	var list = (window.PASSNIVO_CODES && window.PASSNIVO_CODES.airports) || []
	for (var i = 0; i < list.length; i++) {
		if (list[i][0] === code) return { city: list[i][1], name: list[i][2], country: list[i][3] }
	}
	return null
}

function airlineLookup(code) {
	code = String(code || '').toUpperCase()
	var list = (window.PASSNIVO_CODES && window.PASSNIVO_CODES.airlines) || []
	for (var i = 0; i < list.length; i++) {
		if (list[i][0] === code) return list[i][1]
	}
	return ''
}

function formatLabel(format) {
	return { 0: 'Aztec', 1: 'PDF417', 2: 'QR' }[parseInt(format, 10) || 0] || 'Aztec'
}

function cabinLabel(cls) {
	return { Y: 'Economy', C: 'Business', F: 'First' }[String(cls || '').toUpperCase()] || 'Economy'
}

function setTextById(id, value) {
	var el = document.getElementById(id)
	if (el) el.textContent = value
}

function renderPassDetail(record) {
	var parsed = parsePayload(record.payload) || {}
	var name = nameForDisplay(parsed['Passenger'] || record.name)
	var from = String(record.from || parsed['From'] || '').toUpperCase()
	var to = String(record.to || parsed['To'] || '').toUpperCase()
	var airlineCode = String(parsed['Airline'] || (record.flight || '').split(' ')[0] || '').toUpperCase()
	var flightNumber = String(parsed['Flight number'] || (record.flight || '').split(' ')[1] || '')
	var booking = String(record.bookRef || parsed['Booking reference'] || '').toUpperCase()
	var seat = String(record.seat || parsed['Seat'] || '').toUpperCase()
	var dateLabel = record.dateLabel || dayLabel(parsed['Day of year'])
	var cityFrom = airportLookup(from)
	var cityTo = airportLookup(to)

	setTextById('pd-route', (from || '—') + ' → ' + (to || '—'))
	setTextById('pd-passenger', name || '—')
	setTextById('pd-name', name || '—')
	setTextById('pd-date', dateLabel || '—')
	setTextById('pd-seat', seat || '—')
	setTextById('pd-airline-code', airlineCode || '--')
	setTextById('pd-flight', [airlineCode, flightNumber].filter(Boolean).join(' ') || '—')
	setTextById('pd-airline-name', airlineLookup(airlineCode) || 'Airline')
	setTextById('pd-from', from || '—')
	setTextById('pd-from-city', cityFrom ? cityFrom.city : '')
	setTextById('pd-to', to || '—')
	setTextById('pd-to-city', cityTo ? cityTo.city : '')
	setTextById('pd-booking-value', booking || '—')
	setTextById('pd-dep', clockText(record.depTime))
	setTextById('pd-arr', clockText(record.arrTime))
	setTextById('pd-from-flag', flagForAirport(from))
	setTextById('pd-to-flag', flagForAirport(to))

	var airlineLogo = document.getElementById('pd-airline-logo')
	var airlineMark = document.getElementById('pd-airline-mark')
	if (airlineLogo && airlineMark) {
		airlineMark.classList.remove('has-logo')
		var logoUrls = airlineLogoUrls(airlineCode)
		if (logoUrls.length) {
			var logoIndex = 0
			airlineLogo.onload = function () { airlineMark.classList.add('has-logo') }
			airlineLogo.onerror = function () {
				logoIndex += 1
				if (logoIndex < logoUrls.length) {
					airlineLogo.src = logoUrls[logoIndex]
					return
				}
				airlineMark.classList.remove('has-logo')
				airlineLogo.removeAttribute('src')
			}
			airlineLogo.src = logoUrls[0]
		} else {
			airlineLogo.removeAttribute('src')
		}
	}

	var qr = document.getElementById('pd-qr')
	if (qr) {
		var data = barcodeDataUrl(record)
		if (data) {
			qr.src = data
			qr.hidden = false
		} else {
			qr.hidden = true
		}
	}

	var chips = document.getElementById('pd-chips')
	if (chips) {
		chips.replaceChildren()
		;[
			['Class', cabinLabel(record.cls || parsed['Class'])],
			['Seq No', String(parsed['Sequence number'] || '').trim() || '—'],
			['Format', formatLabel(record.format)]
		].forEach(function (pair) {
			var chip = document.createElement('span')
			chip.className = 'pd-chip'
			var key = document.createElement('span')
			key.className = 'pd-chip-key'
			key.textContent = pair[0]
			var value = document.createElement('strong')
			value.textContent = pair[1]
			chip.appendChild(key)
			chip.appendChild(value)
			chips.appendChild(chip)
		})
	}

	setTextById('pd-saved', savedLine(record))
}

function savedLine(record) {
	if (!activePassIsSaved) return 'Scanned pass — not saved yet'
	var line = 'Saved ' + formatSavedDate(record.createdAt)
	if (record.updatedAt) line += ' · updated ' + formatSavedDate(record.updatedAt)
	return line
}

function dayLabel(dayOfYear) {
	var day = parseInt(dayOfYear, 10)
	if (!day) return ''
	var months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
	var when = new Date(new Date().getFullYear(), 0, day)
	return when.getDate() + ' ' + months[when.getMonth()]
}

function formatSavedDate(timestamp) {
	if (!timestamp) return '—'
	var when = new Date(timestamp)
	var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
	return when.getDate() + ' ' + months[when.getMonth()] + ' ' + when.getFullYear()
}

/* -------------------------------------------------------------------------
   Primary / secondary actions chrome
   ------------------------------------------------------------------------- */

function setHidden(id, hidden) {
	var el = document.getElementById(id)
	if (el) el.classList.toggle('hide', hidden)
}

function updateDetailChrome() {
	var secondary = document.getElementById('pd-secondary')
	if (secondary) secondary.textContent = activePassIsSaved ? 'Edit pass' : 'Save to My passes'

	// "Edit pass" lives in the ⋯ menu for a scanned pass (the footer's
	// secondary action saves it); a saved pass edits from the footer.
	setHidden('pd-menu-edit', activePassIsSaved)
	setHidden('pd-menu-scan', activePassIsSaved)
	setHidden('pd-menu-save-new', !activePassIsSaved)
	setHidden('pd-menu-delete', !activePassIsSaved)
}

function loadWalletNote() {
	var note = document.getElementById('pd-wallet-note')
	if (!note) return
	note.classList.add('hide')
	if (typeof fetchWalletStatus !== 'function') return
	fetchWalletStatus().then(function (status) {
		if (!activePass) return
		note.classList.toggle('hide', !!(status.apple || status.google))
		if (typeof refreshWalletLabels === 'function') refreshWalletLabels(status)
	})
}

function pdSecondaryAction() {
	if (!activePass) return
	if (activePassIsSaved) editPassFromDetail()
	else saveActivePassToApp()
}

function saveActivePassToApp() {
	if (!activePass) return
	var record = Object.assign({}, activePass)
	if (!record.id) record.id = newPassId()
	if (!record.createdAt) record.createdAt = Date.now()
	record.updatedAt = 0

	PassStore.put(record).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		activePass = record
		activePassIsSaved = true
		renderPassDetail(record)
		updateDetailChrome()
		toast('Saved to My passes')
	}).catch(function () {
		toast('Could not save the pass')
	})
}

/* -------------------------------------------------------------------------
   Menu actions
   ------------------------------------------------------------------------- */

function copyBookingRef() {
	var record = currentDetailPass()
	if (!record) return
	var value = String(record.bookRef || (parsePayload(record.payload) || {})['Booking reference'] || '').toUpperCase()
	if (!value) {
		toast('No booking reference on this pass')
		return
	}
	copyText(value, 'Booking reference copied')
}

function togglePdMenu() {
	var menu = document.getElementById('pd-menu')
	if (!menu) return
	menu.classList.toggle('hide')
}

function closePdMenu() {
	var menu = document.getElementById('pd-menu')
	if (menu) menu.classList.add('hide')
}

document.addEventListener('click', function (event) {
	if (event.target.closest('.pd-menu, [data-pd-menu-toggle]')) return
	closePdMenu()
})

function openGateFromDetail() {
	var record = currentDetailPass()
	if (!record) return
	var parsed = parsePayload(record.payload) || {}
	openGateMode({
		svg: barcodeDataUrl(record),
		from: String(record.from || parsed['From'] || '').toUpperCase(),
		to: String(record.to || parsed['To'] || '').toUpperCase(),
		name: nameForDisplay(parsed['Passenger'] || record.name),
		flight: [parsed['Airline'], parsed['Flight number']].filter(Boolean).join(' '),
		seat: String(record.seat || parsed['Seat'] || '').toUpperCase(),
		date: record.dateLabel || dayLabel(parsed['Day of year'])
	})
}

function shareFromDetail() {
	var record = currentDetailPass()
	if (!record) return
	var url = permalinkForRecord(record)
	var name = nameForDisplay((parsePayload(record.payload) || {})['Passenger'])
	var text = 'Boarding pass ' + (record.from || '') + ' → ' + (record.to || '')
	if (navigator.share) {
		navigator.share({ title: text, text: name, url: url }).catch(function (err) {
			if (err && err.name === 'AbortError') return
			copyText(url, 'Permalink copied')
		})
		return
	}
	copyText(url, 'Permalink copied')
}

function walletFromDetail() {
	var record = currentDetailPass()
	if (!record) return
	openWalletDialog(record)
}

function scanAnotherPass() {
	closePassDetail()
	if (typeof openCameraScanner === 'function') openCameraScanner()
}

function permalinkForRecord(record) {
	var parsed = parsePayload(record.payload) || {}
	var params = new URLSearchParams()
	;[
		['name', parsed['Passenger']],
		['fOp', parsed['Airline']],
		['fNum', parsed['Flight number']],
		['from', parsed['From']],
		['to', parsed['To']],
		['date', parsed['Day of year']],
		['seat', parsed['Seat']],
		['bookRef', parsed['Booking reference']],
		['seqNum', parsed['Sequence number']],
		['cls', parsed['Class']],
		['type', record.format],
		['dep', clockText(record.depTime)],
		['arr', clockText(record.arrTime)]
	].forEach(function (pair) {
		if (pair[1] != null && String(pair[1]).trim() !== '') params.set(pair[0], String(pair[1]).trim())
	})
	return location.origin + location.pathname + '?' + params.toString()
}

/* -------------------------------------------------------------------------
   Editing
   ------------------------------------------------------------------------- */

function startEditingPass(id) {
	var record = getSavedPass(id)
	if (!record) return
	hideDialog('passes-dialog')
	hideDialog('pass-detail')
	if (typeof openEditor === 'function') openEditor()

	if (!applyRecordToForm(record)) {
		toast('This saved pass could not be restored')
		return
	}

	editingPassId = id
	updateEditingBanner()
	toast('Editing saved pass — save changes or cancel')

	var fromInput = document.getElementById('fromEd')
	if (fromInput) {
		setTimeout(function () {
			fromInput.focus()
			fromInput.select()
		}, 200)
	}
}


function editPassFromDetail() {
	var record = currentDetailPass()
	if (!record) return

	if (activePassIsSaved) {
		startEditingPass(record.id)
		closePassDetail()
		return
	}

	// A scanned-but-unsaved pass: open the editor on its fields.
	closePassDetail()
	openEditor()
	if (!applyRecordToForm(record)) toast('Could not load the pass into the editor')
}

function savePassAsNewFromDetail() {
	var record = currentDetailPass()
	if (!record) return
	var copy = Object.assign({}, record, {
		id: newPassId(),
		createdAt: Date.now(),
		updatedAt: 0
	})
	PassStore.put(copy).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		openPassDetail(copy.id)
		toast('Saved as a new pass')
	}).catch(function () {
		toast('Could not save a copy')
	})
}

function deletePassFromDetail() {
	var record = currentDetailPass()
	if (!record || !activePassIsSaved) return
	if (!window.confirm('Delete this saved pass from this device?')) return
	PassStore.remove(record.id).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		if (editingPassId === record.id) {
			editingPassId = null
			updateEditingBanner()
		}
		closePassDetail()
		toast('Pass deleted')
	}).catch(function () {
		toast('Could not delete the pass')
	})
}

/* -------------------------------------------------------------------------
   Overwrite / save-as-new choice while editing a saved pass
   ------------------------------------------------------------------------- */

function openSaveChoice() {
	var record = getSavedPass(editingPassId)
	if (!record) {
		toast('This saved pass no longer exists')
		return
	}
	saveChoicePassId = record.id
	setTextById('save-choice-text', 'This pass is already in My passes (' +
		(record.bookRef || '') + '). Save your changes over it, or keep them as a new pass?')
	showDialog('save-choice-dialog')
}

function closeSaveChoice() {
	hideDialog('save-choice-dialog')
	saveChoicePassId = null
}

function overwriteEditedPass() {
	var id = saveChoicePassId || editingPassId
	if (!id) {
		closeSaveChoice()
		return
	}
	var record = getSavedPass(id)
	if (!record) {
		toast('This saved pass no longer exists')
		closeSaveChoice()
		return
	}

	var updated = currentPassRecord()
	updated.id = record.id
	updated.createdAt = record.createdAt
	updated.updatedAt = Date.now()

	PassStore.put(updated).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		closeSaveChoice()
		editingPassId = null
		updateEditingBanner()
		toast('Saved pass updated')
		openPassDetail(updated.id)
	}).catch(function () {
		toast('Could not update the pass')
	})
}

function saveEditedPassAsNew() {
	var updated = currentPassRecord()
	updated.id = newPassId()
	updated.createdAt = Date.now()
	updated.updatedAt = 0

	PassStore.put(updated).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		closeSaveChoice()
		editingPassId = null
		updateEditingBanner()
		toast('Saved as a new pass')
		openPassDetail(updated.id)
	}).catch(function () {
		toast('Could not save the pass')
	})
}

/* Keep state in sync when the dialogs are dismissed with Esc or a click. */
document.addEventListener('DOMContentLoaded', function () {
	var detail = document.getElementById('pass-detail')
	if (detail) detail.addEventListener('close', function () {
		activePass = null
		activePassIsSaved = false
		closePdMenu()
	})
	var choice = document.getElementById('save-choice-dialog')
	if (choice) choice.addEventListener('close', function () {
		saveChoicePassId = null
	})
})
