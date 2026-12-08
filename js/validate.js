"use strict"

/*
 * Inline field validation. The encoding engine reports field problems through
 * showFieldError(); this module renders them under the offending field (and
 * clears them again once the value fits). It also keeps the little character
 * counters for the name and booking reference.
 */
var PassnivoValidate = (function () {
	var LIMITS = {
		bookRef: { input: 'bookRefEd', max: 7 },
		from: { input: 'fromEd', max: 3 },
		to: { input: 'toEd', max: 3 },
		fOp: { input: 'fOpEd', max: 3 },
		fNum: { input: 'fNumEd', max: 5 },
		seat: { input: 'seatNumEd', max: 4 },
		seqNum: { input: 'seqNumEd', max: 4 }
	}
	var counters = {}

	function byId(id) {
		return document.getElementById(id)
	}

	function fieldFor(key) {
		if (key === 'name') {
			var last = byId('lastNameEd')
			return last && last.closest('.field')
		}
		var config = LIMITS[key]
		var input = config && byId(config.input)
		return input && input.closest('.field')
	}

	function inputsFor(key) {
		if (key === 'name') {
			return [byId('firstNameEd'), byId('lastNameEd')].filter(Boolean)
		}
		var config = LIMITS[key]
		var input = config && byId(config.input)
		return input ? [input] : []
	}

	function ensureError(key) {
		var existing = byId('field-error-' + key)
		if (existing) return existing
		var field = fieldFor(key)
		if (!field) return null
		var element = document.createElement('p')
		element.className = 'field-error'
		element.id = 'field-error-' + key
		element.setAttribute('role', 'alert')
		element.hidden = true
		field.appendChild(element)
		return element
	}

	function show(key, message) {
		var element = ensureError(key)
		if (!element) return
		element.textContent = message
		element.hidden = false
		inputsFor(key).forEach(function (input) {
			input.classList.add('is-invalid')
			input.setAttribute('aria-invalid', 'true')
		})
	}

	function clear(key) {
		var element = byId('field-error-' + key)
		if (element) {
			element.hidden = true
			element.textContent = ''
		}
		inputsFor(key).forEach(function (input) {
			input.classList.remove('is-invalid')
			input.removeAttribute('aria-invalid')
		})
	}

	function clearAll() {
		Object.keys(LIMITS).forEach(clear)
		clear('name')
	}

	function nameLength() {
		var first = (byId('firstNameEd') || {}).value || ''
		var last = (byId('lastNameEd') || {}).value || ''
		if (!first && !last) return 0
		return last.length + 1 + first.length
	}

	function makeCounter(className, parent) {
		var element = document.createElement('span')
		element.className = className
		element.setAttribute('aria-hidden', 'true')
		parent.appendChild(element)
		return element
	}

	function setupCounters() {
		var heading = byId('group-passenger')
		if (heading && !counters.name) {
			counters.name = makeCounter('field-counter', heading)
		}

		var bookingField = fieldFor('bookRef')
		if (bookingField && !counters.bookRef) {
			counters.bookRef = makeCounter('field-counter', bookingField)
		}
	}

	function refresh() {
		setupCounters()

		if (counters.name) {
			var total = nameLength()
			counters.name.textContent = total + ' / 20'
			counters.name.classList.toggle('is-over', total > 20)
			if (total <= 20) clear('name')
		}

		if (counters.bookRef) {
			var booking = (byId('bookRefEd') || {}).value || ''
			counters.bookRef.textContent = booking.length + ' / 7'
			counters.bookRef.classList.toggle('is-over', booking.length > 7)
		}

		Object.keys(LIMITS).forEach(function (key) {
			var input = byId(LIMITS[key].input)
			if (input && input.value.length <= LIMITS[key].max) clear(key)
		})
	}

	function bind() {
		Object.keys(LIMITS).forEach(function (key) {
			var input = byId(LIMITS[key].input)
			if (!input) return
			input.addEventListener('input', refresh)
		})
		;['firstNameEd', 'lastNameEd'].forEach(function (id) {
			var input = byId(id)
			if (input) input.addEventListener('input', refresh)
		})
		setupCounters()
		refresh()
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', bind)
	} else {
		bind()
	}

	return { show: show, clear: clear, clearAll: clearAll, refresh: refresh }
})()

/* Hook used by the encoding engine (frontend.js). */
function showFieldError(key, message) {
	PassnivoValidate.show(key, message)
}
