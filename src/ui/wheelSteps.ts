/** Distance in pixels that makes the first step of a trackpad's scroll. */
const STEP_PX = 50;
/** A pause this long between wheel events ends a scroll, and drops the distance left over from it. */
const IDLE_MS = 300;
/** After a step, a scroll that goes on makes the next one only this much later and further. */
const NEXT_STEP_MS = 400;
const NEXT_STEP_PX = 150;
/** This many events in a row, none larger than the one before and ending this much smaller, are a flick dying away. */
const FADING_EVENTS = 5;
const FADED = 0.8;
/** What `wheelDeltaY` counts for one notch of a mouse wheel, in every browser engine and system. */
const NOTCH = 120;

/** What the steps need of a wheel event. `wheelDeltaY` is not in the standard, but Chromium and WebKit have it. */
export type WheelInput = Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'timeStamp' | 'ctrlKey'> & { wheelDeltaY?: number };

/**
 * Turns wheel events into steps of a week: 1 down, -1 up, 0 for none. A notch of a mouse wheel is a
 * step, however fast they come. A trackpad sends many small events instead, and after a flick goes on
 * sending ever smaller ones for a second or more. Those do not count, and a step needs time and
 * distance since the last one: a flick moves a week or two, whatever its force, while fingers that
 * keep moving keep the calendar going. Ctrl with the wheel is a zoom, or a pinch, and never a step.
 */
export function createWheelSteps(): (evt: WheelInput) => -1 | 0 | 1 {
	let distance = 0;
	let lastSign = 0;
	let lastEvent = -Infinity;
	let lastStep = -Infinity;
	/** The scroll under way has an event no notch makes, so one that looks like a notch by chance is not. */
	let trackpad = false;
	/** How far a notch goes in the scroll under way; every notch of a mouse goes as far. */
	let notchPx: number | null = null;
	/** The size of the last event, of the last one larger than the one before it, and how many came since. */
	let size = 0;
	let top = 0;
	let since = 0;
	return (evt) => {
		if (evt.ctrlKey || evt.deltaY === 0) return 0;
		const sign = evt.deltaY > 0 ? 1 : -1;
		const paused = evt.timeStamp - lastEvent > IDLE_MS;
		if (paused) {
			trackpad = false;
			notchPx = null;
			size = 0;
		}
		if (paused || sign !== lastSign) {
			distance = 0;
			lastStep = -Infinity;
		}
		lastEvent = evt.timeStamp;
		lastSign = sign;
		const px = pxPerNotch(evt);
		if (px === null || (notchPx !== null && Math.abs(px - notchPx) > 1)) trackpad = true;
		if (!trackpad) {
			notchPx = px;
			lastStep = evt.timeStamp;
			return sign;
		}
		const last = size;
		size = Math.abs(evt.deltaY);
		if (size > last) {
			top = size;
			since = 0;
		} else {
			since++;
		}
		if (since >= FADING_EVENTS && size < top * FADED) {
			distance = 0;
			return 0;
		}
		distance += evt.deltaY;
		const enough = lastStep === -Infinity
			? Math.abs(distance) >= STEP_PX
			: evt.timeStamp - lastStep >= NEXT_STEP_MS && Math.abs(distance) >= NEXT_STEP_PX;
		if (!enough) return 0;
		distance = 0;
		lastStep = evt.timeStamp;
		return sign;
	};
}

/** How far one notch of the mouse wheel went, or null when the event is not whole notches. Line and page units are never a trackpad's. */
function pxPerNotch({ deltaY, deltaMode, wheelDeltaY }: WheelInput): number | null {
	if (deltaMode !== 0) return 0;
	if (!wheelDeltaY || wheelDeltaY % NOTCH !== 0) return null;
	return Math.abs((deltaY * NOTCH) / wheelDeltaY);
}
