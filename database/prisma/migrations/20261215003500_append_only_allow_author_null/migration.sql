-- Historique en ajout seul. Seule exception : la mise à NULL de la référence à l'auteur
-- (ON DELETE SET NULL), seule colonne passée en argument au trigger.
DROP TRIGGER "course_publications_no_update" ON "course_publications";
DROP TRIGGER "content_versions_no_update" ON "content_versions";
DROP TRIGGER "course_status_changes_no_update" ON "course_status_changes";
DROP FUNCTION itcamp_forbid_update();

CREATE FUNCTION itcamp_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ref_column text := TG_ARGV[0];
BEGIN
  IF (to_jsonb(NEW) - ref_column) = (to_jsonb(OLD) - ref_column) AND (to_jsonb(NEW) ->> ref_column) IS NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'table % en ajout seul', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "course_publications_append_only" BEFORE UPDATE ON "course_publications"
  FOR EACH ROW EXECUTE FUNCTION itcamp_append_only('created_by_id');
CREATE TRIGGER "content_versions_append_only" BEFORE UPDATE ON "content_versions"
  FOR EACH ROW EXECUTE FUNCTION itcamp_append_only('author_id');
CREATE TRIGGER "course_status_changes_append_only" BEFORE UPDATE ON "course_status_changes"
  FOR EACH ROW EXECUTE FUNCTION itcamp_append_only('actor_id');
