"use strict"

/*
 * Airport / airline code autocomplete for the From, To and Airline fields.
 * Data comes bundled in js/data/codes.js, so it works offline.
 */
var PassnivoSuggest = (function () {
	var configs = [
		{ id: 'fromEd', kind: 'airport' },
		{ id: 'toEd', kind: 'airport' },
		{ id: 'fOpEd', kind: 'airline' }
	]
	var LIMIT = 8

	var state = {
		active: null,
		items: [],
		index: -1,
		suppress: false
	}

	function codes() {
		return window.PASSNIVO_CODES || { airports: [], airlines: [] }
	}

	function upper(value) {
		return String(value == null ? '' : value).trim().toUpperCase()
	}

	function scoreAirport(entry, query) {
		var code = entry[0]
		var city = (entry[1] || '').toUpperCase()
		var name = (entry[2] || '').toUpperCase()
		if (code === query) return 0
		if (code.indexOf(query) === 0) return 1
		if (city.indexOf(query) === 0) return 2
		if (name.indexOf(query) === 0) return 3
		if (city.indexOf(query) > 0) return 4
		if (name.indexOf(query) > 0) return 5
		return -1
	}

	function scoreAirline(entry, query) {
		var code = entry[0]
		var name = (entry[1] || '').toUpperCase()
		if (code === query) return 0
		if (code.indexOf(query) === 0) return 1
		if (name.indexOf(query) === 0) return 2
		if (name.indexOf(query) > 0) return 3
		return -1
	}

	function matches(cfg, query) {
		var list = cfg.kind === 'airline' ? codes().airlines : codes().airports
		var score = cfg.kind === 'airline' ? scoreAirline : scoreAirport
		var hits = []
		for (var i = 0; i < list.length; i++) {
			var rank = score(list[i], query)
			if (rank < 0) continue
			hits.push({ rank: rank, entry: list[i] })
			if (hits.length > 400) break
		}
		hits.sort(function (a, b) { return a.rank - b.rank })
		return hits.slice(0, LIMIT).map(function (hit) { return hit.entry })
	}

	function makeList(cfg) {
		var field = document.getElementById(cfg.id).closest('.field')
		var list = document.createElement('div')
		list.className = 'suggest'
		list.hidden = true
		list.setAttribute('role', 'listbox')
		list.setAttribute('aria-label', cfg.kind === 'airline' ? 'Airlines' : 'Airports')
		list.addEventListener('mousedown', function (event) { event.preventDefault() })
		field.appendChild(list)
		cfg.element = list
		return list
	}

	function render(cfg) {
		var input = document.getElementById(cfg.id)
		var query = upper(input.value)
		var list = cfg.element

		if (!query || query.length < 1) {
			hide(cfg)
			return
		}

		var results = matches(cfg, query)
		if (!results.length) {
			hide(cfg)
			return
		}

		state.active = cfg
		state.items = results
		state.index = -1
		list.replaceChildren()

		results.forEach(function (entry, index) {
			var item = document.createElement('button')
			item.type = 'button'
			item.className = 'suggest-item'
			item.setAttribute('role', 'option')

			var code = document.createElement('span')
			code.className = 'suggest-code'
			code.textContent = entry[0]

			var text = document.createElement('span')
			text.className = 'suggest-text'
			var title = document.createElement('span')
			title.className = 'suggest-title'
			var detail = document.createElement('span')
			detail.className = 'suggest-detail'

			if (cfg.kind === 'airline') {
				title.textContent = entry[1]
				detail.textContent = 'Airline'
			} else {
				title.textContent = entry[1] || entry[2]
				detail.textContent = [entry[2] !== entry[1] ? entry[2] : '', entry[3]].filter(Boolean).join(' · ')
			}

			text.appendChild(title)
			text.appendChild(detail)
			item.appendChild(code)
			item.appendChild(text)

			item.addEventListener('click', function () {
				choose(cfg, entry[0])
			})
			item.addEventListener('mousemove', function () {
				setIndex(cfg, index)
			})

			list.appendChild(item)
		})

		list.hidden = false
	}

	function setIndex(cfg, index) {
		state.index = index
		var items = cfg.element.querySelectorAll('.suggest-item')
		Array.prototype.forEach.call(items, function (item, i) {
			item.classList.toggle('is-active', i === index)
			item.setAttribute('aria-selected', i === index ? 'true' : 'false')
		})
		if (index >= 0 && items[index]) items[index].scrollIntoView({ block: 'nearest' })
	}

	function choose(cfg, code) {
		var input = document.getElementById(cfg.id)
		state.suppress = true
		input.value = code
		input.dispatchEvent(new Event('input', { bubbles: true }))
		state.suppress = false
		hide(cfg)
		input.focus()
	}

	function hide(cfg) {
		if (cfg && cfg.element) {
			cfg.element.hidden = true
			cfg.element.replaceChildren()
		}
		state.active = null
		state.items = []
		state.index = -1
	}

	function hideAll() {
		configs.forEach(hide)
	}

	function move(cfg, delta) {
		if (!state.items.length) return
		var next = state.index + delta
		if (next < 0) next = state.items.length - 1
		if (next >= state.items.length) next = 0
		setIndex(cfg, next)
	}

	function attach(cfg) {
		var input = document.getElementById(cfg.id)
		if (!input) return
		makeList(cfg)

		input.setAttribute('autocomplete', 'off')
		input.setAttribute('spellcheck', 'false')
		input.setAttribute('aria-autocomplete', 'list')

		input.addEventListener('input', function () {
			if (state.suppress) return
			render(cfg)
		})

		input.addEventListener('keydown', function (event) {
			if (state.active !== cfg || cfg.element.hidden) {
				if (event.key === 'ArrowDown') {
					render(cfg)
					if (state.items.length) {
						event.preventDefault()
						setIndex(cfg, 0)
					}
				}
				return
			}
			if (event.key === 'ArrowDown') { event.preventDefault(); move(cfg, 1) }
			else if (event.key === 'ArrowUp') { event.preventDefault(); move(cfg, -1) }
			else if (event.key === 'Enter' || event.key === 'Tab') {
				var pick = state.index >= 0 ? state.items[state.index] : state.items[0]
				if (pick) {
					event.preventDefault()
					choose(cfg, pick[0])
				} else {
					hide(cfg)
				}
			} else if (event.key === 'Escape') {
				event.preventDefault()
				hide(cfg)
			}
		})

		input.addEventListener('blur', function () {
			setTimeout(function () { hide(cfg) }, 120)
		})

		input.addEventListener('focus', function () {
			if (input.value.trim()) render(cfg)
		})
	}

	document.addEventListener('click', function (event) {
		if (event.target.closest('.suggest')) return
		var isField = configs.some(function (cfg) {
			var input = document.getElementById(cfg.id)
			return input && input.contains(event.target)
		})
		if (!isField) hideAll()
	})

	window.addEventListener('resize', hideAll)

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', function () { configs.forEach(attach) })
	} else {
		configs.forEach(attach)
	}

	return { hide: hideAll }
})()
