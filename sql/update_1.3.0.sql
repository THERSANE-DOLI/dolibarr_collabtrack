-- CollabTrack 1.3.0: time of arrival on the document (« since 10:12 »). Run at each activation: the error of a
-- column that exists already is ignored.
ALTER TABLE llx_collabtrack_presence ADD COLUMN datec datetime NULL AFTER action_edit;
