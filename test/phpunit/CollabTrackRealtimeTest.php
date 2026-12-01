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
 * \file    test/phpunit/CollabTrackRealtimeTest.php
 * \ingroup collabtrack
 * \brief   Presence told by the real time service: arrival, edition, departure, who receives it
 */

use PHPUnit\Framework\TestCase;

// From the command line only, never from the web
if (PHP_SAPI !== 'cli') {
	http_response_code(404);
	exit;
}

/**
 * Tests of the presence with the real time service
 */
class CollabTrackRealtimeTest extends TestCase
{
	/** Document of the tests (a third party that may not exist: only the presence table is used) */
	const DOC = 990001;

	/** @var DoliDB */
	protected $db;

	/** @var User[] Users of the tests: a and b may see the presences, c may not */
	protected $users = array();

	/** @var string */
	protected $savedMode = '';

	/**
	 * @return void
	 */
	protected function setUp(): void
	{
		global $db, $conf;

		$this->db = $db;
		if (!function_exists('realtimePublish') && !collabtrackRealtimeActive(true) && !isset($conf->modules_parts['realtime'])) {
			$this->markTestSkipped('Module Real time not installed on this instance');
		}
		$this->savedMode = getDolGlobalString('REALTIME_MODE');
		$this->setMode('fast');
		// Users left by a test stopped before its end
		$this->db->query("DELETE FROM ".$this->db->prefix()."user_rights WHERE fk_user IN (SELECT rowid FROM ".$this->db->prefix()."user WHERE login LIKE 'rtct%')");
		$this->db->query("DELETE FROM ".$this->db->prefix()."user WHERE login LIKE 'rtct%'");
		foreach (array('a' => true, 'b' => true, 'c' => false) as $k => $right) {
			$this->users[$k] = $this->makeUser('rtct'.$k.getmypid(), $right);
		}
		$this->cleanup();
	}

	/**
	 * @return void
	 */
	protected function tearDown(): void
	{
		global $user;

		$this->cleanup();
		foreach ($this->users as $u) {
			$u->delete($user);
		}
		$this->users = array();
		$this->setMode($this->savedMode ?: 'standard');
	}

	/**
	 * @return void
	 */
	protected function cleanup()
	{
		$this->db->query("DELETE FROM ".$this->db->prefix()."collabtrack_presence WHERE element_id = ".self::DOC);
		$this->db->query("DELETE FROM ".$this->db->prefix()."realtime_event WHERE module = 'collabtrack' AND type = 'presence'");
	}

	/**
	 * @param string $mode Mode of the real time service
	 * @return void
	 */
	protected function setMode($mode)
	{
		global $conf;

		dolibarr_set_const($this->db, 'REALTIME_MODE', $mode, 'chaine', 0, '', 0);
		$conf->global->REALTIME_MODE = $mode;
		collabtrackRealtimeActive(true);
	}

	/**
	 * @param string $login Login
	 * @param bool   $right May see the presences
	 * @return User
	 */
	protected function makeUser($login, $right)
	{
		global $user;

		$u = new User($this->db);
		$u->login = $login;
		$u->lastname = $login;
		$u->entity = 1;
		$res = $u->create($user);
		$this->assertGreaterThan(0, $res, (string) $u->error.' '.implode(', ', (array) $u->errors));
		if ($right) {
			$u->addrights(0, 'collabtrack', 'presence');
		}
		$u->fetch($u->id);

		return $u;
	}

	/**
	 * Events « presence » written for a user since the start of the test
	 *
	 * @param User $to Receiver
	 * @return array<int,array<string,mixed>>
	 */
	protected function eventsFor(User $to)
	{
		$rows = $this->db->getRows("SELECT data FROM ".$this->db->prefix()."realtime_event WHERE module = 'collabtrack' AND type = 'presence' AND topic = 'user/".((int) $to->id)."' ORDER BY rowid LIMIT 100");
		$out = array();
		foreach (is_array($rows) ? $rows : array() as $r) {
			$out[] = json_decode($r->data, true);
		}

		return $out;
	}

	/**
	 * @return void
	 */
	public function testArrivalEditDepartureToldToTheOthersPresent()
	{
		$p = new CollabTrackPresence($this->db);
		$a = $this->users['a'];
		$b = $this->users['b'];
		$c = $this->users['c'];

		// A alone: nobody to tell
		$this->assertGreaterThanOrEqual(0, $p->touch($a, self::DOC, 'societe', false));
		$this->assertSame(0, $p->stateOf($a->id, self::DOC, 'societe'));
		// B and C arrive: A is told of B (and of C), B of nothing about C... each one is told only of the others
		$p->touch($b, self::DOC, 'societe', false);
		$p->touch($c, self::DOC, 'societe', false);
		$this->assertSame(array(array('el' => 'societe', 'id' => self::DOC, 'u' => (int) $b->id, 's' => 'in'), array('el' => 'societe', 'id' => self::DOC, 'u' => (int) $c->id, 's' => 'in')), $this->eventsFor($a));
		$this->assertSame(array(array('el' => 'societe', 'id' => self::DOC, 'u' => (int) $c->id, 's' => 'in')), $this->eventsFor($b));
		// C may not see the presences: told of nothing
		$this->assertSame(array(), $this->eventsFor($c));

		// The heartbeat without change tells nothing
		$p->touch($b, self::DOC, 'societe', false);
		$this->assertCount(2, $this->eventsFor($a));

		// B edits, then leaves
		$p->touch($b, self::DOC, 'societe', true);
		$this->assertSame(1, $p->stateOf($b->id, self::DOC, 'societe'));
		$this->assertSame('edit', $this->eventsFor($a)[2]['s']);
		$this->assertSame(1, $p->leave($b, self::DOC, 'societe'));
		$this->assertSame(-1, $p->stateOf($b->id, self::DOC, 'societe'));
		$last = $this->eventsFor($a);
		$this->assertSame(array('el' => 'societe', 'id' => self::DOC, 'u' => (int) $b->id, 's' => 'out'), end($last));
		// Leaving twice tells nothing more
		$this->assertSame(0, $p->leave($b, self::DOC, 'societe'));
		$this->assertCount(4, $this->eventsFor($a));
	}

	/**
	 * @return void
	 */
	public function testPresentUsersInOneQuery()
	{
		$p = new CollabTrackPresence($this->db);
		$p->touch($this->users['a'], self::DOC, 'societe', false);
		$p->touch($this->users['b'], self::DOC, 'societe', true);
		$list = $p->presentUsers(self::DOC, 'societe', (int) $this->users['a']->id);
		$this->assertCount(1, $list);
		$this->assertSame((int) $this->users['b']->id, $list[0]->userId);
		$this->assertSame(1, $list[0]->edit);
		$this->assertNotSame('', $list[0]->userName);
		$this->assertStringContainsString('<', $list[0]->userImg);
	}

	/**
	 * Arrival kept when the user goes from reading to editing, shown as an hour today
	 *
	 * @return void
	 */
	public function testArrivalKeptWhenEditing()
	{
		$p = new CollabTrackPresence($this->db);
		$b = $this->users['b'];
		$p->touch($b, self::DOC, 'societe', false);
		$arrived = $this->db->getRow("SELECT datec FROM ".$this->db->prefix()."collabtrack_presence WHERE fk_user = ".((int) $b->id)." AND element_id = ".self::DOC." AND action_edit = 0");
		$this->assertNotEmpty($arrived->datec);
		// Its reading row a minute older: the editing row takes the same arrival
		$this->db->query("UPDATE ".$this->db->prefix()."collabtrack_presence SET datec = '".$this->db->idate(dol_now() - 60)."' WHERE fk_user = ".((int) $b->id)." AND element_id = ".self::DOC);
		$p->touch($b, self::DOC, 'societe', true);
		$rows = $this->db->getRows("SELECT datec FROM ".$this->db->prefix()."collabtrack_presence WHERE fk_user = ".((int) $b->id)." AND element_id = ".self::DOC." ORDER BY action_edit LIMIT 2");
		$this->assertCount(2, $rows);
		$this->assertSame($rows[0]->datec, $rows[1]->datec);
		$list = $p->presentUsers(self::DOC, 'societe', (int) $this->users['a']->id);
		$this->assertSame((int) $this->db->jdate($rows[0]->datec), $list[0]->since);
		$this->assertMatchesRegularExpression('/^\d{2}:\d{2}$/', $list[0]->sinceLabel);
	}

	/**
	 * Editing: the forms only, never the other actions of a card
	 *
	 * @return void
	 */
	public function testEditActions()
	{
		require_once dirname(__DIR__, 2).'/class/actions_collabtrack.class.php';
		$hooks = new ActionsCollabtrack($this->db);
		foreach (array('edit', 'editline', 'edit_ref_client', 'create') as $action) {
			$this->assertTrue($hooks->isEditAction($action), $action);
		}
		foreach (array('', 'view', 'builddoc', 'presend', 'confirm_validate', 'modif', 'classifyclosed') as $action) {
			$this->assertFalse($hooks->isEditAction($action), $action);
		}
	}

	/**
	 * @return void
	 */
	public function testNothingSentWithoutTheService()
	{
		$this->setMode('standard');
		$p = new CollabTrackPresence($this->db);
		$p->touch($this->users['a'], self::DOC, 'societe', false);
		$p->touch($this->users['b'], self::DOC, 'societe', false);
		// The presence is recorded as before, nothing is told
		$this->assertSame(0, $p->stateOf($this->users['b']->id, self::DOC, 'societe'));
		$this->assertSame(array(), $this->eventsFor($this->users['a']));
		$this->assertSame(10, collabtrackPingWait());
	}

	/**
	 * @return void
	 */
	public function testHeartbeatAndCodes()
	{
		$this->assertTrue(collabtrackRealtimeActive());
		$this->assertSame(60, collabtrackPingWait());
		$this->assertGreaterThanOrEqual(120, collabtrackPresenceOffset());
		$this->assertSame('project_task', CollabTrackPresence::realtimeCode('project_task'));
		// A type the service cannot carry: nothing told, the ping does the job
		$this->assertSame('', CollabTrackPresence::realtimeCode('Bad Type'));
		$this->assertSame('', CollabTrackPresence::realtimeCode(str_repeat('a', 33)));
	}
}
