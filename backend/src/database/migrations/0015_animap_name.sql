-- PawMap PH is now AniMap PH, because it is for every animal, not only dogs. Renames what earlier versions
-- saved under the old name, and leaves alone anything an administrator has since renamed.
UPDATE system_settings SET value = '"AniMap PH"'::jsonb
 WHERE key = 'site.name' AND value = '"PawMap PH"'::jsonb;

UPDATE data_sources
   SET name = 'AniMap PH community reports',
       publisher = 'AniMap PH',
       description = replace(description, 'PawMap PH', 'AniMap PH')
 WHERE slug = 'pawmap-community' AND name = 'PawMap PH community reports';

UPDATE data_sources
   SET name = 'AniMap PH demonstration data',
       publisher = 'AniMap PH'
 WHERE slug = 'pawmap-demo' AND name = 'PawMap PH demonstration data';
