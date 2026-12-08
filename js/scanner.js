"use strict"

const BarcodeScanner = (() => {
	let worker = null
	let nextId = 0
	const pending = new Map()

	function getWorker() {
		if (worker) return worker
		worker = new Worker('./js/scan-worker.js')
		worker.onmessage = (e) => {
			const { id, text, error } = e.data
			const p = pending.get(id)
			if (!p) return
			pending.delete(id)
			error ? p.reject(new Error(error)) : p.resolve(text)
		}
		worker.onerror = (e) => {
			pending.forEach(p => p.reject(new Error(e.message || 'Scanner failed to load')))
			pending.clear()
		}
		return worker
	}

	function decode(input, source, transfer) {
		const id = nextId++
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject })
			getWorker().postMessage({ id, input, source }, transfer || [])
		})
	}

	const NATIVE_FORMATS = ['aztec', 'pdf417', 'qr_code', 'data_matrix']
	let nativeDetector

	// BarcodeDetector is backed by ML Kit on Android and Apple Vision on macOS, and beats zxing on tilted codes there.
	async function getNativeDetector() {
		if (nativeDetector !== undefined) return nativeDetector
		nativeDetector = null
		try {
			if ('BarcodeDetector' in window) {
				const supported = await BarcodeDetector.getSupportedFormats()
				const formats = NATIVE_FORMATS.filter(f => supported.includes(f))
				if (formats.length) nativeDetector = new BarcodeDetector({ formats })
			}
		} catch (e) {
			nativeDetector = null
		}
		return nativeDetector
	}

	async function detectNative(source) {
		const detector = await getNativeDetector()
		if (!detector) return null
		try {
			const codes = await detector.detect(source)
			return codes.length ? codes[0].rawValue : null
		} catch (e) {
			return null
		}
	}

	// zxing only tries 90° rotations and PDF417 fails beyond roughly ±4° of tilt, so tilts get explicit retries.
	function drawVariant(target, targetCtx, source, sourceW, sourceH, crop, angle, maxSide) {
		const sw = Math.round(sourceW * crop)
		const sh = Math.round(sourceH * crop)
		const sx = Math.round((sourceW - sw) / 2)
		const sy = Math.round((sourceH - sh) / 2)
		const scale = Math.min(1, maxSide / Math.max(sw, sh))
		const dw = Math.round(sw * scale)
		const dh = Math.round(sh * scale)
		if (target.width !== dw || target.height !== dh) {
			target.width = dw
			target.height = dh
		}
		targetCtx.save()
		if (angle) {
			targetCtx.fillStyle = '#fff'
			targetCtx.fillRect(0, 0, dw, dh)
			targetCtx.translate(dw / 2, dh / 2)
			targetCtx.rotate(angle * Math.PI / 180)
			targetCtx.translate(-dw / 2, -dh / 2)
		}
		targetCtx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh)
		targetCtx.restore()
		return targetCtx.getImageData(0, 0, dw, dh)
	}

	async function decodeFile(blob) {
		const [direct, native] = await Promise.all([decode(blob, 'file'), createImageBitmap(blob).then(detectNative).catch(() => null)])
		if (direct || native) return direct || native

		const bitmap = await createImageBitmap(blob)
		const c = document.createElement('canvas')
		const cctx = c.getContext('2d', { willReadFrequently: true })
		for (const angle of [4, -4, 8, -8, 12, -12, 16, -16]) {
			const img = drawVariant(c, cctx, bitmap, bitmap.width, bitmap.height, 1, angle, 2400)
			const text = await decode(img, 'file', [img.data.buffer])
			if (text) return text
		}
		return null
	}

	// --- Camera ---

	const MAX_SIDE = 1920
	let stream = null
	let track = null
	let video = null
	let canvas = null
	let ctx = null
	let running = false
	let frame = 0
	let deviceIds = []
	let deviceIndex = -1
	let onDetected = null
	let ui = {}

	async function openStream(deviceId) {
		const constraints = {
			width: { ideal: 1920 },
			height: { ideal: 1080 },
			frameRate: { ideal: 30 }
		}
		if (deviceId) constraints.deviceId = { exact: deviceId }
		else constraints.facingMode = { ideal: 'environment' }
		return navigator.mediaDevices.getUserMedia({ audio: false, video: constraints })
	}

	async function applyTrackFeatures() {
		const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}
		const advanced = []
		if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous'))
			advanced.push({ focusMode: 'continuous' })
		if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous'))
			advanced.push({ exposureMode: 'continuous' })
		if (advanced.length) await track.applyConstraints({ advanced }).catch(() => {})

		ui.torch.classList.toggle('hide', !caps.torch)
		ui.torch.classList.remove('active')

		if (caps.zoom && caps.zoom.max > caps.zoom.min) {
			ui.zoom.min = caps.zoom.min
			ui.zoom.max = Math.min(caps.zoom.max, 8)
			ui.zoom.step = caps.zoom.step || 0.1
			ui.zoom.value = track.getSettings().zoom || caps.zoom.min
			ui.zoomWrap.classList.remove('hide')
		} else {
			ui.zoomWrap.classList.add('hide')
		}
	}

	async function listCameras() {
		const devices = await navigator.mediaDevices.enumerateDevices()
		const cams = devices.filter(d => d.kind === 'videoinput')
		deviceIds = cams.map(d => d.deviceId).filter(Boolean)
		const current = track.getSettings().deviceId
		deviceIndex = deviceIds.indexOf(current)
		ui.switchCam.classList.toggle('hide', deviceIds.length < 2)
	}

	function stopStream() {
		if (stream) stream.getTracks().forEach(t => t.stop())
		stream = null
		track = null
	}

	async function useStream(s) {
		stopStream()
		stream = s
		track = stream.getVideoTracks()[0]
		video.srcObject = stream
		await video.play()
		await applyTrackFeatures()
	}

	// Cycle full frame and a native-resolution centre crop (for small, distant codes) at a few tilt angles.
	const VARIANTS = [[1, 0], [0.6, 0], [1, 4], [1, -4], [0.6, 4], [0.6, -4], [1, 8], [1, -8], [0.6, 8], [0.6, -8], [1, 12], [1, -12]]

	function grab() {
		const vw = video.videoWidth
		const vh = video.videoHeight
		if (!vw || !vh) return null
		const [crop, angle] = VARIANTS[frame++ % VARIANTS.length]
		return drawVariant(canvas, ctx, video, vw, vh, crop, angle, MAX_SIDE)
	}

	function schedule() {
		if (!running) return
		if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick)
		else requestAnimationFrame(tick)
	}

	async function tick() {
		if (!running) return
		const img = grab()
		if (!img) return schedule()
		try {
			const [zxingText, nativeText] = await Promise.all([
				decode(img, 'camera', [img.data.buffer]).catch(() => null),
				detectNative(video)
			])
			const text = zxingText || nativeText
			if (running && text) {
				if (navigator.vibrate) navigator.vibrate(80)
				const cb = onDetected
				stop()
				cb(text)
				return
			}
		} catch (e) {
			console.warn('Frame decode failed', e)
		}
		schedule()
	}

	async function start(elements, callback) {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
			throw new Error('Camera access needs HTTPS and a browser that supports it.')
		ui = elements
		video = elements.video
		canvas = canvas || document.createElement('canvas')
		ctx = ctx || canvas.getContext('2d', { willReadFrequently: true })
		onDetected = callback
		getWorker()

		await useStream(await openStream())
		await listCameras().catch(() => {})
		running = true
		frame = 0
		schedule()
	}

	async function switchCamera() {
		if (deviceIds.length < 2) return
		deviceIndex = (deviceIndex + 1) % deviceIds.length
		await useStream(await openStream(deviceIds[deviceIndex]))
	}

	async function toggleTorch() {
		if (!track) return
		const on = !ui.torch.classList.contains('active')
		await track.applyConstraints({ advanced: [{ torch: on }] })
		ui.torch.classList.toggle('active', on)
	}

	function setZoom(value) {
		if (track) track.applyConstraints({ advanced: [{ zoom: Number(value) }] }).catch(() => {})
	}

	function stop() {
		running = false
		stopStream()
		if (video) video.srcObject = null
	}

	function isRunning() {
		return running
	}

	return { decodeFile, start, stop, isRunning, switchCamera, toggleTorch, setZoom }
})()
