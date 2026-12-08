"use strict"

/*
 * Passnivo pickers — replaces the native date/time inputs with an on-brand
 * calendar and time popover. The underlying <input type="date|time"> stays in
 * the DOM (hidden) as the source of truth, so every existing form path, share
 * link and test that reads its value keeps working.
 */

var PassnivoPickers = (function () {
	var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
		'July', 'August', 'September', 'October', 'November', 'December']
	var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
		'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
	var WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
	var PAD = function (n) { return (n < 10 ? '0' : '') + n }
	var ICONS = {
		date: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8 13h2M12 13h2M16 13h2M8 17h2M12 17h2"/></svg>',
		time: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'
	}

	var triggers = {}
	var popover = null
	var openField = null
	var view = { year: 0, month: 0 }

	/* ---------------------------------------------------------------------
	   Small helpers
	   --------------------------------------------------------------------- */

	function el(tag, className, text) {
		var node = document.createElement(tag)
		if (className) node.className = className
		if (text != null) node.textContent = text
		return node
	}

	function pad2(value) {
		return String(value).padStart(2, '0')
	}

	function todayIso() {
		var now = new Date()
		return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate())
	}

	function parseDate(iso) {
		var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''))
		if (!match) return null
		return { year: +match[1], month: +match[2] - 1, day: +match[3] }
	}

	function dateDisplay(iso) {
		var parts = parseDate(iso)
		if (!parts) return ''
		return parts.day + ' ' + MONTHS_SHORT[parts.month] + ' ' + parts.year
	}

	function clockDisplay(value) {
		var match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''))
		if (!match) return ''
		return pad2(+match[1] % 24) + ':' + match[2]
	}

	function setInputValue(input, value) {
		if (input.value === value) return
		input.value = value
		input.dispatchEvent(new Event('input', { bubbles: true }))
		input.dispatchEvent(new Event('change', { bubbles: true }))
	}

	function clearChildren(node) {
		while (node.firstChild) node.removeChild(node.firstChild)
	}

	/* ---------------------------------------------------------------------
	   Trigger buttons
	   --------------------------------------------------------------------- */

	function enhance(id, kind, label) {
		var input = document.getElementById(id)
		if (!input || input.dataset.pickerReady === '1') return
		input.dataset.pickerReady = '1'
		input.classList.add('picker-native')
		input.setAttribute('tabindex', '-1')
		input.setAttribute('aria-hidden', 'true')

		var trigger = el('button', 'picker-trigger')
		trigger.type = 'button'
		trigger.id = id + 'Trigger'
		trigger.setAttribute('aria-haspopup', 'dialog')
		trigger.setAttribute('aria-expanded', 'false')
		trigger.setAttribute('aria-label', label)

		var text = el('span', 'picker-text')
		var icon = el('span', 'picker-icon')
		icon.innerHTML = ICONS[kind]
		trigger.appendChild(text)
		trigger.appendChild(icon)

		input.parentNode.insertBefore(trigger, input.nextSibling)

		triggers[id] = { input: input, trigger: trigger, kind: kind, label: label, text: text }

		trigger.addEventListener('click', function (event) {
			event.preventDefault()
			event.stopPropagation()
			toggle(id)
		})
		refresh(id)
	}

	function refresh(id) {
		var entry = triggers[id]
		if (!entry) return
		var value = entry.input.value
		var display = ''
		if (entry.kind === 'date') display = dateDisplay(value)
		else display = clockDisplay(value)

		entry.text.textContent = display || (entry.kind === 'date' ? 'Choose date' : 'Set time')
		entry.trigger.classList.toggle('is-empty', !display)
		entry.trigger.setAttribute('aria-label', entry.label + (display ? ': ' + display : ''))
	}

	function refreshAll() {
		Object.keys(triggers).forEach(refresh)
	}

	/* ---------------------------------------------------------------------
	   Popover plumbing
	   --------------------------------------------------------------------- */

	function close(returnFocus) {
		if (!popover) return
		var wasOpen = openField
		document.removeEventListener('pointerdown', onOutsidePointer, true)
		window.removeEventListener('resize', onWindowChange)
		window.removeEventListener('scroll', onWindowChange, true)
		popover.classList.add('is-closing')
		var node = popover
		popover = null
		openField = null
		if (triggers[wasOpen]) triggers[wasOpen].trigger.setAttribute('aria-expanded', 'false')
		setTimeout(function () {
			if (node.parentNode) node.parentNode.removeChild(node)
		}, 160)
		if (returnFocus !== false && triggers[wasOpen]) triggers[wasOpen].trigger.focus()
	}

	function onOutsidePointer(event) {
		if (!popover) return
		if (popover.contains(event.target)) return
		if (openField && triggers[openField] && triggers[openField].trigger.contains(event.target)) return
		close(false)
	}

	function onWindowChange(event) {
		// Scrolling inside the hour/minute columns is expected; only close when
		// the page itself moves.
		if (event && event.type === 'scroll' && popover && event.target && popover.contains(event.target)) return
		close(false)
	}

	function place(trigger, node) {
		var rect = trigger.getBoundingClientRect()
		var width = node.offsetWidth || 292
		var height = node.offsetHeight || 320
		var margin = 8
		var left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin)
		var top = rect.bottom + 6
		if (top + height > window.innerHeight - margin && rect.top - height - 6 >= margin) {
			top = rect.top - height - 6
		}
		top = Math.max(margin, Math.min(top, window.innerHeight - height - margin))
		node.style.left = left + 'px'
		node.style.top = top + 'px'
	}

	function openPopover(id, node) {
		close(false)
		openField = id
		popover = node
		document.body.appendChild(node)
		place(triggers[id].trigger, node)
		triggers[id].trigger.setAttribute('aria-expanded', 'true')
		document.addEventListener('pointerdown', onOutsidePointer, true)
		window.addEventListener('resize', onWindowChange)
		window.addEventListener('scroll', onWindowChange, true)
		requestAnimationFrame(function () {
			node.classList.add('is-open')
			place(triggers[id].trigger, node)
		})
	}

	function toggle(id) {
		if (openField === id) {
			close()
			return
		}
		var entry = triggers[id]
		if (!entry) return
		if (entry.kind === 'date') openCalendar(id)
		else openTime(id)
	}

	/* ---------------------------------------------------------------------
	   Calendar
	   --------------------------------------------------------------------- */

	function openCalendar(id) {
		var entry = triggers[id]
		var selected = parseDate(entry.input.value)
		var now = new Date()
		view.year = selected ? selected.year : now.getFullYear()
		view.month = selected ? selected.month : now.getMonth()

		var node = el('div', 'picker-pop picker-calendar')
		node.setAttribute('role', 'dialog')
		node.setAttribute('aria-modal', 'false')
		node.setAttribute('aria-label', 'Choose a date')

		var head = el('div', 'picker-head')
		var prev = el('button', 'picker-nav')
		prev.type = 'button'
		prev.setAttribute('aria-label', 'Previous month')
		prev.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 8 12l6.5 7"/></svg>'
		var title = el('span', 'picker-title')
		var next = el('button', 'picker-nav')
		next.type = 'button'
		next.setAttribute('aria-label', 'Next month')
		next.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5 16 12l-6.5 7"/></svg>'
		head.appendChild(prev)
		head.appendChild(title)
		head.appendChild(next)
		node.appendChild(head)

		var weekdays = el('div', 'picker-weekdays')
		WEEKDAYS.forEach(function (day) {
			weekdays.appendChild(el('span', 'picker-weekday', day))
		})
		node.appendChild(weekdays)

		var grid = el('div', 'picker-grid')
		grid.setAttribute('role', 'grid')
		node.appendChild(grid)

		var foot = el('div', 'picker-foot')
		var todayBtn = el('button', 'picker-link', 'Today')
		todayBtn.type = 'button'
		var doneBtn = el('button', 'picker-done', 'Done')
		doneBtn.type = 'button'
		foot.appendChild(todayBtn)
		foot.appendChild(doneBtn)
		node.appendChild(foot)

		function render() {
			title.textContent = MONTHS[view.month] + ' ' + view.year
			clearChildren(grid)
			var first = new Date(view.year, view.month, 1)
			var offset = (first.getDay() + 6) % 7
			var days = new Date(view.year, view.month + 1, 0).getDate()
			var today = todayIso()
			var selectedIso = entry.input.value

			for (var blank = 0; blank < offset; blank += 1) {
				grid.appendChild(el('span', 'picker-blank'))
			}
			for (var day = 1; day <= days; day += 1) {
				var iso = view.year + '-' + pad2(view.month + 1) + '-' + pad2(day)
				var cell = el('button', 'picker-day', String(day))
				cell.type = 'button'
				cell.dataset.date = iso
				cell.setAttribute('aria-label', day + ' ' + MONTHS[view.month] + ' ' + view.year)
				cell.tabIndex = iso === selectedIso ? 0 : -1
				if (iso === selectedIso) {
					cell.classList.add('is-selected')
					cell.setAttribute('aria-selected', 'true')
				} else if (iso === today) {
					cell.classList.add('is-today')
				}
				if (iso === today) cell.setAttribute('aria-current', 'date')
				grid.appendChild(cell)
			}
		}

		function focusSelected() {
			var target = grid.querySelector('.is-selected') ||
				grid.querySelector('[aria-current="date"]') ||
				grid.querySelector('.picker-day')
			if (target) target.focus({ preventScroll: true })
		}

		function moveFocus(cell, delta) {
			var cells = Array.prototype.slice.call(grid.querySelectorAll('.picker-day'))
			var index = cells.indexOf(cell)
			if (index < 0) return
			var nextCell = cells[index + delta]
			if (!nextCell) {
				// Step into the neighbouring month and land on the nearest day.
				view.month += delta > 0 ? 1 : -1
				if (view.month < 0) { view.month = 11; view.year -= 1 }
				if (view.month > 11) { view.month = 0; view.year += 1 }
				render()
				cells = Array.prototype.slice.call(grid.querySelectorAll('.picker-day'))
				nextCell = delta > 0 ? cells[0] : cells[cells.length - 1]
			}
			if (nextCell) {
				nextCell.tabIndex = 0
				nextCell.focus({ preventScroll: true })
			}
		}

		prev.addEventListener('click', function () {
			view.month -= 1
			if (view.month < 0) { view.month = 11; view.year -= 1 }
			render()
		})
		next.addEventListener('click', function () {
			view.month += 1
			if (view.month > 11) { view.month = 0; view.year += 1 }
			render()
		})
		todayBtn.addEventListener('click', function () {
			setInputValue(entry.input, todayIso())
			refresh(id)
			close()
		})
		doneBtn.addEventListener('click', function () { close() })

		grid.addEventListener('click', function (event) {
			var cell = event.target.closest('.picker-day')
			if (!cell) return
			setInputValue(entry.input, cell.dataset.date)
			refresh(id)
			close()
		})
		grid.addEventListener('keydown', function (event) {
			var cell = event.target.closest('.picker-day')
			if (!cell) return
			var delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
			if (delta == null) return
			event.preventDefault()
			moveFocus(cell, delta)
		})
		node.addEventListener('keydown', function (event) {
			if (event.key === 'Escape') {
				event.preventDefault()
				close()
			}
		})

		render()
		openPopover(id, node)
		focusSelected()
	}

	/* ---------------------------------------------------------------------
	   Clock
	   --------------------------------------------------------------------- */

	function openTime(id) {
		var entry = triggers[id]
		var current = /^(\d{1,2}):(\d{2})$/.exec(entry.input.value)
		var hour = current ? +current[1] : null
		var minute = current ? +current[2] : null

		var node = el('div', 'picker-pop picker-clock')
		node.setAttribute('role', 'dialog')
		node.setAttribute('aria-modal', 'false')
		node.setAttribute('aria-label', entry.label)

		var head = el('div', 'picker-head')
		head.appendChild(el('span', 'picker-title', entry.label))
		node.appendChild(head)

		var columns = el('div', 'picker-time-cols')
		var hourCol = el('div', 'picker-col')
		var minuteCol = el('div', 'picker-col')
		hourCol.appendChild(el('span', 'picker-col-label', 'Hour'))
		minuteCol.appendChild(el('span', 'picker-col-label', 'Minute'))
		var hourScroll = el('div', 'picker-scroll picker-hours')
		var minuteScroll = el('div', 'picker-scroll picker-minutes')
		hourCol.appendChild(hourScroll)
		minuteCol.appendChild(minuteScroll)
		columns.appendChild(hourCol)
		columns.appendChild(minuteCol)
		node.appendChild(columns)

		var foot = el('div', 'picker-foot')
		var clearBtn = el('button', 'picker-link picker-link-muted', 'Clear')
		clearBtn.type = 'button'
		var doneBtn = el('button', 'picker-done', 'Done')
		doneBtn.type = 'button'
		foot.appendChild(clearBtn)
		foot.appendChild(doneBtn)
		node.appendChild(foot)

		function apply(nextHour, nextMinute) {
			setInputValue(entry.input, pad2(nextHour) + ':' + pad2(nextMinute))
			refresh(id)
			paint()
		}

		function paint() {
			Array.prototype.forEach.call(hourScroll.children, function (button) {
				var active = hour != null && +button.dataset.hour === hour
				button.classList.toggle('is-selected', active)
				button.setAttribute('aria-pressed', active ? 'true' : 'false')
			})
			Array.prototype.forEach.call(minuteScroll.children, function (button) {
				var active = minute != null && +button.dataset.minute === minute
				button.classList.toggle('is-selected', active)
				button.setAttribute('aria-pressed', active ? 'true' : 'false')
			})
		}

		for (var h = 0; h < 24; h += 1) {
			(function (value) {
				var button = el('button', 'picker-time-btn', pad2(value))
				button.type = 'button'
				button.dataset.hour = String(value)
				button.setAttribute('aria-label', pad2(value) + ' hours')
				button.addEventListener('click', function () {
					hour = value
					if (minute == null) minute = 0
					apply(hour, minute)
				})
				hourScroll.appendChild(button)
			})(h)
		}
		for (var m = 0; m < 60; m += 1) {
			(function (value) {
				var button = el('button', 'picker-time-btn', ':' + pad2(value))
				button.type = 'button'
				button.dataset.minute = String(value)
				button.setAttribute('aria-label', pad2(value) + ' minutes')
				button.addEventListener('click', function () {
					minute = value
					if (hour == null) hour = 0
					apply(hour, minute)
				})
				minuteScroll.appendChild(button)
			})(m)
		}

		clearBtn.addEventListener('click', function () {
			setInputValue(entry.input, '')
			hour = null
			minute = null
			refresh(id)
			paint()
			close()
		})
		doneBtn.addEventListener('click', function () { close() })
		node.addEventListener('keydown', function (event) {
			if (event.key === 'Escape') {
				event.preventDefault()
				close()
			}
		})

		paint()
		openPopover(id, node)

		var selected = hourScroll.querySelector('.is-selected') ||
			minuteScroll.querySelector('.is-selected') ||
			hourScroll.querySelector('.picker-time-btn')
		if (selected) {
			selected.focus({ preventScroll: true })
			var activeHour = hourScroll.querySelector('.is-selected')
			var activeMinute = minuteScroll.querySelector('.is-selected')
			if (activeHour) hourScroll.scrollTop = Math.max(0, activeHour.offsetTop - 60)
			if (activeMinute) minuteScroll.scrollTop = Math.max(0, activeMinute.offsetTop - 60)
		}
	}

	/* ---------------------------------------------------------------------
	   Boot
	   --------------------------------------------------------------------- */

	function init() {
		enhance('dateEd', 'date', 'Date')
		enhance('depTimeEd', 'time', 'Departure time')
		enhance('arrTimeEd', 'time', 'Arrival time')
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init)
	} else {
		init()
	}

	return {
		init: init,
		refreshAll: refreshAll,
		refresh: refresh,
		open: toggle,
		close: close
	}
})()

window.PassnivoPickers = PassnivoPickers
