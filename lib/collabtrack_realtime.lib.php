<?php
/* Copyright (C) 2026		John BOTELLA
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * \file    lib/collabtrack_realtime.lib.php
 * \ingroup collabtrack
 * \brief   Link with the shared real time service (module Real time, or the core module later), when it is there
 */

/**
 * The real time service listens (mode « Fast » or « Instant »). Its PHP contract is loaded from module_parts['realtime'],
 * without knowing which module provides it (the core one first). Without it, CollabTrack keeps its own ping.
 *
 * @param bool $forget Read the settings again (tests)
 * @return bool
 */
function collabtrackRealtimeActive($forget = false)
{
	global $conf;

	static $active = null;
	if ($active !== null && !$forget) {
		return $active;
	}
	$parts = isset($conf->modules_parts['realtime']) && is_array($conf->modules_parts['realtime']) ? $conf->modules_parts['realtime'] : array();
	$path = isset($parts['realtime']) ? $parts['realtime'] : reset($parts);
	$active = $path && dol_include_once($path) && function_exists('realtimeIsActive') && function_exists('realtimePublish') && realtimeIsActive();

	return $active;
}

/**
 * Seconds a presence stays valid without ping: the setting, at least 120 with the real time service (the ping is
 * then only a heartbeat, every 60 seconds)
 *
 * @return int
 */
function collabtrackPresenceOffset()
{
	$offset = getDolGlobalInt('COLLABTRACK_PING_OFFSET', 60);

	return collabtrackRealtimeActive() ? max(120, $offset) : $offset;
}

/**
 * Seconds between two pings of the browser: the setting, 60 with the real time service (heartbeat only)
 *
 * @return int
 */
function collabtrackPingWait()
{
	return collabtrackRealtimeActive() ? 60 : max(5, getDolGlobalInt('COLLABTRACK_PING_WAIT', 10));
}

/**
 * Place of the block of the people present chosen by the user: corner it is anchored to (v top|bottom, h left|right)
 * and distances to both edges of that corner, so it follows the changes of size of the window. An old place (side,
 * distance to the top) becomes the top corner of that side.
 *
 * @param User|null                 $user User whose place is read (when $data is null)
 * @param array<string,mixed>|null  $data Place to check instead (sent by the browser)
 * @return array{v:string,h:string,x:int,y:int}|null Place, null for the place by default
 */
function collabtrackPlace($user, $data = null)
{
	if ($data === null) {
		$raw = is_object($user) && isset($user->conf->COLLABTRACK_PLACE) ? (string) $user->conf->COLLABTRACK_PLACE : '';
		$data = $raw !== '' ? json_decode($raw, true) : null;
	}
	if (!is_array($data)) {
		return null;
	}
	$side = (string) ($data['side'] ?? '');
	if (in_array($side, array('left', 'right'), true)) {
		$data = array('v' => 'top', 'h' => $side, 'x' => 8, 'y' => $data['y'] ?? 0);
	}
	if (!in_array($data['v'] ?? '', array('top', 'bottom'), true) || !in_array($data['h'] ?? '', array('left', 'right'), true)) {
		return null;
	}

	return array(
		'v' => (string) $data['v'],
		'h' => (string) $data['h'],
		'x' => min(5000, max(0, (int) ($data['x'] ?? 0))),
		'y' => min(5000, max(0, (int) ($data['y'] ?? 0))),
	);
}
