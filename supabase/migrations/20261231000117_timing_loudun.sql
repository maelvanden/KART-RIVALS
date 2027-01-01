-- Kart Rivals : le Karting de Loudun (Bournand) devient un circuit compatible avec la synchronisation Apex Timing.
-- Identifiant de centre (307) relevé dans l'adresse de sa page de connexion Apex (`login.php?center=307`).
-- Ne remplace pas un réglage déjà fait dans Admin → Synchronisation des chronos.
update public.tracks set timing_provider = 'apex', timing_external_id = '307'
 where lower(name) = 'karting de loudun' and lower(city) = 'bournand' and timing_provider is null
   and not exists (select 1 from public.tracks t where t.timing_provider = 'apex' and t.timing_external_id = '307');
