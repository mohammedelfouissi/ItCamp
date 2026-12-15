DROP TRIGGER "course_publications_no_update" ON "course_publications";
DROP TRIGGER "content_versions_no_update" ON "content_versions";
DROP TRIGGER "course_status_changes_no_update" ON "course_status_changes";
DROP FUNCTION itcamp_forbid_update();

-- Un instantané publié et l'historique des versions ne se modifient pas.
CREATE OR REPLACE FUNCTION itcamp_forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % en ajout seul', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "course_publications_no_update" BEFORE UPDATE ON "course_publications"
  FOR EACH ROW EXECUTE FUNCTION itcamp_forbid_update();
CREATE TRIGGER "content_versions_no_update" BEFORE UPDATE ON "content_versions"
  FOR EACH ROW EXECUTE FUNCTION itcamp_forbid_update();
CREATE TRIGGER "course_status_changes_no_update" BEFORE UPDATE ON "course_status_changes"
  FOR EACH ROW EXECUTE FUNCTION itcamp_forbid_update();
