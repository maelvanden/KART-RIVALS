-- Kart Rivals : 9 circuits de plus compatibles avec la synchronisation Apex Timing (seconde passe sur leurs sites).
-- Connexion non testée circuit par circuit. Ne remplace pas un réglage fait dans Admin.
update public.tracks tr set timing_provider = 'apex', timing_external_id = v.center
  from (values
  ('On’Kart', 'Viry', '132'),
  ('Loisirs O’ d’Espoey', 'Espoey', '210'),
  ('West Aventure', 'Saint-Révérend', '216'),
  ('Laser Karting de Nantes', 'Nantes', '219'),
  ('Karting Haute Picardie', 'Arvillers', '220'),
  ('PKS Loisirs – Circuit du Val d’Argenton', 'Argentonnay', '266'),
  ('Planet Karting', 'Saint-Martin-lez-Tatinghem', '523'),
  ('Kart & Co', 'Montauban', '874'),
  ('Performances Drive', 'Saint-Cyprien', '897')
  ) as v(name, city, center)
 where tr.name = v.name and tr.city = v.city and tr.timing_provider is null
   and not exists (select 1 from public.tracks o where o.timing_provider = 'apex' and o.timing_external_id = v.center);
