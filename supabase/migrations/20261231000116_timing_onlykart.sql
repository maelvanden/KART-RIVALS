-- Kart Rivals : OnlyKart (Dagneux) devient un circuit compatible avec la synchronisation Apex Timing.
-- Identifiant de centre (25) relevé dans l'adresse de sa page de connexion Apex (`login.php?center=25`).
-- Ne remplace pas un réglage déjà fait dans Admin → Synchronisation des chronos.
update public.tracks set timing_provider = 'apex', timing_external_id = '25'
 where lower(name) = 'onlykart' and lower(city) = 'dagneux' and timing_provider is null
   and not exists (select 1 from public.tracks t where t.timing_provider = 'apex' and t.timing_external_id = '25');
