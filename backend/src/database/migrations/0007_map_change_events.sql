-- Live map: any change to a table behind a map layer notifies the API processes
-- (LISTEN pawmap_map), which tell open maps to reload that layer. Statement-level
-- triggers send one notification per statement, so bulk imports don't flood
-- listeners, and PostgreSQL only delivers it once the transaction commits.
CREATE OR REPLACE FUNCTION notify_map_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('pawmap_map', TG_ARGV[0]);
  RETURN NULL;
END $$;

CREATE TRIGGER rescue_reports_map_change AFTER INSERT OR UPDATE OR DELETE ON rescue_reports
  FOR EACH STATEMENT EXECUTE FUNCTION notify_map_change('rescues');
CREATE TRIGGER lost_found_reports_map_change AFTER INSERT OR UPDATE OR DELETE ON lost_found_reports
  FOR EACH STATEMENT EXECUTE FUNCTION notify_map_change('lostfound');
CREATE TRIGGER shelters_map_change AFTER INSERT OR UPDATE OR DELETE ON shelters
  FOR EACH STATEMENT EXECUTE FUNCTION notify_map_change('shelters');
CREATE TRIGGER vet_services_map_change AFTER INSERT OR UPDATE OR DELETE ON vet_services
  FOR EACH STATEMENT EXECUTE FUNCTION notify_map_change('services');
