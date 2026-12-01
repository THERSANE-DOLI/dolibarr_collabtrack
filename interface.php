<?php
/* Copyright (C) 2024 John BOTELLA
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

//if (! defined('NOREQUIREDB'))              define('NOREQUIREDB', '1');				// Do not create database handler $db
//if (! defined('NOREQUIREUSER'))            define('NOREQUIREUSER', '1');				// Do not load object $user
//if (! defined('NOREQUIRESOC'))             define('NOREQUIRESOC', '1');				// Do not load object $mysoc
//if (! defined('NOREQUIRETRAN'))            define('NOREQUIRETRAN', '1');				// Do not load object $langs
//if (! defined('NOSCANGETFORINJECTION'))    define('NOSCANGETFORINJECTION', '1');		// Do not check injection attack on GET parameters
//if (! defined('NOSCANPOSTFORINJECTION'))   define('NOSCANPOSTFORINJECTION', '1');		// Do not check injection attack on POST parameters
//if (! defined('NOCSRFCHECK'))              define('NOCSRFCHECK', '1');				// Do not check CSRF attack (test on referer + on token if option MAIN_SECURITY_CSRF_WITH_TOKEN is on).
if (! defined('NOTOKENRENEWAL'))           define('NOTOKENRENEWAL', '1');				// Do not roll the Anti CSRF token (used if MAIN_SECURITY_CSRF_WITH_TOKEN is on)
//if (! defined('NOSTYLECHECK'))             define('NOSTYLECHECK', '1');				// Do not check style html tag into posted data
if (! defined('NOREQUIREMENU')) define('NOREQUIREMENU', '1');				// If there is no need to load and show top and left menu
if (! defined('NOREQUIREHTML')) define('NOREQUIREHTML', '1');				// If we don't need to load the html.form.class.php
//if (! defined('NOREQUIREAJAX')) define('NOREQUIREAJAX', '1');       	  	// Do not load ajax.lib.php library
//if (! defined("NOLOGIN"))                  define("NOLOGIN", '1');					// If this page is public (can be called outside logged session). This include the NOIPCHECK too.
//if (! defined('NOIPCHECK'))                define('NOIPCHECK', '1');					// Do not check IP defined into conf $dolibarr_main_restrict_ip
//if (! defined("MAIN_LANG_DEFAULT"))        define('MAIN_LANG_DEFAULT', 'auto');					// Force lang to a particular value
//if (! defined("MAIN_AUTHENTICATION_MODE")) define('MAIN_AUTHENTICATION_MODE', 'aloginmodule');	// Force authentication handler
//if (! defined("NOREDIRECTBYMAINTOLOGIN"))  define('NOREDIRECTBYMAINTOLOGIN', 1);		// The main.inc.php does not make a redirect if not logged, instead show simple error message
//if (! defined("FORCECSP"))                 define('FORCECSP', 'none');				// Disable all Content Security Policies
//if (! defined('CSRFCHECK_WITH_TOKEN'))     define('CSRFCHECK_WITH_TOKEN', '1');		// Force use of CSRF protection with tokens even for GET
//if (! defined('NOBROWSERNOTIF'))     		 define('NOBROWSERNOTIF', '1');				// Disable browser notification


$sapi_type = php_sapi_name();
$script_file = basename(__FILE__);
$path = dirname(__FILE__) . '/';

// Include and load Dolibarr environment variables
$res = 0;
if (!$res && file_exists($path . "main.inc.php")) $res = @include($path . "main.inc.php");
if (!$res && file_exists($path . "../main.inc.php")) $res = @include($path . "../main.inc.php");
if (!$res && file_exists($path . "../../main.inc.php")) $res = @include($path . "../../main.inc.php");
if (!$res && file_exists($path . "../../../main.inc.php")) $res = @include($path . "../../../main.inc.php");
if (!$res) die("Include of master fails");


require_once __DIR__ . '/class/jsonResponse.class.php';

require_once __DIR__ . '/class/collabTrackPresence.class.php';
if (!class_exists('Validate')) { require_once DOL_DOCUMENT_ROOT . '/core/class/validate.class.php'; }

global $langs, $db, $hookmanager, $user, $mysoc;
/**
 * @var DoliDB $db
 */
$hookmanager->initHooks('collabtrackinterface');

// Load traductions files requiredby by page
$langs->loadLangs(array("collabtrack@collabtrack", "other", 'main'));

$action = GETPOST('action');

// Security check
if (!isModEnabled('collabtrack')) accessforbidden('Module not enabled');

$jsonResponse = new collabtrack\JsonResponse();



$reshook = $hookmanager->executeHooks('collabtrackInterface', [], $jsonResponse, $action);
if ($reshook < 0) {
	$jsonResponse->msg = $hookmanager->error;
	if(!empty($hookmanager->errors)){
		$jsonResponse->msg = (!empty($hookmanager->error) ? '<br>' : '') . implode('<br>', $hookmanager->errors);
	}
	$jsonResponse->result = 0;
	print $jsonResponse->getResponse();
	$db->close();    // Close $db database opened handler
	exit;
}


if($reshook > 0) {
	// Nothing to do all is done in hook
}
elseif($action === 'ping') {
	__pingUserOnDocument($jsonResponse);
}
elseif($action === 'unping') {
	__unpingUserOnDocument($jsonResponse);
}
elseif($action === 'place') {
	__placeOfTheBlock($jsonResponse);
}
else{
	$jsonResponse->msg = 'Action not found';
}

print $jsonResponse->getResponse();

$db->close();    // Close $db database opened handler

/**
 * @param collabtrack\JsonResponse $jsonResponse
 * @return bool|void
 */
function __pingUserOnDocument($jsonResponse){
	global $user, $langs, $db;
	$jsonResponse->data = new stdClass();
	$jsonResponse->data->users = [];
	$data = GETPOST("data", "array");

	if(empty($data['elementid']) && !is_numeric($data['elementid'])){
		$jsonResponse->msg = 'Need element Id';
		return false;
	}

	if(empty($data['elementtype'])){
		$jsonResponse->msg = 'Need element type';
		return false;
	}

	$ctPresence = new CollabTrackPresence($db);
	// Recorded, and told to the others present by the real time service when the state changed
	$addResult = $ctPresence->touch($user, (int)$data['elementid'], (string)$data['elementtype'], !empty($data['edit']));
	if($addResult < 0){
		$jsonResponse->result = 0;
		$jsonResponse->msg = 'Error add ping code '.(int)$addResult. ' '.$ctPresence->errorsToString();
		return false;
	}

	if ($user->hasRight('collabtrack', 'presence', 'read')) {
		// One query for all the users present (no User::fetch() per person)
		$jsonResponse->data->users = $ctPresence->presentUsers((int)$data['elementid'], (string)$data['elementtype'], (int)$user->id);
	}

	$jsonResponse->result = 1;
	return true;
}

/**
 * The page of the document was closed (navigator.sendBeacon on pagehide): the presence is removed at once and the
 * others present are told, instead of waiting for the end of the offset
 *
 * @param collabtrack\JsonResponse $jsonResponse Answer
 * @return bool
 */
function __unpingUserOnDocument($jsonResponse){
	global $user, $db;

	$data = GETPOST("data", "array");
	if(empty($data['elementid']) || empty($data['elementtype'])){
		$jsonResponse->msg = 'Need element';
		return false;
	}
	$ctPresence = new CollabTrackPresence($db);
	if($ctPresence->leave($user, (int)$data['elementid'], (string)$data['elementtype']) < 0){
		$jsonResponse->result = 0;
		$jsonResponse->msg = 'Error unping '.$ctPresence->errorsToString();
		return false;
	}
	$jsonResponse->result = 1;
	return true;
}

/**
 * Place of the block of the people present chosen by the user (dragged by its grip), or back to the default
 *
 * @param collabtrack\JsonResponse $jsonResponse Answer
 * @return bool
 */
function __placeOfTheBlock($jsonResponse)
{
	global $user, $db, $conf;

	require_once DOL_DOCUMENT_ROOT.'/core/lib/functions2.lib.php';
	$data = GETPOST('data', 'array');
	$side = isset($data['side']) ? (string) $data['side'] : '';
	$value = '';
	if (in_array($side, array('left', 'right'), true)) {
		$value = (string) json_encode(array('side' => $side, 'y' => min(5000, max(0, (int) ($data['y'] ?? 0)))));
	}
	if (dol_set_user_param($db, $conf, $user, array('COLLABTRACK_PLACE' => $value)) < 0) {
		$jsonResponse->result = 0;
		$jsonResponse->msg = 'Error place';
		return false;
	}
	$jsonResponse->result = 1;
	return true;
}
