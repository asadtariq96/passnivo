"use strict"

/*
 * "My passes" — boarding passes saved in the app itself.
 *
 * Records live in IndexedDB so they survive reloads and work offline. Each
 * record keeps the raw barcode payload (enough to rebuild the form exactly),
 * the barcode format and a small QR thumbnail for the list.
 */

var PassStore = (function () {
	// Kept from the Passgen era so passes already saved on devices stay put.
	var DB_NAME = 'passgen'
	var STORE = 'passes'
	var dbPromise = null

	function openDb() {
		if (dbPromise) return dbPromise
		dbPromise = new Promise(function (resolve, reject) {
			if (!('indexedDB' in window)) {
				reject(new Error('IndexedDB unavailable'))
				return
			}
			var request = indexedDB.open(DB_NAME, 1)
			request.onupgradeneeded = function () {
				var db = request.result
				if (!db.objectStoreNames.contains(STORE)) {
					var store = db.createObjectStore(STORE, { keyPath: 'id' })
					store.createIndex('createdAt', 'createdAt')
				}
			}
			request.onsuccess = function () { resolve(request.result) }
			request.onerror = function () { reject(request.error) }
		})
		return dbPromise
	}

	function withStore(mode, run) {
		return openDb().then(function (db) {
			return new Promise(function (resolve, reject) {
				var tx = db.transaction(STORE, mode)
				var store = tx.objectStore(STORE)
				var result
				try {
					result = run(store)
				} catch (e) {
					reject(e)
					return
				}
				tx.oncomplete = function () { resolve(result) }
				tx.onerror = function () { reject(tx.error) }
				tx.onabort = function () { reject(tx.error) }
			})
		})
	}

	function all() {
		return withStore('readonly', function (store) {
			var out = []
			store.openCursor().onsuccess = function (event) {
				var cursor = event.target.result
				if (!cursor) return
				out.push(cursor.value)
				cursor.continue()
			}
			return out
		}).then(function (list) {
			return list.sort(function (a, b) { return b.createdAt - a.createdAt })
		})
	}

	function put(record) {
		return withStore('readwrite', function (store) {
			store.put(record)
			return record
		})
	}

	function remove(id) {
		return withStore('readwrite', function (store) {
			store.delete(id)
		})
	}

	function clear() {
		return withStore('readwrite', function (store) {
			store.clear()
		})
	}

	return { all: all, put: put, remove: remove, clear: clear }
})()

var savedPassesCache = []

/* -------------------------------------------------------------------------
   Small DOM helpers
   ------------------------------------------------------------------------- */

function passEl(tag, className, text) {
	var node = document.createElement(tag)
	if (className) node.className = className
	if (text != null) node.textContent = text
	return node
}

function showModal(id) {
	var dialog = document.getElementById(id)
	if (!dialog) return
	if (typeof dialog.showModal === 'function') dialog.showModal()
	else dialog.setAttribute('open', '')
}

function hideModal(id) {
	var dialog = document.getElementById(id)
	if (!dialog) return
	closeDialogAnimated(dialog)
}

/* -------------------------------------------------------------------------
   Saving the current pass
   ------------------------------------------------------------------------- */

function makePassThumbnail() {
	var source = document.getElementById('theimg3')
	if (!source || !source.width || !source.height) return ''
	var side = 128
	var canvas = document.createElement('canvas')
	canvas.width = side
	canvas.height = side
	var ctx = canvas.getContext('2d')
	ctx.fillStyle = '#ffffff'
	ctx.fillRect(0, 0, side, side)
	var scale = Math.min(side / source.width, side / source.height)
	var w = Math.round(source.width * scale)
	var h = Math.round(source.height * scale)
	ctx.drawImage(source, Math.round((side - w) / 2), Math.round((side - h) / 2), w, h)
	return canvas.toDataURL('image/png')
}

function currentPassRecord() {
	var formatSelect = document.getElementById('codeTypeSel')
	var dateInput = document.getElementById('dateEd')
	var name = String(fields.name || '').trim()
	if (name === '/') name = ''

	return {
		id: (window.crypto && crypto.randomUUID)
			? crypto.randomUUID()
			: 'p' + Date.now() + '-' + Math.random().toString(16).slice(2),
		createdAt: Date.now(),
		updatedAt: 0,
		barcodeSvg: typeof textOut === 'string' ? textOut : '',
		payload: textIn,
		format: formatSelect ? parseInt(formatSelect.value, 10) || 0 : 0,
		name: name.replace('/', ' / '),
		bookRef: String(fields.bookRef || '').trim().toUpperCase(),
		from: String(fields.from || '').trim().toUpperCase(),
		to: String(fields.to || '').trim().toUpperCase(),
		flight: [fields.fOp, fields.fNum].filter(Boolean).join(' ').trim().toUpperCase(),
		seat: String(fields.seat || '').trim().toUpperCase(),
		dateLabel: typeof formatDateLabel === 'function'
			? formatDateLabel(dateInput && dateInput.value)
			: '',
		cls: fields.cls || 'Y',
		depTime: clockText(fields.depTime),
		arrTime: clockText(fields.arrTime),
		thumb: makePassThumbnail()
	}
}

function saveCurrentPass() {
	if (!textIn || textIn.length < 20) {
		toast('Nothing to save yet — fill in the pass first')
		return
	}
	if (editingPassId) {
		openSaveChoice()
		return
	}
	if (savedPassesCache.some(function (p) { return p.payload === textIn })) {
		toast('This pass is already in My passes')
		return
	}

	var record = currentPassRecord()
	PassStore.put(record).then(function () {
		return refreshPassesBadge()
	}).then(function () {
		renderPassesList(savedPassesCache)
		toast('Saved to My passes')
	}).catch(function () {
		toast('Could not save the pass on this device')
	})
}

/* -------------------------------------------------------------------------
   Listing / loading / deleting
   ------------------------------------------------------------------------- */

function refreshPassesBadge() {
	return PassStore.all().then(function (list) {
		savedPassesCache = list
		var badge = document.getElementById('passes-count')
		var button = document.getElementById('passes-btn')
		if (badge) {
			badge.textContent = String(list.length)
			badge.classList.toggle('hide', list.length === 0)
		}
		var homeBadge = document.getElementById('passes-count-home')
		if (homeBadge) {
			homeBadge.textContent = String(list.length)
			homeBadge.classList.toggle('hide', list.length === 0)
		}
		if (button) {
			button.setAttribute('title', list.length
				? list.length + ' saved pass' + (list.length === 1 ? '' : 'es')
				: 'No saved passes yet')
		}
		return list
	}).catch(function () {
		return []
	})
}

function openPassesDialog() {
	renderPassesList(savedPassesCache)
	showModal('passes-dialog')
	refreshPassesBadge().then(function (list) {
		renderPassesList(list)
	})
}

function closePassesDialog() {
	hideModal('passes-dialog')
}

function renderPassesList(list) {
	var host = document.getElementById('passes-list')
	var foot = document.getElementById('passes-foot')
	if (!host) return

	host.replaceChildren()

	if (!list.length) {
		var empty = passEl('div', 'passes-empty')
		empty.appendChild(passEl('span', 'passes-empty-icon', '▢'))
		empty.appendChild(passEl('p', 'passes-empty-title', 'No saved passes yet'))
		empty.appendChild(passEl('p', 'passes-empty-text', 'Fill in a pass and tap “Save pass”. It stays on this device and works offline.'))
		host.appendChild(empty)
		if (foot) foot.classList.add('hide')
		return
	}
	if (foot) foot.classList.remove('hide')

	var groups = []
	var index = {}
	list.forEach(function (record) {
		var key = [record.bookRef || '', record.name || ''].join('|')
		if (!index[key]) {
			index[key] = { label: [record.bookRef, record.name].filter(Boolean).join(' · '), items: [] }
			groups.push(index[key])
		}
		index[key].items.push(record)
	})

	groups.forEach(function (group) {
		var heading = passEl('p', 'pass-trip')
		heading.appendChild(passEl('span', 'pass-trip-label', group.label || 'Saved pass'))
		if (group.items.length > 1) {
			heading.appendChild(passEl('span', 'pass-trip-count', group.items.length + ' legs'))
		}
		host.appendChild(heading)

		group.items.forEach(function (record) {
		var item = passEl('div', 'pass-item')

		var open = passEl('button', 'pass-item-open')
		open.type = 'button'
		open.setAttribute('aria-label', 'Load pass ' + (record.from || '') + ' to ' + (record.to || ''))
		open.addEventListener('click', function () { openPassDetail(record.id) })

		if (record.thumb) {
			var thumb = passEl('img', 'pass-thumb')
			thumb.src = record.thumb
			thumb.alt = ''
			open.appendChild(thumb)
		}

		var text = passEl('span', 'pass-item-text')
		var fromFlag = flagForAirport(record.from)
		var toFlag = flagForAirport(record.to)
		var route = passEl('span', 'pass-item-route',
			(fromFlag ? fromFlag + ' ' : '') + (record.from || '—') +
			' → ' + (toFlag ? toFlag + ' ' : '') + (record.to || '—'))
		text.appendChild(route)

		var timeBits = clockText(record.depTime)
			? clockText(record.depTime) + (clockText(record.arrTime) ? '–' + clockText(record.arrTime) : '')
			: ''
		var metaBits = [record.flight, record.seat, record.dateLabel, timeBits].filter(Boolean)
		text.appendChild(passEl('span', 'pass-item-meta', metaBits.join(' · ')))
		if (record.name) text.appendChild(passEl('span', 'pass-item-sub', record.name))
		open.appendChild(text)
		item.appendChild(open)

		var del = passEl('button', 'icon-btn pass-item-del')
		del.type = 'button'
		del.setAttribute('aria-label', 'Delete saved pass')
		del.title = 'Delete'
		del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7m-8 0 .8 12.5h8.4L17 7"/><path d="M10 11v5M14 11v5"/></svg>'
		del.addEventListener('click', function () { deleteSavedPass(record.id) })
		item.appendChild(del)

		var next = passEl('button', 'icon-btn pass-item-next')
		next.type = 'button'
		next.setAttribute('aria-label', 'Start the next leg from this pass')
		next.title = 'Next leg'
		next.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 7l5 5-5 5"/></svg>'
		next.addEventListener('click', function () { nextLegFromPass(record.id) })
		item.appendChild(next)

		host.appendChild(item)
		})
	})
}

/* -------------------------------------------------------------------------
   Editing a saved pass (overwrite / save as new)
   ------------------------------------------------------------------------- */

var editingPassId = null

function getSavedPass(id) {
	return savedPassesCache.filter(function (p) { return p.id === id })[0] || null
}

function applyRecordToForm(record) {
	if (!record || !parseBarcodeText(record.payload)) return false
	var formatValue = parseInt(record.format, 10)
	if (formatValue === 0 || formatValue === 1 || formatValue === 2) setCodeType(String(formatValue))
	fields.depTime = clockText(record.depTime)
	fields.arrTime = clockText(record.arrTime)
	var depInput = document.getElementById('depTimeEd')
	var arrInput = document.getElementById('arrTimeEd')
	if (depInput) depInput.value = fields.depTime
	if (arrInput) arrInput.value = fields.arrTime
	format()
	return true
}

function setSaveButtonLabel(text) {
	var label = document.getElementById('save-pass-label')
	if (label) label.textContent = text
}

function updateEditingBanner() {
	var banner = document.getElementById('editing-banner')
	if (!editingPassId) {
		if (banner) banner.classList.add('hide')
		setSaveButtonLabel('Save to app')
		return
	}
	var record = getSavedPass(editingPassId)
	if (banner) banner.classList.remove('hide')
	var summary = document.getElementById('editing-summary')
	if (summary) {
		summary.textContent = record
			? [record.bookRef, (record.from || '') + ' → ' + (record.to || '')].filter(Boolean).join(' · ')
			: ''
	}
	setSaveButtonLabel('Save changes')
}

function cancelEditPass() {
	if (!editingPassId) return
	var record = getSavedPass(editingPassId)
	editingPassId = null
	if (record) applyRecordToForm(record)
	updateEditingBanner()
	toast('Edit cancelled')
}

function loadSavedPass(id) {
	var record = savedPassesCache.filter(function (p) { return p.id === id })[0]
	if (!record) return
	closePassesDialog()

	if (!parseBarcodeText(record.payload)) {
		toast('This saved pass could not be restored')
		return
	}
	if (record.format === 0 || record.format === 1 || record.format === 2) {
		setCodeType(String(record.format))
	}
	toast('Pass loaded')
}

function deleteSavedPass(id) {
	PassStore.remove(id).then(function () {
		return refreshPassesBadge()
	}).then(function (list) {
		renderPassesList(list)
		toast('Pass removed')
	}).catch(function () {
		toast('Could not remove the pass')
	})
}

function nextLegFromPass(id) {
	var record = getSavedPass(id)
	if (!record) return
	closePassesDialog()
	if (typeof openEditor === 'function') openEditor()
	editingPassId = null
	updateEditingBanner()

	if (!parseBarcodeText(record.payload)) {
		toast('This saved pass could not be read')
		return
	}

	// Keep the passenger, booking reference and date; blank the leg itself.
	fields.from = ''
	fields.to = ''
	fields.fOp = ''
	fields.fNum = ''
	fields.seat = ''
	format()
	setCodeType(String(record.format === 1 ? 1 : record.format === 2 ? 2 : 0))

	var fromInput = document.getElementById('fromEd')
	if (fromInput) {
		fromInput.focus()
		fromInput.select()
	}
	toast('Now enter the next leg')
}

function clearSavedPasses() {
	if (!savedPassesCache.length) return
	if (!window.confirm('Delete all saved passes from this device?')) return
	PassStore.clear().then(function () {
		return refreshPassesBadge()
	}).then(function (list) {
		renderPassesList(list)
		toast('All saved passes removed')
	}).catch(function () {
		toast('Could not clear saved passes')
	})
}

/* Hydrate the counter once the page is ready. */
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', function () { refreshPassesBadge() })
} else {
	refreshPassesBadge()
}
