// CustomEvent doesn’t show up until IE 11 and Safari 10. Fortunately a simple polyfill pushes support back to any IE 9.
(function () {
	if ( typeof window.CustomEvent === "function" ) return false;
	function CustomEvent ( event, params ) {
		params = params || { bubbles: false, cancelable: false, detail: undefined };
		let evt = document.createEvent( 'CustomEvent' );
		evt.initCustomEvent( event, params.bubbles, params.cancelable, params.detail );
		return evt;
	}
	CustomEvent.prototype = window.Event.prototype;
	window.CustomEvent = CustomEvent;
})();
// End old browsers support

//
// window.onfocus = function() {
// 	focused = true;
// };
// window.onblur = function() {
// 	focused = false;
// };

// Utilisation d'une sorte de namespace en JS
collabTrack = {};
(function(o) {
	// lang par défaut, les valeurs son ecrasées lors du chargement de la page en fonction de la langue
	o.langs = {
		Saved:"Saved",
		errorAjaxCall:"Call ajax error",
		CloseDialog:"Close",
		errorAjaxCallDisconnected:"You are disconnected",
	};

	o.debugMode = true;
	o.newToken = '';
	o.calling = false;

	/**
	 * Default conf, values are overwritten when the page is loaded according to the configuration transmitted.
	 * @type {{}}
	 */
	o.config = {
		interfaceUrl: false,
		token: false, // to set at init
		elementid: 0,
		elementtype: '',
		edit: 0,
		pingWait : 30,
		// Wait between two pings without the real time service (the setting of the module)
		pingWaitFallback: 10,
		// The server tells the presences by the real time service: the ping is a heartbeat only
		realtime: 0
	};

	/**
	 * function to call on document ready
	 */
	o.init = function (config = {}, langs= {}){

		if(config && typeof config === 'object'){
			o.config = Object.assign(o.config, config);
		}

		o.newToken = o.config.token;

		if(langs && typeof langs === 'object'){
			o.langs = Object.assign(o.langs, langs);
		}

		o.executeHook('collabTrackInit');


		o.ping();
		// Until the tool of the real time service is known (end of the page): the usual rhythm
		o.setPingWait(o.config.realtime ? o.config.pingWaitFallback : o.config.pingWait);

		// Page closed (or put in the cache of the browser): the others see the departure at once
		window.addEventListener('pagehide', function () {
			o.unloadCall();
		});
		window.addEventListener('pageshow', function (e) {
			if (e.persisted) {
				o.ping();
			}
		});

		// The tool Dolibarr.tools.realtime is defined at the end of the page
		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', o.listenRealtime);
		} else {
			o.listenRealtime();
		}
	}

	/**
	 * @param {number} seconds Wait between two pings
	 */
	o.setPingWait = function (seconds) {
		clearInterval(o.pingInterval);
		o.pingInterval = setInterval(()=>{
			o.ping();
		}, Math.max(5, parseInt(seconds) || 10) * 1000);
	}

	/**
	 * With the real time service (module Real time, or the core later): arrivals, editions and departures of the
	 * others come as events, the ping is only a heartbeat. Without it (or when it is turned off), the usual ping.
	 */
	o.listenRealtime = function () {
		const RT = window.Dolibarr && Dolibarr.tools ? Dolibarr.tools.realtime : null;
		if (!o.config.realtime || !RT || RT.status() === 'standard') {
			return;
		}
		o.setPingWait(o.config.pingWait);
		RT.on('collabtrack', 'presence', o.onPresence);
		// Events were lost: the list is read again
		RT.on('collabtrack', 'reset', () => o.ping());
		if (typeof Dolibarr.on === 'function') {
			Dolibarr.on('realtime:status', (e) => {
				const status = e && e.detail ? e.detail.status : (e ? e.status : '');
				// Turned off by the administrator meanwhile: back to the usual rhythm
				if (status === 'standard') {
					o.setPingWait(o.config.pingWaitFallback);
				}
			});
		}
	}

	/**
	 * Event « presence » of the real time service: {el, id, u, s: 'in' | 'edit' | 'out'} (numbers and codes only)
	 */
	o.onPresence = function (event) {
		const d = event && event.data ? event.data : {};
		if (d.el !== o.config.elementtype || parseInt(d.id) !== parseInt(o.config.elementid)) {
			return;
		}
		const user = o.userOf(parseInt(d.u));
		if (d.s === 'out') {
			if (user) {
				o.displayUsers(o.users.filter(u => u !== user));
			}
			return;
		}
		if (user) {
			// Reading or editing: the pencil and its ring follow at once
			user.edit = d.s === 'edit' ? 1 : 0;
			o.displayUsers(o.users);
			return;
		}
		// Someone new: his name and his photo come with the list (rights checked by the server)
		o.pingSoon();
	}

	/** One ping for several events close together */
	o.pingSoon = function () {
		clearTimeout(o.pingSoonTimer);
		o.pingSoonTimer = setTimeout(() => o.ping(), 200);
	}

	o.unloadCall = function() {
		if (!navigator.sendBeacon) {
			return;
		}
		let fd = new FormData();
		fd.append('action', 'unping');
		fd.append('token', o.newToken);
		fd.append('data[elementid]', o.config.elementid);
		fd.append('data[elementtype]', o.config.elementtype);
		navigator.sendBeacon(o.config.interfaceUrl, fd);
	}

	/**
	 * Send user ping
	 */
	o.ping = function (){

		// Avoid multiple call
		if(o.calling ) { //|| !document.hasFocus()
			return;
		}

		o.calling = true;
		o.callInterface('ping', {
			elementid:  o.config.elementid,
			elementtype: o.config.elementtype,
			edit:  o.config.edit,
		}, (response)=>{
			o.calling = false;
			if (response.result > 0) {
				if(typeof response.data != undefined && response.data != null
					&& typeof response.data.users != undefined && response.data.users != null){
					o.displayUsers(response.data.users);
				}
			}
		},()=>{
			o.calling = false;
		});
	}

	/** Portraits shown in the block, the others counted in « +N » */
	o.maxShown = 5;
	/** Users present, as the server gave them (name, photo, state, arrival) */
	o.users = [];

	/** DoliTalk on the page: a click on a portrait opens the direct conversation */
	o.talk = function () {
		const T = window.Dolibarr && Dolibarr.tools ? Dolibarr.tools.talk : null;
		return T && typeof T.openWith === 'function' ? T : null;
	}

	const SVG_DOC = '<svg class="collab-doc" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V9h5.5L13 3.5zM8 13h8v1.6H8V13zm0 3.4h8V18H8v-1.6z"/></svg>';
	const SVG_PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.3V21h3.7L17.8 9.9l-3.7-3.7L3 17.3zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7L20.7 7z"/></svg>';
	const SVG_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>';

	/**
	 * The block of the people present: a grip with the picto of a document (never mistaken for the portraits of the
	 * messaging), the portraits, « +N ». Built once, then updated: an arrival does not restart the others.
	 */
	o.block = function () {
		let box = document.getElementById('collab-user-connected');
		if (box) {
			return box;
		}
		box = document.createElement('div');
		box.id = 'collab-user-connected';
		box.setAttribute('role', 'group');
		box.setAttribute('aria-label', o.langs.OnThisCard || '');
		box.hidden = true;
		const grip = document.createElement('span');
		grip.className = 'collab-grip';
		grip.setAttribute('aria-label', o.langs.Move || '');
		grip.innerHTML = '<span class="collab-dots"></span>' + SVG_DOC;
		box.appendChild(grip);
		const list = document.createElement('span');
		list.className = 'collab-list';
		box.appendChild(list);
		const more = document.createElement('span');
		more.className = 'collab-more';
		more.tabIndex = 0;
		box.appendChild(more);
		document.body.appendChild(box);
		o.bindDrag(box, grip);
		o.bindTip(box);
		window.addEventListener('resize', () => o.place());
		// Portraits and counts of DoliTalk change: the block keeps clear of them, the unread marks follow
		document.addEventListener('dolitalk:unread', () => {
			o.marks();
			o.place();
		});
		// The bubble of DoliTalk (or another floating bubble) moved
		document.addEventListener('dolibarr:floating:changed', () => o.place());
		return box;
	}

	o.displayUsers = function (dataResults) {
		o.users = Array.isArray(dataResults) ? dataResults : [];
		const box = o.block();
		const list = box.querySelector('.collab-list');
		const ids = o.users.slice(0, o.maxShown).map(u => String(parseInt(u.userId)));
		// Gone: removed; still there: kept as they are (their animation is not played again)
		list.querySelectorAll('.collab-av').forEach(a => {
			if (!ids.includes(a.dataset.userId)) {
				a.remove();
			}
		});
		o.users.slice(0, o.maxShown).forEach((user, i) => {
			const id = String(parseInt(user.userId));
			let a = list.querySelector('.collab-av[data-user-id="' + id + '"]');
			if (!a) {
				a = document.createElement('span');
				a.className = 'collab-av';
				a.dataset.userId = id;
				a.innerHTML = (user.userImg || '') + '<span class="collab-pen">' + SVG_PEN + '<i></i></span><span class="collab-chat" hidden>' + SVG_CHAT + '</span>';
				a.addEventListener('click', () => o.write(id));
				a.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						o.write(id);
					}
				});
			}
			a.dataset.edit = parseInt(user.edit) > 0 ? '1' : '0';
			a.style.zIndex = String(o.maxShown - i);
			// Moved only when its rank changed: moving it would play its animation again
			if (list.children[i] !== a) {
				list.insertBefore(a, list.children[i] || null);
			}
		});
		const extra = o.users.length - o.maxShown;
		const more = box.querySelector('.collab-more');
		more.hidden = extra <= 0;
		more.textContent = extra > 0 ? '+' + extra : '';
		box.hidden = o.users.length === 0;
		o.marks();
		o.place();
	}

	/** Who still reads or edits, and the clicks to DoliTalk: on each portrait */
	o.marks = function () {
		const T = o.talk();
		document.querySelectorAll('#collab-user-connected .collab-av').forEach(a => {
			const user = o.userOf(a.dataset.userId);
			const editing = a.dataset.edit === '1';
			const chat = a.querySelector('.collab-chat');
			if (chat) {
				chat.hidden = !(T && typeof T.unreadFrom === 'function' && T.unreadFrom(a.dataset.userId) > 0);
			}
			a.classList.toggle('collab-clickable', !!T);
			a.tabIndex = 0;
			a.setAttribute('role', T ? 'button' : 'img');
			a.setAttribute('aria-label', (user ? user.userName : '') + ', ' + (editing ? o.langs.Editing : o.langs.Viewing));
		});
	}

	o.userOf = function (id) {
		return o.users.find(u => String(parseInt(u.userId)) === String(id)) || null;
	}

	/** A click on a portrait: his direct conversation in DoliTalk (its rights checked there) */
	o.write = function (id) {
		const T = o.talk();
		if (T) {
			o.hideTip();
			T.openWith(parseInt(id));
		}
	}

	/** Margin to the edges of the window, stuck to an edge when dropped this near, lined up with a floating button this near */
	const MARGIN = 8;
	const SNAP = 16;
	const ALIGN = 12;

	/** Height kept free at the top of the window: the top menu of Dolibarr (sticky), plus a small gap */
	o.topLimit = function () {
		const bar = document.getElementById('id-top');
		return bar && bar.offsetParent !== null ? bar.offsetHeight + 8 : 0;
	}

	/** Place kept by the user: anchored to a corner (v, h) with its distances to both edges (x, y), like DoliTalk */
	o.userPlace = function () {
		const p = o.config.place;
		if (!p || typeof p !== 'object') {
			return null;
		}
		// Old place (side, distance to the top): against that side, from the top
		if (p.side === 'left' || p.side === 'right') {
			return { v: 'top', h: p.side, x: MARGIN, y: parseInt(p.y) || 0 };
		}
		if ((p.v === 'top' || p.v === 'bottom') && (p.h === 'left' || p.h === 'right')) {
			return { v: p.v, h: p.h, x: parseInt(p.x) || 0, y: parseInt(p.y) || 0 };
		}
		return null;
	}

	/**
	 * Place of the block: the one chosen by the user (nearest corner and distances to its edges, so it follows the
	 * changes of size of the window), else on the left above the bubble of DoliTalk and its portraits. Never at the
	 * bottom right by default: the sticky buttons of Dolibarr are there.
	 */
	o.place = function () {
		const box = document.getElementById('collab-user-connected');
		if (!box || box.classList.contains('collab-dragging')) {
			return;
		}
		const p = o.userPlace();
		box.style.top = box.style.bottom = box.style.left = box.style.right = '';
		const h = box.offsetHeight || 46;
		if (p) {
			const w = box.offsetWidth || 120;
			const limit = o.topLimit();
			// Always on screen, whatever the size of the window; never under the top menu of Dolibarr
			const x = Math.max(0, Math.min(p.x, window.innerWidth - w - 4));
			const y = p.v === 'top' ? Math.max(limit, Math.min(p.y, window.innerHeight - h - 4)) : Math.max(0, Math.min(p.y, window.innerHeight - h - limit));
			// The style sheet places it at the bottom left: the other edges are undone here
			box.style.left = p.h === 'left' ? x + 'px' : 'auto';
			box.style.right = p.h === 'right' ? x + 'px' : 'auto';
			box.style.top = p.v === 'top' ? y + 'px' : 'auto';
			box.style.bottom = p.v === 'bottom' ? y + 'px' : 'auto';
			return;
		}
		box.style.left = MARGIN + 'px';
		let bottom = 18;
		const root = document.querySelector('.dolitalk-root');
		const btn = root ? root.querySelector('.dolitalk-button') : null;
		if (btn && !btn.getBoundingClientRect().width && o.lastBottom) {
			// The bubble of DoliTalk is hidden (its panel is open): the block stays where it was
			box.style.bottom = o.lastBottom + 'px';
			return;
		}
		if (btn) {
			const r = btn.getBoundingClientRect();
			// DoliTalk on the left at the bottom: above its bubble and its portraits
			if (r.width && r.left + r.width / 2 < window.innerWidth / 2 && r.top > window.innerHeight / 2) {
				let top = r.top;
				root.querySelectorAll('.dolitalk-heads:not([hidden]), .dolitalk-headb').forEach(el => {
					const rr = el.getBoundingClientRect();
					if (rr.height) {
						top = Math.min(top, rr.top);
					}
				});
				bottom = window.innerHeight - top + 10;
			}
		}
		o.lastBottom = bottom;
		box.style.bottom = bottom + 'px';
	}

	/** Floating buttons of the other modules (convention data-dol-floating, bubble of DoliTalk): to line up with */
	o.floatingRects = function () {
		const box = document.getElementById('collab-user-connected');
		const out = [];
		document.querySelectorAll('[data-dol-floating]').forEach(n => {
			if (box && (n === box || n.contains(box) || box.contains(n))) {
				return;
			}
			const btn = n.querySelector('.dolitalk-button') || n;
			const r = btn.getBoundingClientRect();
			if (r.width > 0 && r.width <= 160 && r.height <= 160) {
				out.push(r);
			}
		});
		return out;
	}

	/** Corner and distances of a position: nearest corner, lined up with the floating buttons nearby, else stuck to a near edge */
	o.placeFrom = function (r) {
		const v = r.top + r.height / 2 < window.innerHeight / 2 ? 'top' : 'bottom';
		const h = r.left + r.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
		let x = Math.round(h === 'left' ? r.left : window.innerWidth - r.right);
		let y = Math.round(v === 'top' ? r.top : window.innerHeight - r.bottom);
		let alignedX = false;
		o.floatingRects().forEach(f => {
			const fx = Math.round(h === 'left' ? f.left : window.innerWidth - f.right);
			if (!alignedX && Math.abs(fx - x) <= ALIGN) {
				x = fx;
				alignedX = true;
			}
		});
		if (!alignedX) {
			x = x < MARGIN + SNAP ? MARGIN : x;
		}
		const edge = v === 'top' ? Math.max(MARGIN, o.topLimit()) : MARGIN;
		y = y < edge + SNAP ? edge : y;
		return { v, h, x, y };
	}

	/** Marker of the corner the block will be anchored to, while it is dragged */
	o.cornerMark = function (p) {
		let mark = document.getElementById('collab-corner');
		if (!mark) {
			mark = document.createElement('div');
			mark.id = 'collab-corner';
			mark.setAttribute('aria-hidden', 'true');
			document.body.appendChild(mark);
		}
		mark.hidden = !p;
		if (p) {
			mark.className = 'collab-corner-' + p.v + '-' + p.h;
		}
	}

	/** Dragged by its grip: free while moving, then anchored to the nearest corner, kept for the user */
	o.bindDrag = function (box, grip) {
		let drag = null;
		grip.addEventListener('pointerdown', (e) => {
			const r = box.getBoundingClientRect();
			drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
			box.classList.add('collab-dragging');
			grip.setPointerCapture(e.pointerId);
			o.hideTip();
			e.preventDefault();
		});
		grip.addEventListener('pointermove', (e) => {
			if (!drag) {
				return;
			}
			const x = Math.max(4, Math.min(e.clientX - drag.dx, window.innerWidth - box.offsetWidth - 4));
			const y = Math.max(4, Math.min(e.clientY - drag.dy, window.innerHeight - box.offsetHeight - 4));
			box.style.right = box.style.bottom = 'auto';
			box.style.left = x + 'px';
			box.style.top = y + 'px';
			o.cornerMark(o.placeFrom(box.getBoundingClientRect()));
		});
		const drop = () => {
			if (!drag) {
				return;
			}
			drag = null;
			box.classList.remove('collab-dragging');
			o.cornerMark(null);
			o.config.place = o.placeFrom(box.getBoundingClientRect());
			o.place();
			o.callInterface('place', o.config.place, () => {}, () => {});
		};
		grip.addEventListener('pointerup', drop);
		grip.addEventListener('pointercancel', drop);
		// Double click on the grip: back to its place by default
		grip.addEventListener('dblclick', () => {
			o.config.place = null;
			o.place();
			o.callInterface('place', {}, () => {}, () => {});
		});
	}

	/** Help of a portrait, after a short wait: name, reading or editing, since when, DoliTalk */
	o.bindTip = function (box) {
		let timer = 0;
		const show = (a) => {
			clearTimeout(timer);
			timer = setTimeout(() => o.showTip(a), 350);
		};
		box.addEventListener('mouseover', (e) => {
			const a = e.target.closest('.collab-av, .collab-more');
			if (a) {
				show(a);
			}
		});
		box.addEventListener('mouseleave', () => {
			clearTimeout(timer);
			o.hideTip();
		});
		box.addEventListener('focusin', (e) => {
			const a = e.target.closest('.collab-av, .collab-more');
			if (a) {
				show(a);
			}
		});
		box.addEventListener('focusout', () => {
			clearTimeout(timer);
			o.hideTip();
		});
	}

	o.showTip = function (a) {
		let tip = document.getElementById('collab-tip');
		if (!tip) {
			tip = document.createElement('div');
			tip.id = 'collab-tip';
			tip.setAttribute('role', 'tooltip');
			document.body.appendChild(tip);
		}
		tip.textContent = '';
		const line = (text, cls) => {
			const d = document.createElement('div');
			d.className = cls || '';
			d.textContent = text;
			tip.appendChild(d);
		};
		if (a.classList.contains('collab-more')) {
			// The ones counted in « +N »
			o.users.slice(o.maxShown).forEach(u => line(u.userName, 'collab-tip-name'));
		} else {
			const user = o.userOf(a.dataset.userId);
			if (!user) {
				return;
			}
			const editing = a.dataset.edit === '1';
			line(user.userName, 'collab-tip-name');
			line(editing ? o.langs.Editing : o.langs.Viewing, editing ? 'collab-tip-edit' : 'collab-tip-view');
			if (user.sinceLabel) {
				line(String(o.langs.Since || '%s').replace('%s', user.sinceLabel));
			}
			const T = o.talk();
			if (T) {
				if (typeof T.unreadFrom === 'function' && T.unreadFrom(a.dataset.userId) > 0) {
					line(o.langs.Unread, 'collab-tip-unread');
				}
				line(o.langs.WriteTo, 'collab-tip-go');
			}
		}
		tip.hidden = false;
		const r = a.getBoundingClientRect();
		const left = Math.max(8, Math.min(r.left, window.innerWidth - tip.offsetWidth - 8));
		const above = r.top - tip.offsetHeight - 10;
		tip.style.left = left + 'px';
		tip.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
	}

	o.hideTip = function () {
		const tip = document.getElementById('collab-tip');
		if (tip) {
			tip.hidden = true;
		}
	}

	/**
	 * Permet la déclaration de hook en js permettant aux autres modules de ce plug
	 * @param hookName
	 * @param paramsObject
	 * @returns {boolean}
	 *
	 * Usage exemple :
	 *  # Hook declaration
	 *  o.executeHook('MyHook', {
	 * 		message: 'There was a problem creating your account.'
	 * })
	 *
	 * # Hook usage in another module
	 * window.addEventListener('MyHook', function (e){
	 * 		alert(e.params.message);
	 * 		let o = e.detail.psLiveEdit;
	 * });
	 */
	o.executeHook = function (hookName, paramsObject = {}) {

		if (!(typeof hookName === 'string') && !(hookName instanceof String) || hookName.length === 0 ){
			return false;
		}

		if(paramsObject && typeof paramsObject !== 'object'){
			return false;
		}

		if(o.debugMode){
			console.log("collabTrack call hook : " + hookName);
		}

		// Assign default params
		let params = {
			'collabTrack': o // give global object each times
		};
		params = Object.assign(params, paramsObject);

		// Create a new event
		const event = new CustomEvent(hookName,  {
			"detail":params
		});

		// Dispatch the event// We are dispatching your custom event here.
		window.dispatchEvent(event);

		return true;
	};

	/**
	 * @param url
	 * @param action
	 * @param sendData
	 * @param successCallBackFunction
	 * @param errorCallBackFunction
	 * @param alwaysCallBackFunction
	 * @returns {Promise<object>}
	 */
	o.callInterface = async function (action, sendData = {}, successCallBackFunction = ()=>{}, errorCallBackFunction = ()=>{}, alwaysCallBackFunction = ()=>{}){
		let ajaxData = {
			'data': sendData,
			'token': o.newToken,
			'action': action,
		};
		return new Promise((resolve, reject) => {
			$.ajax({
				method: 'POST',
				url: o.config.interfaceUrl,
				dataType: 'json',
				data: ajaxData
			}).done( function (response) {

				if (typeof successCallBackFunction === 'function') {
					successCallBackFunction(response);
				} else {
					console.error('Callback function invalide');
				}

				if (response.newToken !== undefined) {
					o.newToken = response.newToken;
				}

				if (response.msg.length > 0) {
					o.setEventMessage(response.msg, response.result > 0); // , response.result == 0 ? true : false
				}

				resolve(response);
			}).fail(function (err) {

				if (typeof errorCallBackFunction === 'function') {
					errorCallBackFunction(err);
				} else {
					console.error('Error Callback function invalid');
				}

				if (err.responseText.length > 0) {

					// detect login page in case of just disconnected
					let loginPage = $(err.responseText).find('[name="actionlogin"]');
					if (loginPage !== undefined && loginPage.val() === 'login') {
						o.setEventMessage(o.langs.errorAjaxCallDisconnected, false);

						setTimeout(function () {
							location.reload();
						}, 2000);

					} else {
						o.setEventMessage(o.langs.errorAjaxCall, false);
					}
				} else {
					o.setEventMessage(o.langs.errorAjaxCall, false);
				}

				reject(err);
			}).always(function () {
				if (typeof alwaysCallBackFunction === 'function') {
					alwaysCallBackFunction();
				}
			});
		});
	}

	/**
	 *
	 * @param {string} msg
	 * @param {boolean} status
	 * @param {boolean} sticky
	 */
	o.setEventMessage = function (msg, status = true, sticky = false){

		let jnotifyConf = {
			delay: 1500                               // the default time to show each notification (in milliseconds)
			, type : 'error'
			, sticky: sticky                             // determines if the message should be considered "sticky" (user must manually close notification)
			, closeLabel: "&times;"                     // the HTML to use for the "Close" link
			, showClose: true                           // determines if the "Close" link should be shown if notification is also sticky
			, fadeSpeed: 150                           // the speed to fade messages out (in milliseconds)
			, slideSpeed: 250                           // the speed used to slide messages out (in milliseconds)
		}

		if(msg.length > 0){
			if(status){
				jnotifyConf.type = '';
				$.jnotify(msg, jnotifyConf);
			}
			else{
				$.jnotify(msg, jnotifyConf);
			}
		}
		else{
			$.jnotify('ErrorMessageEmpty', jnotifyConf);
		}
	}
})(collabTrack);
